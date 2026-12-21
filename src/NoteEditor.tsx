import {contractPatch,contractPost} from './api';
import {contractGet} from './api';
import {randomId} from './randomId';
import NoteDetailView from './NoteDetailView';
import NoteCategoryPicker from './NoteCategoryPicker';
import {useState,useEffect,useRef,useLayoutEffect,useId} from 'react';
import {Save,Check,Copy,Scissors,ImagePlus,ClipboardPaste,X} from 'lucide-react';
import {api,post,del,ApiError,fileUrl,type ContractInput} from './api';
import {Modal,ErrorBanner,Spinner} from './components';
import type {Note,Attachment} from './types';
import './NoteEditor.css';
import './NoteDetail.css';

type PendingImage={id:string;file:File;url:string};
let localImageClipboard:File|null=null;
const imageExtensions:Record<string,string>={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif'};
function namedImage(file:File){const ext=imageExtensions[file.type];if(!ext)throw new Error('图片只支持 PNG、JPG、WebP 或 GIF。');return new File([file],file.name&&/\.(png|jpe?g|webp|gif)$/i.test(file.name)?file.name:`图片-${Date.now()}.${ext}`,{type:file.type});}
async function pngForClipboard(file:File){if(file.type==='image/png')return file;const bitmap=await createImageBitmap(file);try{const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;const context=canvas.getContext('2d');if(!context)throw new Error('无法读取图片。');context.drawImage(bitmap,0,0);return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('无法转换图片。')),'image/png'));}finally{bitmap.close();}}

type NoteCreation=ContractInput<'postNotes'>;
const creationKey='shiguang-pending-note-creation';
function pendingCreation():NoteCreation|null{
 try{return JSON.parse(sessionStorage.getItem(creationKey)||'null');}catch{return null;}
}
function rememberCreation(request:NoteCreation){
 try{sessionStorage.setItem(creationKey,JSON.stringify(request));}catch{/* The open editor can still retry with its operation ID. */}
}
function forgetCreation(){
 try{sessionStorage.removeItem(creationKey);}catch{/* Private browsing may block storage. */}
}

