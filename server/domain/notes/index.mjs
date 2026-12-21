import {readSummaryImages} from './note-summary-images.mjs';
import {updateAiContext} from '../../core/ai-context.mjs';
import {markNoteMemoriesChanged} from '../memory/memory-source.mjs';
import {manualCategoryData} from './categories.mjs';
import {payloadHash} from '../../core/device-auth.mjs';
import {enqueueFileParse,cancelNoteJobs} from '../../jobs/file-jobs.mjs';
import {contentForAudioSummary} from '../../jobs/audio-jobs.mjs';
import multer from 'multer';
import path from 'node:path';
import {copyFile,readFile,unlink,stat} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import {db,DATA_DIR,all,get,save,remove,transaction,now} from '../../store.mjs';
import {autoTitle,summarize,summarizeUpload,suggestTags} from '../../ai/engine.mjs';
import {browseComputerFiles,searchComputerFiles,resolveComputerPath,computerFilesRoot,supportedFileExtensions} from '../library/computer-files.mjs';
import {installNoteOrganization} from './organization.mjs';

export function installNotes(app,{fail,validString,requireRevision}){
 installNoteOrganization(app,{fail});
 function noteData(body,old={}){
  if(!validString(body.content??old.content)||!validString(body.title??old.title??'',200)) throw fail('记录过长，正文最多 100,000 字，标题最多 200 字。');
  const content=body.content??old.content??'';const tags=body.tags??old.tags??suggestTags(content);
  if(!Array.isArray(tags)||tags.length>12||tags.some(t=>!validString(t,30)||!t.trim())) throw fail('标签最多 12 个，每个最多 30 字。');
  const project=body.project??old.project??'';if(!validString(project,80)) throw fail('项目名称最多 80 字。');
  if(!content.trim()&&!old.attachments?.length) throw fail('先写下一点内容再保存吧。');
  return {...old,title:(body.title??old.title??'').trim()||autoTitle(content),content,project:project.trim(),tags:[...new Set(tags.map(t=>t.trim()))],pinned:body.pinned===undefined?!!old.pinned:!!body.pinned,summary:content===old.content?old.summary||summarize(content):summarize(content),summaryMode:content===old.content?old.summaryMode||'rule':'rule',type:old.type||'text',status:content.trim()?'ready':old.status||'needs_text',attachments:old.attachments||[],sample:false};
 }
 app.post('/api/notes',(req,res)=>{
  const op=req.body.opId;if(op&&(!validString(op,100)||op.length<8))throw fail('无效操作标识。');
  if(op){const cached=db.prepare('SELECT result FROM operations WHERE id=?').get(op);if(cached){const storedHash=db.prepare('SELECT hash FROM operation_payloads WHERE id=?').get(op);if(!storedHash||storedHash.hash!==payloadHash(req.body))throw fail('操作标识已用于不同内容，请保留草稿并重新提交。',409);const previous=JSON.parse(cached.result),current=get(previous.id,'note');if(!current)throw fail('先前创建的记录已删除，请重新新建。',410);return res.json(current);}}
  const result=transaction(()=>{
   const data=noteData(req.body);
   if(req.body.newProject!==undefined){
    if(req.body.projectId!==undefined||!validString(req.body.newProject,80)||!req.body.newProject.trim())throw fail('请填写有效的新项目名称。');
    const name=req.body.newProject.trim(),key=name.normalize('NFKC').toLocaleLowerCase();
    if(all('project').some(project=>project.name.normalize('NFKC').trim().toLocaleLowerCase()===key))throw fail('同名项目已存在，请选择现有项目。',409);
    data.projectId=save('project',{name}).id;
   }
   if(req.body.projectId!==undefined){
    if(!validString(req.body.projectId,100)||!req.body.projectId)throw fail('项目标识无效。');
    const project=get(req.body.projectId,'project');
    if(!project)throw fail('项目不存在，请重新选择。',404);
    data.projectId=project.id;
   }
   let note=save('note',data);
   if(req.body.categoryId!==undefined)note=save('note',manualCategoryData(note,req.body.categoryId,op||'note-create:'+note.id).note,note.revision);
   if(op){db.prepare('INSERT INTO operations(id,result) VALUES(?,?)').run(op,JSON.stringify(note));db.prepare('INSERT INTO operation_payloads(id,hash) VALUES(?,?)').run(op,payloadHash(req.body));}
   return note;
  });
  res.status(201).json(result);
 });
 app.patch('/api/notes/:id',(req,res)=>{const old=get(req.params.id,'note');if(!old)throw fail('记录不存在或已删除。',404);res.json(transaction(()=>{const data=noteData(req.body,old),classified=req.body.categoryId===undefined?data:manualCategoryData(data,req.body.categoryId,'note-edit:'+old.id+':'+old.revision).note;const result=save('note',classified,requireRevision(req));if(result.content!==old.content)markNoteMemoriesChanged(old.id);return result;}));});
 app.delete('/api/notes/:id',async(req,res)=>{
  const note=transaction(()=>{const removed=remove(req.params.id,'note',requireRevision(req));cancelNoteJobs(removed.id);for(const version of all('audioTranscriptVersion').filter(v=>v.noteId===removed.id))remove(version.id,'audioTranscriptVersion',version.revision);for(const m of all('memory').filter(m=>m.sourceId===removed.id||m.sourceRef?.kind==='note'&&m.sourceRef.id===removed.id))save('memory',{...m,status:'invalid',reason:'来源记录已删除'},m.revision);return removed;});
  for(const a of note.attachments||[])await unlink(path.join(DATA_DIR,'uploads',a.key)).catch(()=>{});res.json({ok:true});
 });
 app.post('/api/notes/:id/summarize',async(req,res)=>{
  const note=get(req.params.id,'note');if(!note)throw fail('记录不存在或已删除。',404);
  const imageBytes=await readSummaryImages(note,path.join(DATA_DIR,'uploads'));
  updateAiContext({sourceId:note.id});
  const summary=await summarizeUpload(contentForAudioSummary(note),imageBytes,{assertCurrent:()=>{const latest=get(note.id,'note');if(!latest||latest.revision!==note.revision)throw fail('归纳期间记录已更新，已停止后续归纳，请重新发起。',409);}});
  const current=get(note.id,'note');if(!current||current.revision!==note.revision)throw fail('归纳期间记录已更新，请重新归纳。',409,{current});
  res.json(transaction(()=>{const updated=save('note',{...current,summary,summaryMode:'ai',summaryInputs:{sourceRevision:note.revision,imageIds:imageBytes.map(image=>image.id),imageNames:imageBytes.map(image=>image.name),textCharacters:contentForAudioSummary(note).content.length},summarySourceRevision:current.revision,summaryTranscriptRevision:current.transcript?.transcriptRevision,summaryStale:false,summaryUpdatedAt:now()},current.revision);return updated;}));
 });
 const upload=multer({dest:path.join(DATA_DIR,'uploads'),limits:{fileSize:25*1024*1024,files:1,fields:3}});
 const imageUpload=multer({dest:path.join(DATA_DIR,'uploads'),limits:{fileSize:25*1024*1024,files:20,fields:1}});
 const imageMimeByExt={'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif'};
 async function checkedImage(file){
  const ext=path.extname(file.originalname).toLowerCase(),mime=imageMimeByExt[ext];
  if(!mime)throw fail('图片只支持 PNG、JPG、WebP 或 GIF。',415);
  const bytes=await readFile(file.path);
  const valid=ext==='.png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):['.jpg','.jpeg'].includes(ext)?bytes[0]===255&&bytes[1]===216:ext==='.webp'?bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP':/^GIF8[79]a$/.test(bytes.subarray(0,6).toString());
  if(!valid)throw fail('图片格式与文件内容不匹配，请重新选择。',422);
  let name=Buffer.from(file.originalname,'latin1').toString('utf8');if(name.includes('�'))name=file.originalname;
  return {id:randomUUID(),key:file.filename,name,size:file.size,mime};
 }
 async function importStoredFile(file,{originalName,sourcePath,opId,categoryId}={}){
  if(opId!==undefined&&(!validString(opId,100)||opId.length<8))throw fail('无效导入操作标识。');
  const operationId=opId?'import:'+opId:null;
  const fingerprint=operationId?createHash('sha256').update(await readFile(file.path)).update(JSON.stringify([originalName||file.originalname,sourcePath||'',...(categoryId!==undefined?[categoryId]:[])])).digest('hex'):null;
  function previousImport(){if(!operationId)return null;const row=db.prepare('SELECT result FROM operations WHERE id=?').get(operationId);if(!row)return null;const previous=JSON.parse(row.result);const note=get(previous.id,'note');if(!note)throw fail('先前导入的记录已删除，请重新发起导入。',410);if(previous.fingerprint!==fingerprint)throw fail('导入操作标识已用于不同文件，请重新选择文件。',409);return note;}
  const previous=previousImport();if(previous)return previous;
  const filename=Buffer.from(file.originalname,'latin1').toString('utf8');let name=filename.includes('�')?file.originalname:filename;if(typeof originalName==='string' && name===encodeURIComponent(originalName.replace(/\//g,'_')))name=originalName.replace(/\//g,'_');const ext=path.extname(name).toLowerCase();let content='',type='document',status='ready',notice='';
  if(!supportedFileExtensions.has(ext))throw fail('暂不支持这个格式。可导入 TXT、Markdown、PDF、DOCX、图片或音频。',415);
  if(['.txt','.md','.markdown','.csv','.json'].includes(ext)){const raw=await readFile(file.path);try{content=new TextDecoder('utf-8',{fatal:true}).decode(raw);}catch{content=new TextDecoder('gb18030',{fatal:true}).decode(raw);notice='已按中文 GB18030 编码读取，请核对文字。';}if(content.includes('\u0000'))throw fail('这个文件不是可读取的文本，请转换为 UTF-8 文本。');}
  else if(['.docx','.pdf'].includes(ext)){status='processing';notice='原件已保存，可下载查看。';}
  else if(['.png','.jpg','.jpeg','.webp','.gif'].includes(ext)){const bytes=await readFile(file.path);const valid=ext==='.png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):['.jpg','.jpeg'].includes(ext)?bytes[0]===255&&bytes[1]===216:ext==='.webp'?bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP':/^GIF8[79]a$/.test(bytes.subarray(0,6).toString());if(!valid)throw fail('图片格式与扩展名不匹配，或文件已损坏，请重新选择。',422);type='image';status='needs_text';notice='图片已保存。可以补充描述，让它也能被检索。';}
  else {type='audio';status='needs_text';notice='音频已保存。可以补充文字记录；可在录音详情发起本地转写。';}
  if(!content.trim()&&type==='document'&&status!=='processing'){status='needs_text';notice='原文件已保存，但未提取到正文。扫描件可先补充文字。';}
  if(content.length>100000){content=content.slice(0,100000);notice='正文较长，当前提取前 100,000 字，原文件完整保留。';}
  const mimeByExt={'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.mp3':'audio/mpeg','.wav':'audio/wav','.m4a':'audio/mp4','.webm':'audio/webm','.ogg':'audio/ogg','.pdf':'application/pdf'};
  return transaction(()=>{const previous=previousImport();if(previous)return previous;let note=save('note',{title:name,content,summary:summarize(content)||notice,summaryMode:'rule',tags:suggestTags(content),project:'',pinned:false,type,status,notice,sample:false,...(sourcePath?{sourcePath}:{}),attachments:[{id:randomUUID(),key:file.filename,name,size:file.size,mime:mimeByExt[ext]||'application/octet-stream'}]});if(categoryId!==undefined)note=save('note',manualCategoryData(note,categoryId,operationId||'import:'+note.id).note,note.revision);if(status==='processing')enqueueFileParse(note);if(operationId)db.prepare('INSERT INTO operations(id,result) VALUES(?,?)').run(operationId,JSON.stringify({id:note.id,fingerprint}));return note;});
 }
 app.get('/api/computer-files',async(req,res)=>{
  const relative=String(req.query.path||'');const query=String(req.query.q||'');
  const result=query.trim()?await searchComputerFiles(relative,query):await browseComputerFiles(relative);
  res.json({root:computerFilesRoot==='/mnt/e'?'E 盘':computerFilesRoot,...result});
 });
 app.post('/api/computer-files/import',async(req,res)=>{
  const relative=req.body?.path;const {target}=await resolveComputerPath(relative);
  const details=await stat(target);if(!details.isFile())throw fail('请选择文件，不要选择文件夹。');
  if(details.size>25*1024*1024)throw fail('文件超过 25 MB，请压缩或拆分后导入。',413);
  if(!supportedFileExtensions.has(path.extname(target).toLowerCase()))throw fail('暂不支持这个文件格式。',415);
  const key=randomUUID(),file={path:path.join(DATA_DIR,'uploads',key),filename:key,originalname:path.basename(target),size:details.size};let keep=false;
  try{await copyFile(target,file.path);file.size=(await stat(file.path)).size;if(file.size>25*1024*1024)throw fail('文件超过 25 MB，请压缩或拆分后导入。',413);const sourcePath=computerFilesRoot==='/mnt/e'?'E:\\'+relative.replaceAll('/','\\'):path.join(computerFilesRoot,relative);const note=await importStoredFile(file,{sourcePath,opId:req.body.opId,categoryId:req.body.categoryId});keep=note.attachments.some(a=>a.key===file.filename);res.status(201).json(note);}
  catch(error){if(!error.status)throw fail('电脑文件读取或解析失败，请检查文件是否仍可访问。',422);throw error;}
  finally{if(!keep)await unlink(file.path).catch(()=>{});}
 });
 app.post('/api/import',upload.single('file'),async(req,res)=>{
  const file=req.file;if(!file)throw fail('请选择要导入的文件。'); let keep=false;
  try{const note=await importStoredFile(file,{originalName:req.body?.originalName,opId:req.body?.opId,categoryId:req.body?.categoryId});keep=note.attachments.some(a=>a.key===file.filename);res.status(201).json(note);}
  catch(e){if(!e.status)throw fail('文件解析失败。请确认文件没有损坏或加密，或转换为文本后导入。',422);throw e;}
  finally{if(!keep)await unlink(file.path).catch(()=>{});}
 });
 app.post('/api/notes/:id/images',imageUpload.array('images',20),async(req,res)=>{
  const files=req.files||[];let keep=false;
  try{
   if(!files.length)throw fail('请选择要添加的图片。');
   const note=get(req.params.id,'note');if(!note)throw fail('记录不存在或已删除。',404);
   const revision=Number(req.body.revision);if(!Number.isSafeInteger(revision)||revision!==note.revision)throw fail('记录已更新，请刷新后重试。',409,{current:note});
   if((note.attachments||[]).length+files.length>20)throw fail('一条记录最多保存 20 个附件。',422);
   const attachments=await Promise.all(files.map(checkedImage));
   const result=transaction(()=>{const saved=save('note',{...note,attachments:[...(note.attachments||[]),...attachments],type:note.type==='text'&&!note.content.trim()?'image':note.type,summaryMode:'rule',summary:summarize(note.content)},revision);markNoteMemoriesChanged(note.id,'来源图片已更新，请重新确认');return saved;});
   keep=true;res.status(201).json(result);
  }finally{if(!keep)await Promise.all(files.map(file=>unlink(file.path).catch(()=>{})));}
 });
 app.delete('/api/notes/:id/images/:attachment',async(req,res)=>{
  const note=get(req.params.id,'note');if(!note)throw fail('记录不存在或已删除。',404);
  const attachment=note.attachments?.find(a=>a.id===req.params.attachment&&a.mime.startsWith('image/'));
  if(!attachment)throw fail('图片不存在或已删除。',404);
  const revision=requireRevision(req),attachments=note.attachments.filter(a=>a.id!==attachment.id);
  if(!attachments.length&&!note.content.trim())throw fail('请先补充文字，才能移除这条记录的最后一张图片。',422);
  const result=transaction(()=>{const saved=save('note',{...note,attachments,type:note.type==='image'&&!attachments.some(a=>a.mime.startsWith('image/'))?'text':note.type,summaryMode:'rule',summary:summarize(note.content)},revision);markNoteMemoriesChanged(note.id,'来源图片已更新，请重新确认');return saved;});
  await unlink(path.join(DATA_DIR,'uploads',attachment.key)).catch(()=>{});res.json(result);
 });
 app.get('/api/notes/:id/file/:attachment',async(req,res)=>{const note=get(req.params.id,'note');const file=note?.attachments?.find(a=>a.id===req.params.attachment);if(!file)throw fail('文件不存在或已删除。',404);const location=path.join(DATA_DIR,'uploads',file.key);try{await stat(location);}catch{throw fail('原文件暂时不可用。',404);}res.setHeader('Content-Type',file.mime);res.setHeader('Content-Disposition',`${req.query.download?'attachment':'inline'}; filename*=UTF-8''${encodeURIComponent(file.name)}`);res.sendFile(location,{dotfiles:'allow'});});
}
