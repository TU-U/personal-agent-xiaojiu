import {installNotes} from './domain/notes/index.mjs';
import {installConversation} from './agent/conversation-routes.mjs';
import {installAccounting} from './domain/accounting/index.mjs';
import {installContractRoutes} from './core/contracts.mjs';
import {withAiContext} from './core/ai-context.mjs';
import {createWorkerStatus} from './jobs/worker-status.mjs';
import {conversationSourceIssue} from './agent/conversation-source-state.mjs';
import {businessDataExport} from './core/backups/data-export.mjs';
import {memorySourcePreview} from './domain/memory/memory-source.mjs';
import {upgradeTodo,assertTodoChange,assertTodoRemoval} from './domain/notes/todo-supervision.mjs';
import {petChat} from './pet/pet-chat.mjs';
import {installPetReminders} from './pet/pet-reminders.mjs';
import {memoryScopeIssue} from './domain/memory/memory-scope.mjs';
import {memorySourceIssue} from './domain/memory/memory-source.mjs';
import {refreshMemoryCandidates,pendingMemoryBatches} from './domain/memory/memory-lifecycle.mjs';
import {patchMemory,createMemory} from './domain/memory/memory-state.mjs';
import {checkArtifactRevision,sendArtifact} from './agent/artifact-output.mjs';
import {calendarDay,validDay,installTodoCarry,rolloverTodos} from './domain/notes/todo-days.mjs';
import {installClassification} from './domain/notes/classification.mjs';
import {installCategories} from './domain/notes/categories.mjs';
import {deviceSession,revokeDevices,installDeviceLogin,installDeviceLogout,payloadHash} from './core/device-auth.mjs';
import express from 'express';
import {fork} from 'node:child_process';
import {installFileJobs} from './jobs/file-jobs.mjs';
import {installAudioJobs} from './jobs/audio-jobs.mjs';
import {installCapabilities} from './core/capabilities.mjs';
import {installBackups} from './core/backups/backup-routes.mjs';
import {validate,settingsPatchSchema} from './core/validation.mjs';
import {installTaskModule,startTaskModule,taskEventsSnapshot} from './domain/tasks/index.mjs';
import {installLibrary} from './domain/library/library.mjs';
import path from 'node:path';
import {existsSync} from 'node:fs';
import {createDesktopRuntime} from './core/desktop-runtime.mjs';
import {randomBytes,randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {db,DATA_DIR,all,get,save,remove,transaction,getSetting,setSetting,verifyCode,hashCode,now} from './store.mjs';
import {searchNotes,generateArtifact,providerAvailable,providerConfig,complete} from './ai/engine.mjs';
import {preserveIndexProfile} from './retrieval/index/managed-index.mjs';
import {hybridAvailable,startIndexer,retrievalConfig} from './retrieval/retrieval.mjs';
import {AI_LOG_FILE,recentAiEvents} from './core/ai-log.mjs';
import {webSearchAvailable,webSearchKey} from './ai/web/web-search.mjs';
const app=express(); const port=Number(process.env.PORT||4317); const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const contractRoutes=installContractRoutes(app);
app.disable('x-powered-by');
app.use((req,res,next)=>{ res.setHeader('X-Content-Type-Options','nosniff'); res.setHeader('Referrer-Policy','same-origin'); res.setHeader('X-Frame-Options','DENY'); if(req.path.startsWith('/api')) res.setHeader('Cache-Control','no-store'); next(); });
app.use(express.json({limit:'2mb'}));
const fail=(message,status=400,extra={})=>Object.assign(new Error(message),{status,...extra});
const validString=(v,max=100000)=>typeof v==='string'&&v.length<=max;
function requireRevision(req) { if(!Number.isInteger(req.body.revision)) throw fail('缺少内容版本，请刷新后再试。'); return req.body.revision; }
function cookieToken(req){ const entry=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('shiguang_session=')); return entry?.slice('shiguang_session='.length); }
function authenticated(req){ if(req.headers.authorization) return deviceSession(req); const t=cookieToken(req); return t&&db.prepare('SELECT token FROM sessions WHERE token=? AND expires>?').get(t,Date.now()); }
app.use('/api',(req,res,next)=>{
 if(['GET','HEAD','OPTIONS'].includes(req.method)) return next();
 const origin=req.headers.origin; if(origin) { try { if(new URL(origin).host!==req.headers.host) throw new Error(); }catch{ return res.status(403).json({error:'请求来源不匹配，请从当前站点操作。'}); } }
 next();
});
const desktopRuntime=createDesktopRuntime({db,dataDir:DATA_DIR,root,port,stop:()=>process.kill(process.pid,'SIGTERM')});
app.get('/api/health',(_req,res)=>{res.setHeader('X-Xiaojiu-Instance',desktopRuntime.instance);res.json({ok:true,version:'0.1.0'});});
app.get('/api/session',(req,res)=>res.json({authenticated:!!authenticated(req),demoAccess:getSetting('demoAccess',false)}));
const attempts=new Map();
installDeviceLogin(app,attempts,fail);
app.post('/api/login',(req,res)=>{
 const ip=req.ip; const a=attempts.get(ip); if(a&&a.count>=12&&a.until>Date.now()) throw fail('尝试次数过多，请 5 分钟后再试。',429);
 if(!validString(req.body.code,200)||!verifyCode(req.body.code)) { attempts.set(ip,{count:(a&&a.until>Date.now()?a.count:0)+1,until:Date.now()+300000}); throw fail('访问口令不正确，请重新输入。',401); }
 attempts.delete(ip); const token=randomBytes(32).toString('hex'); db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now()); db.prepare('INSERT INTO sessions(token,expires) VALUES(?,?)').run(token,Date.now()+30*86400000);
 res.setHeader('Set-Cookie',`shiguang_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000${process.env.COOKIE_SECURE==='true'?'; Secure':''}`); res.json({ok:true});
});
app.use('/api',(req,_res,next)=>{ if(!authenticated(req)) return next(fail('登录已过期，请重新进入你的空间。',401)); next(); });
app.use(desktopRuntime.middleware);
app.use('/api',(req,_res,next)=>withAiContext({requestId:randomUUID(),method:req.method,endpoint:req.path,threadId:req.body?.threadId,taskId:req.body?.taskId,sourceId:req.body?.sourceId},next));
installDeviceLogout(app,fail);
installBackups(app,DATA_DIR);
const workerStatus=createWorkerStatus({enabled:process.env.FILE_WORKER_ENABLED!=='false'});
app.get('/api/settings/worker',(_req,res)=>{const counts=Object.fromEntries(db.prepare('SELECT state,count(*) AS count FROM background_jobs GROUP BY state').all().map(row=>[row.state,row.count]));res.json({...workerStatus.snapshot(),counts});});
installFileJobs(app);
installAudioJobs(app);
installCapabilities(app);
installCategories(app);
installPetReminders(app);
installClassification(app);
installLibrary(app);
installTaskModule(app,{fail,validString,requireRevision});
startIndexer();
app.post('/api/logout',(req,res)=>{ db.prepare('DELETE FROM sessions WHERE token=?').run(cookieToken(req)); res.setHeader('Set-Cookie','shiguang_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');res.json({ok:true}); });
app.get('/api/bootstrap',(_req,res)=>{
 rolloverTodos();
 refreshMemoryCandidates();
 const notes=all('note');res.json({notes:notes.map(note=>({...note,referenceIssue:conversationSourceIssue(note,'note')})),pendingMemoryBatches:pendingMemoryBatches(),events:taskEventsSnapshot(),todos:all('todo').sort((a,b)=>Number(a.done)-Number(b.done)||b.createdAt.localeCompare(a.createdAt)),transactions:all('transaction'),accountingBudget:all('accountingBudget')[0]||{amountCents:200000},memories:all('memory').map(memory=>({...memory,sourceIssue:memorySourceIssue(memory)||memoryScopeIssue(memory)})),artifacts:all('artifact'),tasks:all('task').slice(0,30),conversations:all('conversation').slice(0,200),cursor:db.prepare('SELECT COALESCE(MAX(seq),0) n FROM changes').get().n,settings:{name:getSetting('name','我的空间'),modelEnabled:providerAvailable(),model:providerConfig().model||'',hybridEnabled:hybridAvailable(),webSearchEnabled:webSearchAvailable(),demoAccess:getSetting('demoAccess',false)},serverTime:now()});
});
app.get('/api/changes',(req,res)=>{ const since=Number(req.query.since||0); if(!Number.isSafeInteger(since)||since<0) throw fail('无效同步游标。');rolloverTodos();const cursor=db.prepare('SELECT COALESCE(MAX(seq),0) n FROM changes').get().n;res.json({changed:cursor!==since,cursor}); });
app.get('/api/search',(req,res)=>res.json({notes:searchNotes(String(req.query.q||''),{project:String(req.query.project||''),tag:String(req.query.tag||''),type:String(req.query.type||'')})}));
function todoData(body,old={}){
 const title=body.title??old.title??'';
 if(!validString(title,160)||!title.trim())throw fail('待办内容不能为空，最多 160 字。');
 const localDay=calendarDay;
 const day=body.day??old.day??localDay(old.createdAt||now());
 if(!validDay(day))throw fail('请选择有效的待办日期。');
 if(body.done!==undefined&&typeof body.done!=='boolean')throw fail('完成状态必须为真或假。');
 const done=body.done===undefined?!!old.done:!!body.done;
 return {...old,title:title.trim(),day,timeZone:'Asia/Shanghai',done,completedAt:done?(old.done?old.completedAt||now():now()):null};
}
installTodoCarry(app);
app.post('/api/todos/:id/upgrade',(req,res)=>res.json(upgradeTodo(req.params.id,req.body)));
app.post('/api/todos',(req,res)=>{
 const {opId}=req.body;
 if(opId===undefined)return res.status(201).json(transaction(()=>save('todo',todoData(req.body))));
 if(!validString(opId,100)||opId.length<8)throw fail('无效操作标识。');
 const key='todo-create:'+opId;
 const hash=payloadHash(req.body);
 const result=transaction(()=>{
  const previous=db.prepare('SELECT result FROM operations WHERE id=?').get(key);
  if(previous){
   const receipt=JSON.parse(previous.result);
   if(receipt.hash!==hash)throw fail('待办内容已变化，请重新提交。',409);
   const todo=get(receipt.todoId,'todo');
   if(!todo)throw fail('先前创建的待办已删除。',410);
   return todo;
  }
  const todo=save('todo',todoData(req.body));
  db.prepare('INSERT INTO operations(id,result) VALUES(?,?)').run(key,JSON.stringify({hash,todoId:todo.id}));
  return todo;
 });
 res.status(201).json(result);
});
app.patch('/api/todos/:id',(req,res)=>{const old=get(req.params.id,'todo');if(!old)throw fail('待办不存在或已删除。',404);res.json(transaction(()=>{assertTodoChange(old,req.body);return save('todo',todoData(req.body,old),requireRevision(req));}));});
app.delete('/api/todos/:id',(req,res)=>{transaction(()=>{assertTodoRemoval(get(req.params.id,'todo'));remove(req.params.id,'todo',requireRevision(req));});res.json({ok:true});});
installAccounting(app,{complete,providerAvailable,requireRevision});
app.post('/api/pet/chat',async(req,res)=>res.json(await petChat(req.body)));
installNotes(app,{fail,validString,requireRevision});
installConversation(app,{fail,validString,requireRevision});
app.post('/api/tasks',async(req,res)=>{
 if(!['weekly','article'].includes(req.body.template))throw fail('请选择周报或主题整理。');if(![7,30,3650].includes(req.body.days))throw fail('请选择有效时间范围。');if(!validString(req.body.instructions||'',1000)||!validString(req.body.project||'',80))throw fail('写作要求或项目名称过长。');
 if(all('task').filter(t=>t.status==='running').length>=2)throw fail('已有任务正在运行，请稍等一会儿。',429);
 const task=transaction(()=>save('task',{title:req.body.template==='weekly'?'整理工作周报':'整理主题文章',status:'running',template:req.body.template}));
 try{const result=await generateArtifact(req.body);if(result.sources.some(s=>{const source=get(s.id,'note');return !source||source.revision!==s.revision;}))throw fail('生成期间有来源被修改或删除，请重试。',409);
 const artifact=transaction(()=>{const a=save('artifact',{...result,taskId:task.id});save('task',{...task,status:'succeeded',artifactId:a.id},task.revision);return a;});res.status(201).json(artifact);
 }catch(e){transaction(()=>save('task',{...task,status:'failed',error:e.message},task.revision));throw e;}
});
app.get('/api/artifacts/:id',(req,res)=>{const a=get(req.params.id,'artifact');if(!a)throw fail('成果不存在。',404);checkArtifactRevision(a,req.query.revision);res.json(a);});
app.get('/api/artifacts/:id/download',(req,res)=>{const a=get(req.params.id,'artifact');if(!a)throw fail('成果不存在。',404);sendArtifact(res,a,req.query.revision);});
app.patch('/api/artifacts/:id',(req,res)=>{const old=get(req.params.id,'artifact');if(!old)throw fail('成果不存在。',404);if(!validString(req.body.body)||!req.body.body.trim()||!validString(req.body.title,200)||!req.body.title.trim())throw fail('标题与正文不能为空，且不能超过长度限制。');res.json(transaction(()=>save('artifact',{...old,body:req.body.body,title:req.body.title,originMode:old.originMode||old.mode,mode:'human',editedAt:now()},requireRevision(req))));});
app.delete('/api/artifacts/:id',(req,res)=>{transaction(()=>remove(req.params.id,'artifact',requireRevision(req)));res.json({ok:true});});
app.post('/api/memories',(req,res)=>res.status(201).json(createMemory(req.body)));
app.get('/api/memories/:id/source-review',(req,res)=>res.json(memorySourcePreview(req.params.id)));
app.patch('/api/memories/:id',async(req,res)=>res.json(await patchMemory(req.params.id,req.body)));
app.delete('/api/memories/:id',(req,res)=>{transaction(()=>remove(req.params.id,'memory',requireRevision(req)));res.json({ok:true});});
app.get('/api/settings',(_req,res)=>{const c=providerConfig();res.json({name:getSetting('name','我的空间'),provider:{baseUrl:c.baseUrl||'',model:c.model||'',hasKey:!!c.apiKey,environmentManaged:false},webSearch:{provider:'brave',hasKey:!!webSearchKey(),environmentManaged:!!process.env.BRAVE_SEARCH_API_KEY},demoAccess:getSetting('demoAccess',false)});});
app.patch('/api/settings',(req,res)=>{
 req.body=validate(settingsPatchSchema,req.body,{label:'设置'});
 transaction(()=>{
 if(req.body.name!==undefined){if(!validString(req.body.name,30)||!req.body.name.trim())throw fail('空间名称应为 1–30 字。');setSetting('name',req.body.name.trim());}
 if(req.body.provider){const p=req.body.provider;if(!validString(p.baseUrl,500)||!validString(p.model,100)||!validString(p.apiKey??'',1000))throw fail('模型配置无效。');if(p.baseUrl){let u;try{u=new URL(p.baseUrl);}catch{throw fail('请输入有效的模型接口地址。');}if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.search||u.hash)throw fail('模型接口需要 http(s) 地址，不含账号、查询参数或片段。');}const old=providerConfig();setSetting('provider',{baseUrl:p.baseUrl.trim().replace(/\/$/,''),model:p.model.trim(),apiKey:p.clearKey?'':p.apiKey||old.apiKey||''});}
 if(req.body.visionProvider!==undefined){const value=req.body.visionProvider;const old=getSetting('visionProvider',null)||{};setSetting('visionProvider',value===null?null:{baseUrl:value.baseUrl.replace(/\/$/,''),model:value.model,apiKey:value.clearKey?'':value.apiKey||old.apiKey||''});}
 if(req.body.retrieval){const value=req.body.retrieval,old=retrievalConfig();setSetting('retrieval',{...preserveIndexProfile(old,value),qdrant:value.qdrant.replace(/\/$/,''),embedding:value.embedding.replace(/\/$/,''),model:value.model,apiKey:value.clearKey?'':value.apiKey||old.apiKey||old.key||''});}
 if(req.body.webSearch){const value=req.body.webSearch;if(!validString(value.apiKey??'',1000))throw fail('搜索密钥无效。');if(value.clearKey)setSetting('braveSearchKey','');else if(value.apiKey?.trim())setSetting('braveSearchKey',value.apiKey.trim());}
 if(req.body.accessCode!==undefined){if(!validString(req.body.accessCode,100)||req.body.accessCode.length<8)throw fail('新口令至少 8 位，最多 100 位。');setSetting('access',hashCode(req.body.accessCode));setSetting('demoAccess',false);db.prepare('DELETE FROM sessions WHERE token!=?').run(cookieToken(req)||'');revokeDevices(deviceSession(req)?.token_hash||'');}
 if(req.body.provider||req.body.webSearch||req.body.visionProvider!==undefined||req.body.retrieval)setSetting('capabilityConfigRevision',getSetting('capabilityConfigRevision',0)+1);
 });
 res.json({ok:true});
});
app.post('/api/settings/test',async(_req,res)=>{
 if(!providerAvailable())throw fail('请先保存模型地址与名称。');
 const revision=getSetting('capabilityConfigRevision',0);
 const response=await complete('请用中文简短回答。','请只回复：连接成功');
 if(revision!==getSetting('capabilityConfigRevision',0))throw fail('测试期间配置已更改，请测试最新保存的配置。',409);
 res.json({ok:true,response:response.slice(0,150),configRevision:revision});
});
app.get('/api/ai/logs',(_req,res)=>res.json({items:recentAiEvents(80),file:AI_LOG_FILE}));
app.get('/api/export',(_req,res)=>{res.setHeader('Content-Disposition','attachment; filename="shiguang-export.json"');res.json(businessDataExport());});
contractRoutes.assertComplete();
app.use('/api',(_req,_res,next)=>next(fail('接口不存在。',404)));
if(existsSync(path.join(root,'dist'))){app.use(express.static(path.join(root,'dist')));app.get('/{*path}',(_req,res)=>res.sendFile(path.join(root,'dist/index.html')));}
app.use((err,req,res,_next)=>{if(err.code==='LIMIT_FILE_SIZE')return res.status(413).json({error:(/^\/api\/(?:v1\/)?transactions\//.test(req.path)||/^\/api\/(?:v1\/)?accounting\/imports/.test(req.path))?'文件超过 12 MB，请压缩截图或拆分账单后重试。':'文件超过 25 MB，请压缩或拆分后再导入。'});if(err.type==='entity.too.large')return res.status(413).json({error:'提交内容过大，请减少内容后重试。'});if(err instanceof SyntaxError&&'body' in err)return res.status(400).json({error:'请求内容格式不正确。'});if(!err.status)console.error('[server]',err.message);res.status(err.status||500).json({error:err.status?err.message:'服务暂时遇到问题，请稍后重试。',...(err.current?{current:err.current}:{})});});
rolloverTodos();
const todoRolloverTimer=setInterval(()=>{try{rolloverTodos();}catch(error){console.error('[todo-rollover]',error.message);}},30_000);
todoRolloverTimer.unref();
startTaskModule();
const httpServer=app.listen(port,process.env.HOST||'0.0.0.0',()=>console.log(`\n拾光已启动：http://localhost:${port}\n数据目录：${DATA_DIR}\n${getSetting('demoAccess')?'演示口令：shiguang-demo（设置中可修改）':'使用你设置的访问口令'}\n`));
httpServer.once('listening',()=>desktopRuntime.start());

// Isolate heavy document parsing from the API event loop; child exits with its parent.
let fileWorker,workerRestart,serverClosing=false;
function launchFileWorker(){fileWorker=fork(new URL('./jobs/workers/file-worker.mjs',import.meta.url),[],{env:{...process.env,LLM_BASE_URL:providerConfig().baseUrl||'',LLM_MODEL:providerConfig().model||'',LLM_API_KEY:providerConfig().apiKey||'',DATA_DIR,SEED_DEMO:'false',WORKER_MODE:'true'},stdio:['ignore','inherit','inherit','ipc']});const child=fileWorker;workerStatus.start(child.pid);child.on('message',message=>{if(child===fileWorker)workerStatus.message(child.pid,message);});child.on('exit',()=>{workerStatus.exit(child.pid);if(!serverClosing)workerRestart=setTimeout(launchFileWorker,3000);});}
if(process.env.FILE_WORKER_ENABLED!=='false')launchFileWorker();
function stopFileWorker(){serverClosing=true;clearInterval(todoRolloverTimer);clearTimeout(workerRestart);fileWorker?.kill('SIGTERM');setTimeout(()=>process.exit(0),100).unref();}
process.on('SIGTERM',stopFileWorker);process.on('SIGINT',stopFileWorker);