export default function NoteEditor({note,projects,onClose,onSaved,onDeleted,onToast,onOrganize}:{note:Note|null;projects:string[];onClose:()=>void;onSaved:(n:Note)=>void;onDeleted:()=>void;onToast:(s:string)=>void;onOrganize:(n:Note)=>void}){
 const draftKey=note?'shiguang-edit-'+note.id:'shiguang-new-draft';
 const [initialDraft]=useState(()=>{if(note)return null;try{return JSON.parse(localStorage.getItem(draftKey)||'null');}catch{return null;}});
 const [categoryId,setCategoryId]=useState<string>(note?.categoryId||initialDraft?.categoryId||''),[categoryChanged,setCategoryChanged]=useState(!!initialDraft?.categoryId),[categories,setCategories]=useState<{id:string;name:string}[]>([]),[categoryError,setCategoryError]=useState(''),[categoryAttempt,setCategoryAttempt]=useState(0);
 const [categoryLoading,setCategoryLoading]=useState(true);
 useEffect(()=>{let active=true;setCategoryLoading(true);void contractGet('getCategories','/categories').then(r=>{if(active){setCategories(r.items);setCategoryError('');}}).catch(e=>{if(active)setCategoryError(e.message);}).finally(()=>{if(active)setCategoryLoading(false);});return()=>{active=false;};},[categoryAttempt]);
 const [editing,setEditing]=useState(!note);const [markdownPreview,setMarkdownPreview]=useState(true);const [title,setTitle]=useState<string>(note?.title||initialDraft?.title||'');const [content,setContent]=useState<string>(note?.content||initialDraft?.content||'');const [project,setProject]=useState<string>(note?.project||initialDraft?.project||'');const [tags,setTags]=useState<string>(note?.tags.join('，')||initialDraft?.tags||'');const [current,setCurrent]=useState(note);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[confirmDelete,setConfirmDelete]=useState(false),[conflict,setConflict]=useState<Note|null>(null),[recovered,setRecovered]=useState(!!initialDraft),[pendingImages,setPendingImages]=useState<PendingImage[]>([]);const op=useRef(randomId()),imageInput=useRef<HTMLInputElement>(null),imageUrls=useRef(new Set<string>());
 const saving=useRef(false);
 const editorId=useId(),titleInput=useRef<HTMLTextAreaElement>(null);
 useLayoutEffect(()=>{
  const input=titleInput.current;if(!input)return;
  const resize=()=>{input.style.height='auto';const style=getComputedStyle(input);const borders=parseFloat(style.borderTopWidth)+parseFloat(style.borderBottomWidth);input.style.height=`${Math.min(input.scrollHeight+borders,124)}px`;};
  resize();let width=input.clientWidth;
  const observer=new ResizeObserver(()=>{if(input.clientWidth!==width){width=input.clientWidth;resize();}});
  observer.observe(input);return()=>observer.disconnect();
 },[title,editing]);
 const dirty=title!==(current?.title||'')||content!==(current?.content||'')||project!==(current?.project||'')||tags!==(current?.tags.join('，')||'')||pendingImages.length>0||categoryChanged;
 useEffect(()=>()=>{for(const url of imageUrls.current)URL.revokeObjectURL(url);},[]);
 useEffect(()=>{if(!editing||!dirty)return;try{localStorage.setItem(draftKey,JSON.stringify({title,content,project,tags,categoryId:categoryChanged?categoryId:undefined}));}catch{/* Private browsing may reject local storage. */}},[title,content,project,tags,categoryId,categoryChanged,dirty,draftKey,editing]);
 const close=()=>{if(busy)return;if(editing&&dirty){if(!window.confirm(pendingImages.length?'内容还未同步；未保存的图片关闭后无法恢复。文字草稿会保留，是否关闭？':'内容还未同步。关闭后会在此浏览器保留草稿，是否关闭？'))return;try{localStorage.setItem(draftKey,JSON.stringify({title,content,project,tags,categoryId:categoryChanged?categoryId:undefined}));}catch{if(!window.confirm('此浏览器无法保存本地草稿。建议先复制内容，仍要关闭吗？'))return;}}else if(editing){try{localStorage.removeItem(draftKey);}catch{}}onClose();};
 function discardPending(id:string){setPendingImages(items=>items.filter(item=>{if(item.id===id){URL.revokeObjectURL(item.url);imageUrls.current.delete(item.url);return false;}return true;}));}
 function addImages(files:File[]){try{const images=files.map(namedImage);if((current?.attachments.length||0)+pendingImages.length+images.length>20)throw new Error('一条记录最多保存 20 张图片。');for(const file of images)if(file.size>25*1024*1024)throw new Error('单张图片不能超过 25 MB。');const added=images.map(file=>{const url=URL.createObjectURL(file);imageUrls.current.add(url);return {id:randomId(),file,url};});setPendingImages(items=>[...items,...added]);setError('');}catch(e){setError((e as Error).message);}}
 async function uploadImages(note:Note,images:PendingImage[]){if(!images.length)return note;const form=new FormData();form.append('revision',String(note.revision));for(const image of images)form.append('images',image.file,image.file.name);const updated=await api<Note>('/notes/'+note.id+'/images',{method:'POST',body:form});for(const image of images)discardPending(image.id);setCurrent(updated);onSaved(updated);return updated;}
 async function save(){
  if(saving.current||(!content.trim()&&!current?.attachments?.length&&!pendingImages.length))return;
  saving.current=true;
  setError('');setBusy(true);
  try{
   const data={title,content,project,...(categoryChanged&&categoryId?{categoryId}:{}),tags:tags.split(/[,，#]/).map(value=>value.trim()).filter(Boolean),opId:op.current};
   let base=current;
   let firstImported=false;
   let savedExactDraft=false;
   const previous=base?null:pendingCreation();
   if(previous||(!base&&!pendingImages.length)){
    const request=previous||data;
    rememberCreation(request);
    try{base=await contractPost('postNotes','/notes',request);}
    catch(error){
     if(error instanceof ApiError&&[400,409,410,422].includes(error.status))forgetCreation();
     throw error;
    }
    if(previous)data.opId=previous.opId||data.opId;
    savedExactDraft=JSON.stringify(data)===JSON.stringify(request)&&!pendingImages.length;
    // A categorized note gets its category in a second write during creation.
    if(previous&&!savedExactDraft&&base.revision>(previous.categoryId?2:1)){
     setConflict(base);setError('这条记录已在其他地方更新。核对最新版本后再保存你的草稿。');
     return;
    }
    setCurrent(base);
    if(!savedExactDraft)onSaved(base);
   }else if(!base&&pendingImages.length){
    const first=pendingImages[0],form=new FormData();
    form.append('file',first.file,first.file.name);form.append('opId',op.current);
    base=await api<Note>('/import',{method:'POST',body:form});
    firstImported=true;
    discardPending(first.id);setCurrent(base);onSaved(base);
   }
   if(!base)throw new Error('未能创建记录，请重试。');
   if(pendingImages.length)base=await uploadImages(base,firstImported?pendingImages.slice(1):pendingImages);
   const result=savedExactDraft?base:await contractPatch('patchNotesById','/notes/'+base.id,{
    ...data,title:firstImported&&!title.trim()&&!content.trim()?base.title:title,revision:base.revision,
   });
   if(!note)forgetCreation();
   try{localStorage.removeItem(draftKey);}catch{}
   setCurrent(result);setCategoryId(result.categoryId||'');setCategoryChanged(false);setEditing(false);setConflict(null);
   onSaved(result);onToast('已保存，其他设备也能看到');
  }catch(error){
   setError((error as Error).message);
   if(error instanceof ApiError&&error.status===409&&error.current)setConflict(error.current as Note);
  }finally{saving.current=false;setBusy(false);}
 }
 async function copyImage(file:File){localImageClipboard=file;let system=false;try{if(navigator.clipboard?.write){const png=await pngForClipboard(file);await navigator.clipboard.write([new ClipboardItem({'image/png':png})]);system=true;}}catch{/* The in-app clipboard still works on HTTP and browsers without image write permission. */}onToast(system?'图片已复制，可粘贴到其他应用':'图片已复制，可在其他记录中点「粘贴图片」');}
 async function imageFile(attachment:Attachment){if(!current)throw new Error('记录尚未保存。');const response=await fetch(fileUrl(current.id,attachment.id));if(!response.ok)throw new Error('图片读取失败，请刷新后重试。');return new File([await response.blob()],attachment.name,{type:attachment.mime});}
 async function copySaved(attachment:Attachment,cut=false){if(!current)return;setError('');try{await copyImage(await imageFile(attachment));if(cut){const updated=await delImage(current,attachment.id);setCurrent(updated);onSaved(updated);onToast('图片已剪切，可在其他记录中粘贴');}}catch(e){setError((e as Error).message);}}
 async function delImage(note:Note,id:string){return api<Note>('/notes/'+note.id+'/images/'+id,{method:'DELETE',body:JSON.stringify({revision:note.revision}),headers:{'Content-Type':'application/json'}});}
 async function copyPending(image:PendingImage,cut=false){await copyImage(image.file);if(cut){discardPending(image.id);onToast('图片已剪切，可在其他记录中粘贴');}}
 async function pasteImage(){try{if(navigator.clipboard?.read){try{const items=await navigator.clipboard.read();for(const item of items){const type=item.types.find(type=>imageExtensions[type]);if(type){addImages([new File([await item.getType(type)],`粘贴图片.${imageExtensions[type]}`,{type})]);return;}}}catch{/* Use the in-app clipboard or native Ctrl+V below. */}}if(localImageClipboard){addImages([localImageClipboard]);return;}throw new Error('剪贴板没有可读取的图片；也可以在正文里按 Ctrl+V，或使用「选择图片」。');}catch(e){setError((e as Error).message);}}
 async function remove(){if(!current)return;setBusy(true);try{await del('/notes/'+current.id,current.revision);localStorage.removeItem(draftKey);onDeleted();onToast('记录已删除，相关记忆已失效');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function pin(){if(!current||busy)return;setBusy(true);setError('');try{const result=await contractPatch('patchNotesById','/notes/'+current.id,{revision:current.revision,pinned:!current.pinned});setCurrent(result);onSaved(result);onToast(result.pinned?'已置顶这条记录':'已取消置顶');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function memory(){if(!current)return;try{await contractPost('postMemories','/memories',{content:current.content.slice(0,2000),scope:'通用',sourceId:current.id});onToast('已加入候选记忆，请到「我的记忆」确认');}catch(e){setError((e as Error).message);}}
 async function summarizeCurrent(){if(!current)return;setBusy(true);setError('');try{const result=await post<Note>('/notes/'+current.id+'/summarize',{});setCurrent(result);onSaved(result);onToast('AI 归纳已更新');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function makeEvent(){if(!current)return;setBusy(true);setError('');try{await contractPost('postEvents','/events',{title:current.title,summary:current.summary||current.content.slice(0,300),tags:current.tags,project:current.project,priority:'normal',dueAt:'',sourceNoteId:current.id});onSaved(current);onToast('已加入任务中的要事，可继续编辑等级与约定时间');onClose();location.hash='workTasks?view=events';}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function restoreDraft(){setCategoryChanged(false);if(current){setCategoryId(current.categoryId||'');setTitle(current.title);setContent(current.content);setProject(current.project||'');setTags(current.tags.join('，'));}setRecovered(false);try{const raw=localStorage.getItem(draftKey);if(raw){const draft=JSON.parse(raw);setTitle(draft.title);setContent(draft.content);setProject(draft.project);setTags(draft.tags);if(draft.categoryId){setCategoryId(draft.categoryId);setCategoryChanged(true);}setRecovered(true);}}catch{}setEditing(true);}
 return <Modal title={current?'记录详情':'记下此刻的想法'} onClose={close} closeDisabled={busy} wide className={`note-editor-dialog${editing?'':' note-reader-dialog'}`}><div className="note-detail note-editor-content">
 {editing?<form className="note-editor-form" onSubmit={event=>{event.preventDefault();void save();}} onKeyDown={event=>{
  if((event.ctrlKey||event.metaKey)&&event.key==='Enter'&&!event.nativeEvent.isComposing){
   event.preventDefault();event.currentTarget.requestSubmit();
  }
 }}>
  <div className="editor-scroll-area">
   {recovered&&<div className="subtle-notice">已恢复这个浏览器中尚未同步的草稿。</div>}
   <div className="editor-writing">
    <div className="editor-writing-field">

     <textarea ref={titleInput} id={`${editorId}-title`} rows={1} className="editor-title" aria-label="记录标题" placeholder="无标题" value={title} maxLength={200} onChange={e=>setTitle(e.target.value)}/>
    </div>
    <div className="editor-writing-field">

     <textarea id={`${editorId}-body`} autoFocus className="editor-body" aria-label="记录内容" placeholder="写下正文…" value={content} maxLength={100000} onChange={e=>setContent(e.target.value)} onPaste={e=>{const files=Array.from(e.clipboardData.items).filter(item=>item.kind==='file'&&item.type.startsWith('image/')).map(item=>item.getAsFile()).filter((file):file is File=>!!file);if(files.length)addImages(files);}}/>
    </div>
   </div>
   <details className="editor-metadata">
    <summary>项目与标签</summary>
    <div className="editor-fields">
     <label>旧项目标签<input list="project-options" placeholder="选择或填写项目" value={project} maxLength={80} onChange={e=>setProject(e.target.value)}/><datalist id="project-options">{projects.map(p=><option key={p} value={p}/>)}</datalist></label>
     <label>标签<input placeholder="如：灵感，工作" value={tags} onChange={e=>setTags(e.target.value)}/></label>
    </div>
   </details>
   <section className="editor-attachments" aria-label="记录图片">
    <div className="editor-image-tools">
     <input ref={imageInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden aria-label="选择记录图片" onChange={e=>{addImages(Array.from(e.target.files||[]));e.target.value='';}}/>
     <div className="editor-image-buttons">
      <button type="button" className="btn secondary" onClick={()=>imageInput.current?.click()} disabled={busy}><ImagePlus size={17} aria-hidden="true"/>选择图片</button>
      <button type="button" className="btn secondary" onClick={()=>void pasteImage()} disabled={busy}><ClipboardPaste size={17} aria-hidden="true"/>粘贴图片</button>
     </div>
    </div>
    {(pendingImages.length>0||current?.attachments.some(a=>a.mime.startsWith('image/')))&&<div className="editor-images">{current?.attachments.filter(a=>a.mime.startsWith('image/')).map(a=><div className="editor-image" key={a.id}><img src={fileUrl(current.id,a.id)} alt={a.name}/><div><span>{a.name}</span><button type="button" onClick={()=>void copySaved(a)} disabled={busy} aria-label={'复制图片：'+a.name}><Copy size={15}/>复制</button><button type="button" onClick={()=>void copySaved(a,true)} disabled={busy} aria-label={'剪切图片：'+a.name}><Scissors size={15}/>剪切</button></div></div>)}{pendingImages.map(image=><div className="editor-image" key={image.id}><img src={image.url} alt={image.file.name}/><div><span>{image.file.name} · 待保存</span><button type="button" onClick={()=>void copyPending(image)} disabled={busy} aria-label={'复制图片：'+image.file.name}><Copy size={15}/>复制</button><button type="button" onClick={()=>void copyPending(image,true)} disabled={busy} aria-label={'剪切图片：'+image.file.name}><Scissors size={15}/>剪切</button><button type="button" onClick={()=>discardPending(image.id)} disabled={busy} aria-label={'移除图片：'+image.file.name}><X size={15}/>移除</button></div></div>)}</div>}
   </section>
 {conflict&&<div className="conflict-box"><strong>另一台设备上的最新版本</strong><p>{conflict.content}</p><button type="button" className="btn secondary" onClick={()=>{setCurrent(conflict);setConflict(null);setError('已切换到最新版本基线。你的编辑仍保留，确认内容后再保存。');}}>保留我的编辑，基于新版保存</button></div>}
 </div>
 {error&&<div className="editor-save-error"><ErrorBanner message={error}/></div>}
 <footer className="editor-footer"><div className="editor-footer-start"><NoteCategoryPicker categories={categories} value={categoryId} emptyLabel="暂不分类" allowEmpty={!current?.categoryId} disabled={busy} loading={categoryLoading} error={categoryError} onRetry={()=>setCategoryAttempt(v=>v+1)} onSelect={id=>{setCategoryId(id);setCategoryChanged(id!==(current?.categoryId||''));return true;}}/><div className="editor-save-note"><span>{content.length.toLocaleString()} 字</span><span><kbd>Ctrl</kbd> + <kbd>Enter</kbd> 保存</span></div></div><button className="btn primary" disabled={busy||(!content.trim()&&!current?.attachments?.length&&!pendingImages.length)}>{busy?<Spinner label="保存中"/>:<><Save size={16}/>保存记录</>}</button></footer></form>:current&&<NoteDetailView note={current} busy={busy} error={error} markdownPreview={markdownPreview} onPreviewChange={setMarkdownPreview}
  onUpdated={updated=>{setCurrent(updated);onSaved(updated);}} onBusyChange={setBusy} onCopyImage={copySaved} onEdit={()=>{setConfirmDelete(false);void restoreDraft();}}
  onOrganize={()=>onOrganize(current)} onSummarize={summarizeCurrent} onMakeEvent={makeEvent} onPin={pin} onMemory={memory} onDelete={()=>setConfirmDelete(true)} onDiscuss={onClose}/>}
 {confirmDelete&&<div className="confirm-inline" role="alert"><div><strong>删除这条记录？</strong><p>原文件与检索内容会被移除，关联记忆将停用。此操作无法撤销。</p></div><button className="btn secondary" onClick={()=>setConfirmDelete(false)} disabled={busy}>取消</button><button className="btn danger-solid" onClick={remove} disabled={busy}>{busy?<Spinner label="删除中"/>:<><Check size={15}/>确认删除</>}</button></div>}
 </div></Modal>;
}
