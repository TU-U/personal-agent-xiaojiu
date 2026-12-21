import {threadKey,useThreadHistory} from './useThreadHistory';
import {useAssistantSend} from './useAssistantSend';
import {useChatPolicy} from './useChatExecution';
import {contractPost} from './api';
import {contractGet} from './api';
import {randomId} from './randomId';
import {restorePendingConversation} from './pendingConversation';
import useThreadDirectory from './useThreadDirectory';
import type {ThreadItem} from './useThreadDirectory';
import {useState,useRef,useEffect,useLayoutEffect} from 'react';
import {ArrowUp,Search,ArrowUpRight,BookOpen,Paperclip,X,FileText,CalendarClock,Globe2,Copy,ChevronDown,ListTodo,MessagesSquare,Plus} from 'lucide-react';
import {post,api} from './api';
import {Markdown,Sources,Spinner,ErrorBanner,Logo,Modal} from './components';
import type {Bootstrap,Conversation,ConversationReference,EventRecord,Note} from './types';
import MemoryReview from './MemoryReview';
import ConversationSidebar from './ConversationSidebar';
import AssistantResearch from './AssistantResearch';
import type {ResearchDraft} from './ResearchTasks';
import {usePetTarget} from './usePetTarget';
import './Assistant.css';

function resizeComposerInput(input:HTMLTextAreaElement|null){if(input){input.style.height='auto';input.style.height=`${input.scrollHeight}px`;}}
export default function Assistant({data,onRefresh,onOpen,onOpenEvent,onToast,onOpenLibrary}:{data:Bootstrap;onRefresh:()=>Promise<void>;onOpen:(n:Note)=>void;onOpenEvent:(event:EventRecord)=>void;onToast:(s:string)=>void;onOpenLibrary:()=>void}){
 const [restored]=useState(restorePendingConversation);
 const [query,setQuery]=useState(restored?.payload.query||''),[project,setProject]=useState(restored?.payload.project||''),[error,setError]=useState(''),[activeThread,setActiveThread]=useState<string|null>(restored?.payload.threadId||null),[latest,setLatest]=useState<Conversation|null>(null);
 const viewEpoch=useRef(0);
 const [research,setResearch]=useState<{draft?:ResearchDraft;id?:string}|null>(null);
 usePetTarget('assistant',item=>{if(item.sourceKind!=='workTask')return false;setResearch({id:item.actionTarget.id});return true;});
 const [inputToolsOpen,setInputToolsOpen]=useState(false);
 const [topicsOpen,setTopicsOpen]=useState(()=>{
  try{return localStorage.getItem('shiguang-assistant-topics-collapsed')!=='true';}catch{return true;}
 });
 useEffect(()=>{try{localStorage.setItem('shiguang-assistant-topics-collapsed',String(!topicsOpen));}catch{/* Keep the switch usable when storage is unavailable. */}},[topicsOpen]);
 const inputTools=useRef<HTMLElement>(null),toolsTrigger=useRef<HTMLButtonElement>(null),composerInput=useRef<HTMLTextAreaElement>(null);
 useLayoutEffect(()=>resizeComposerInput(composerInput.current),[query]);
 useEffect(()=>{
  const input=composerInput.current;if(!input)return;let width=input.clientWidth;
  const observer=new ResizeObserver(()=>{if(input.clientWidth!==width){width=input.clientWidth;resizeComposerInput(input);}});
  observer.observe(input);return()=>observer.disconnect();
 },[]);
 useEffect(()=>{
  if(!inputToolsOpen)return;
  inputTools.current?.querySelector<HTMLButtonElement>('[data-composer-first]')?.focus({preventScroll:true});
  const outside=(event:PointerEvent|FocusEvent)=>{const target=event.target as Node;if(!inputTools.current?.contains(target)&&!toolsTrigger.current?.contains(target))setInputToolsOpen(false);};
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();setInputToolsOpen(false);toolsTrigger.current?.focus({preventScroll:true});}};
  document.addEventListener('pointerdown',outside);document.addEventListener('focusin',outside);document.addEventListener('keydown',escape);
  return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('focusin',outside);document.removeEventListener('keydown',escape);};
 },[inputToolsOpen]);
 function closeInputTools(){setInputToolsOpen(false);toolsTrigger.current?.focus({preventScroll:true});}
 const [projectId,setProjectId]=useState(restored?.payload.projectId||''),[stableProjects,setStableProjects]=useState<{id:string;name:string}[]>([]),[projectError,setProjectError]=useState('');
 useEffect(()=>{let valid=true;void contractGet('getProjects','/projects').then(result=>{if(valid)setStableProjects(result.items);}).catch(e=>{if(valid)setProjectError(e.message);});return()=>{valid=false;};},[]);
 const [memoryTarget,setMemoryTarget]=useState<string|null>(null);
 useEffect(()=>{const open=()=>{const raw=sessionStorage.getItem('memoryDiscussion');if(!raw)return;sessionStorage.removeItem('memoryDiscussion');let id:string;try{id=JSON.parse(raw).id;if(typeof id!=='string')return;}catch{return;}const epoch=++viewEpoch.current;void contractGet('getConversationsById','/conversations/'+encodeURIComponent(id)).then(turn=>{if(viewEpoch.current!==epoch)return;setSourceOpening(false);setRequiredReference(null);setActiveThread(threadKey(turn));setLatest(turn);setMemoryTarget(turn.id);setReferences(turn.references||[]);setProject(turn.project||'');setProjectId(turn.projectId||'');setError('');}).catch(e=>{if(viewEpoch.current===epoch)setError(e.message);});};open();window.addEventListener('memory-discussion',open);return()=>{window.removeEventListener('memory-discussion',open);};},[]);
 const creatingThread=useRef<Promise<string>|null>(null);
 async function ensureThread(){if(activeThread)return activeThread;if(creatingThread.current)return creatingThread.current;const epoch=viewEpoch.current;const promise=contractPost('postThreads','/threads',{id:randomId()}).then(result=>{if(viewEpoch.current===epoch)setActiveThread(result.threadId);return result.threadId;});creatingThread.current=promise;try{return await promise;}finally{creatingThread.current=null;}}
 const webPolicy=useChatPolicy(activeThread,ensureThread);

 const [references,setReferences]=useState<ConversationReference[]>(restored?.references||[]),[pickerOpen,setPickerOpen]=useState(false),[pickerType,setPickerType]=useState<'note'|'event'>('note'),[pickerSearch,setPickerSearch]=useState(''),[pickerLimit,setPickerLimit]=useState(100);
 useEffect(()=>setPickerLimit(100),[pickerType,pickerSearch,pickerOpen]);
 const [requiredReference,setRequiredReference]=useState<ConversationReference|null>(null),[sourceOpening,setSourceOpening]=useState(false);
 const currentReferenceState=useRef({thread:activeThread,references});currentReferenceState.current={thread:activeThread,references};
 useEffect(()=>{if(requiredReference&&references.length<5){setReferences(old=>[...old.filter(ref=>ref.kind!==requiredReference.kind||ref.id!==requiredReference.id),requiredReference]);setRequiredReference(null);}},[references,requiredReference]);
 const [brief,setBrief]=useState(''),[briefOpen,setBriefOpen]=useState(false),[briefBusy,setBriefBusy]=useState(false),[briefCopyError,setBriefCopyError]=useState('');
 const [context,setContext]=useState<{text:string;notice?:string;uncoveredCount?:number;status?:string;version?:number}>({text:''});
 const [contextAttempt,setContextAttempt]=useState(0),[contextBusy,setContextBusy]=useState(false);
 useEffect(()=>{let valid=true;setContext({text:''});if(activeThread)void contractGet('getThreadsByIdContext','/threads/'+activeThread+'/context').then(value=>{if(valid)setContext(value);}).catch(e=>{if(valid)setContext({text:'',notice:e.message});});return()=>{valid=false;};},[activeThread,data.conversations.length,contextAttempt]);
 async function rebuildContext(){if(!activeThread||contextBusy)return;const target=activeThread,epoch=viewEpoch.current;setContextBusy(true);try{await post('/threads/'+target+'/context',{});if(viewEpoch.current===epoch)setContextAttempt(v=>v+1);}catch(e){if(viewEpoch.current===epoch)setError((e as Error).message);else onToast('原话题摘要更新失败，请返回原话题重试。');}finally{setContextBusy(false);}}

 useEffect(()=>{
  const open=()=>{const draft=sessionStorage.getItem('libraryDiscussion');if(!draft)return;sessionStorage.removeItem('libraryDiscussion');const epoch=++viewEpoch.current;setSourceOpening(true);
   void (async()=>{try{const ref=JSON.parse(draft);if(ref.kind!=='libraryFile'||typeof ref.id!=='string')throw new Error('资料引用入口无效，请重新选择。');const target=await contractPost('postSourceThreads','/source-threads',{kind:'libraryFile',id:ref.id});if(viewEpoch.current!==epoch)return;sessionStorage.setItem('sourceDiscussion',JSON.stringify(target));window.dispatchEvent(new Event('source-discussion'));}catch(cause){setSourceOpening(false);setError((cause as Error).message);}})();
  };open();window.addEventListener('library-discussion',open);return()=>window.removeEventListener('library-discussion',open);
 },[]);
 const {historyCursor,olderBusy,loadedThread,historyError,reloadHistory,loadOlder,turns}=useThreadHistory(activeThread,data.conversations,latest);
 useEffect(()=>{const open=()=>{const raw=sessionStorage.getItem('sourceDiscussion');if(!raw)return;const epoch=++viewEpoch.current;setSourceOpening(true);void (async()=>{try{const target=JSON.parse(raw);if(typeof target.threadId!=='string'||!target.reference||!['note','event','libraryFile'].includes(target.reference.kind)||typeof target.reference.id!=='string')throw new Error('来源讨论入口数据无效，请回到来源重试。');
 const current=currentReferenceState.current;
 const existing=current.thread===target.threadId?current.references:(await contractGet('getThreadsByIdTurns',`/threads/${encodeURIComponent(target.threadId)}/turns?limit=1`)).items.at(-1)?.references||[];
 if(viewEpoch.current!==epoch)return;
 const match=existing.some(ref=>ref.kind===target.reference.kind&&ref.id===target.reference.id);
 const full=!match&&existing.length>=5;
 setActiveThread(target.threadId);setProjectId(target.projectId||'');setProject('');setReferences(match?existing.map(ref=>ref.kind===target.reference.kind&&ref.id===target.reference.id?target.reference:ref):full?existing:[...existing,target.reference]);setRequiredReference(full?target.reference:null);setLatest(null);setError(full?'当前话题已有5条引用，请先移除一条，再加入本次来源。':'');if(full)setPickerOpen(true);reloadHistory();sessionStorage.removeItem('sourceDiscussion');
 }catch(e){if(viewEpoch.current===epoch)setError((e as Error).message);}finally{if(viewEpoch.current===epoch)setSourceOpening(false);}})();};open();window.addEventListener('source-discussion',open);return()=>window.removeEventListener('source-discussion',open);},[]);

 const output=useRef<HTMLDivElement>(null);
 const projects=[...new Set(data.notes.map(n=>n.project).filter(Boolean))];
 const directory=useThreadDirectory(data.cursor);const threads=directory.items;
 const pickerItems=(pickerType==='note'?data.notes:data.events).filter(item=>!pickerSearch.trim()||(item.title+' '+(pickerType==='note'?[(item as Note).content,(item as Note).summary,...((item as Note).transcript?.segments||[]).map(segment=>segment.text)].filter(Boolean).join(' '):(item as EventRecord).summary)).toLocaleLowerCase().includes(pickerSearch.trim().toLocaleLowerCase()));
 useEffect(()=>{if(memoryTarget&&latest?.id!==memoryTarget)setMemoryTarget(null);},[latest,memoryTarget]);
 useEffect(()=>{if(!memoryTarget||latest?.id!==memoryTarget)return;const handle=requestAnimationFrame(()=>{const element=document.getElementById('conversation-'+memoryTarget);element?.scrollIntoView({block:'center'});element?.focus({preventScroll:true});});return()=>cancelAnimationFrame(handle);},[memoryTarget,latest,loadedThread,turns.length]);
 useEffect(()=>{if(turns.length&&!memoryTarget)output.current?.scrollIntoView({behavior:'smooth',block:'start'});},[activeThread,latest,memoryTarget]);
 const {busy,progress,send}=useAssistantSend({
  restored,viewEpoch,ensureThread,activeThread,loadedThread,project,projectId,references,notes:data.notes,events:data.events,
  webSearch:webPolicy.webSearch,onRefresh,onToast,onError:setError,onAnswer:(result,text)=>{
   setActiveThread(threadKey(result));setLatest(result);setQuery(current=>current===text?'':current);
  },
 });
 function ask(text=query,continueRunId?:string){
  if(sourceOpening)return;
  if(requiredReference&&text.trim()&&!busy){
   setPickerOpen(true);setError('请先为本次来源腾出引用位置，再发送问题。');return;
  }
  return send(text,continueRunId);
 }
 async function removeThread(id:string){
  const epoch=viewEpoch.current;try{await api('/threads/'+id,{method:'DELETE'});if(currentReferenceState.current.thread===id){viewEpoch.current++;setSourceOpening(false);setRequiredReference(null);setActiveThread(null);setLatest(null);setProject('');setProjectId('');setReferences([]);setPickerOpen(false);setBriefOpen(false);setError('');}await onRefresh();onToast('已删除这个话题会话');}
  catch(e){if(viewEpoch.current===epoch)setError((e as Error).message);else onToast('删除话题或刷新列表失败：'+(e as Error).message);}
 }
 function selectThread(c:ThreadItem){setSourceOpening(false);setRequiredReference(null);viewEpoch.current++;const last=data.conversations.filter(turn=>threadKey(turn)===threadKey(c)).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)).at(-1)||c;setActiveThread(threadKey(c));setLatest(null);setProject(last.project||'');setProjectId(last.projectId||'');setReferences(last.references||[]);setError('');}
 function toggleReference(item:Note|EventRecord){const kind=pickerType;setReferences(current=>current.some(ref=>ref.kind===kind&&ref.id===item.id)?current.filter(ref=>!(ref.kind===kind&&ref.id===item.id)):current.length>=5?current:[...current,{id:item.id,kind,title:item.title,revision:item.revision}]);}
 async function makeBrief(){if(briefBusy||sourceOpening)return;if(requiredReference){setPickerOpen(true);setError('请先为本次来源腾出引用位置，再整理搜索简报。');return;}if(activeThread&&loadedThread!==activeThread){setError('话题历史尚未加载，请先重试加载。');return;}const topic=query.trim()||turns.at(-1)?.query||'';if(!topic){setError('先输入问题，再整理搜索简报。');return;}const epoch=viewEpoch.current;setBriefBusy(true);setError('');setBriefCopyError('');try{const result=await contractPost('postSearchBrief','/search-brief',{query:topic,references:references.map(({kind,id})=>({kind,id})),...(activeThread?{threadId:activeThread}:{})});if(viewEpoch.current!==epoch){onToast('话题已切换，未在当前话题打开原话题的搜索简报。');return;}setBrief(result.brief);setBriefOpen(true);}catch(e){if(viewEpoch.current===epoch)setError((e as Error).message);else onToast('原话题搜索简报整理失败，请返回原话题重试。');}finally{setBriefBusy(false);}}
 async function copyBrief(openDeepSeek=false){setBriefCopyError('');try{let pending:Promise<void>|null=null;if(navigator.clipboard?.writeText)pending=navigator.clipboard.writeText(brief);else{const field=document.createElement('textarea');field.value=brief;field.style.position='fixed';field.style.opacity='0';document.body.append(field);field.select();const copied=document.execCommand('copy');field.remove();if(!copied)throw new Error('复制失败');}if(openDeepSeek)window.open('https://chat.deepseek.com/','_blank','noopener,noreferrer');if(pending)await pending;onToast(openDeepSeek?'简报已复制，请在 DeepSeek 网页端粘贴并开启联网搜索':'搜索简报已复制');}catch{setBriefCopyError('浏览器未允许自动复制；请在简报中手动全选复制。');}}
 return <div className={`assistant-layout assistant-with-topics${topicsOpen?'':' assistant-topics-collapsed'}`}><section className="assistant-main assistant-workbench">
  <header className="assistant-titlebar">
   <h1>搭子</h1>
   <button type="button" className="assistant-title-mark" aria-label={topicsOpen?'收起话题右栏':'展开话题右栏'} title={topicsOpen?'收起话题右栏':'展开话题右栏'} aria-expanded={topicsOpen} aria-controls="assistant-topics-panel" onClick={()=>setTopicsOpen(open=>!open)}><MessagesSquare size={22} aria-hidden="true"/></button>
  </header>
  <div className="assistant-reading-pane" role="region" aria-label="对话内容" tabIndex={0}>
   {activeThread&&<details className="assistant-context">
    <summary><FileText size={17} aria-hidden="true"/><span>话题上下文摘要</span><ChevronDown size={17} aria-hidden="true"/></summary>
    <div className="assistant-context-body">{context.notice&&<p role="status">{context.notice}</p>}<Markdown>{context.text||'尚无压缩摘要；本轮在预算内直接读取未摘要的原始对话。'}</Markdown><div className="assistant-context-actions"><small>摘要版本 {context.version||0} · 较早未归纳 {context.uncoveredCount||0} 轮</small><button type="button" className="btn secondary" disabled={contextBusy||busy} onClick={()=>void rebuildContext()}>{contextBusy?'正在更新摘要…':'更新话题摘要'}</button></div></div>
   </details>}
   {historyError&&<div className="assistant-history-feedback"><ErrorBanner message={historyError}/><button type="button" className="btn secondary" onClick={()=>reloadHistory()}>重试加载话题</button></div>}
   {historyCursor&&<div className="assistant-history-more"><button type="button" className="btn secondary" disabled={olderBusy} onClick={()=>void loadOlder()}>{olderBusy?'加载中…':'加载更早消息'}</button></div>}
   {turns.map((turn,index)=><div id={'conversation-'+turn.id} tabIndex={-1} key={turn.id} ref={index===turns.length-1?output:undefined} className="answer-card"><div className="answer-question"><span>你说</span><h2>{turn.query}</h2>{turn.references?.length?<div className="answer-reference-list">{turn.references.map(ref=><span key={ref.kind+ref.id}>{ref.kind==='libraryFile'?'资料':ref.kind==='event'?'要事':'记录'} · {ref.title}</span>)}</div>:null}</div><div className="answer-meta"><Logo small/><strong>拾光助手</strong><span>{turn.webSearch?'联网分析':turn.mode==='model'?'AI 分析':'原文摘录'}</span></div>{turn.qualityNotice&&<div className="subtle-notice">{turn.qualityNotice}</div>}<Markdown>{turn.body}</Markdown>{turn.agentRun&&<div className="subtle-notice"><p>本轮模型调用 {turn.agentRun.calls}/6 · 费用上界 ¥{(turn.agentRun.costMicros/1000000).toFixed(4)} · 用时 {Math.ceil(turn.agentRun.elapsedMs/1000)} 秒{turn.agentRun.totalCalls>turn.agentRun.calls?` · 含此前继续累计 ${turn.agentRun.totalCalls} 次 / ¥${(turn.agentRun.totalCostMicros/1000000).toFixed(4)}`:''}</p>{turn.agentRun.canContinue&&<button type="button" className="btn secondary" disabled={busy||activeThread!==threadKey(turn)} onClick={()=>void ask('继续上一轮尚未完成的分析，基于已有资料回答。',turn.agentRun!.id)}>继续分析（追加最多 6 次 / 2 分钟 / ¥1）</button>}</div>}{turn.sources.length>0&&<div className="answer-sources"><h3>参考了 {turn.sources.length} 条资料</h3><Sources sources={turn.sources} notes={data.notes} events={data.events} onOpen={onOpen} onOpenEvent={onOpenEvent}/></div>}<MemoryReview turn={turn} onRefresh={async()=>{await onRefresh();if(memoryTarget===turn.id)setLatest(await contractGet('getConversationsById','/conversations/'+turn.id));}} onToast={onToast}/></div>)}
   {busy&&<div className="answer-loading"><Logo small/><div><Spinner label={progress.run?.threadId===activeThread?progress.run.phase:'正在处理问题…'}/>{progress.run?.threadId===activeThread&&<div role="status"><p>模型调用 {progress.run.calls}/6 · 费用上界 ¥{(progress.run.costMicros/1000000).toFixed(4)} · {Math.ceil(progress.run.elapsedMs/1000)}/120 秒</p>{progress.run.steps.slice(-3).map((step,i)=><p key={step.at+i}>{step.text}{step.notice?'：'+step.notice:''}</p>)}</div>}<ErrorBanner message={progress.error}/><p>达到任一上限会展示已有结果，继续前由你确认。</p></div></div>}
  </div>
  <section className="assistant-compose-dock" aria-label="提问与资料">
   {(sourceOpening||error)&&<div className="assistant-compose-notices">{sourceOpening&&<Spinner label="恢复来源话题与已有引用…"/>}<ErrorBanner message={error}/></div>}
   <section ref={inputTools} id="assistant-input-tools" className="assistant-input-tools" aria-label="输入工具面板" hidden={!inputToolsOpen}>
    <header className="assistant-tools-heading"><h2>添加资料与工具</h2><button type="button" aria-label="收起输入工具" onClick={closeInputTools}><X size={18}/></button></header>
    <button type="button" className="assistant-tool-row" data-composer-first aria-label="引用资料库" onClick={()=>{closeInputTools();onOpenLibrary();}}><BookOpen size={19} aria-hidden="true"/><span><strong>从资料库添加</strong><small>浏览已有文件</small></span><ArrowUpRight size={16} aria-hidden="true"/></button>
    <button type="button" className="assistant-tool-row" aria-label="引用记录或要事" onClick={()=>{closeInputTools();setPickerSearch('');setPickerOpen(true);}} disabled={busy}><Paperclip size={19} aria-hidden="true"/><span><strong>引用记录或要事</strong><small>补充这次对话的背景</small></span><ArrowUpRight size={16} aria-hidden="true"/></button>
    <label className="assistant-tools-scope"><span><BookOpen size={19} aria-hidden="true"/>资料范围</span><select aria-label="问答资料范围" value={projectId?'id:'+projectId:project?'legacy:'+project:''} onChange={e=>{const value=e.target.value;setProjectId(value.startsWith('id:')?value.slice(3):'');setProject(value.startsWith('legacy:')?value.slice(7):'');}}><option value="">全部记录</option>{projectId&&!stableProjects.some(p=>p.id===projectId)&&<option value={'id:'+projectId}>当前项目未加载或已失效</option>}<optgroup label="项目">{stableProjects.map(p=><option key={p.id} value={'id:'+p.id}>{p.name} · {p.id.slice(0,8)}</option>)}</optgroup><optgroup label="旧项目文字标签">{projects.map(p=><option key={p} value={'legacy:'+p}>{p}</option>)}</optgroup></select></label>
    <ErrorBanner message={projectError}/>
    {references.length>0&&<div className="assistant-tools-references"><span>已引用 {references.length} 条资料</span><div className="composer-references" aria-label="本轮引用的资料">{references.map(ref=>{const current=ref.kind==='libraryFile'?{title:ref.title}:ref.kind==='note'?data.notes.find(item=>item.id===ref.id):data.events.find(item=>item.id===ref.id);return <span className="composer-reference" key={ref.kind+ref.id}><span>{ref.kind==='libraryFile'?'资料':ref.kind==='event'?'要事':'记录'} · {current?.title||ref.title}{!current?'（已删除）':''}</span><button type="button" aria-label={'移除引用：'+ref.title} onClick={()=>setReferences(items=>items.filter(item=>item.kind!==ref.kind||item.id!==ref.id))}><X size={14}/></button></span>;})}</div></div>}
    <div className="assistant-tools-divider"/>
    <label className="assistant-tool-row chat-web-toggle" title="仅控制当前话题的网页搜索；关闭后仍可使用云端对话模型。"><Globe2 size={19} aria-hidden="true"/><span><strong>{webPolicy.loading?'读取联网设置…':webPolicy.saving?'保存联网设置…':'允许联网'}</strong><small>为当前话题查找网页信息</small></span><input type="checkbox" aria-label="允许联网" checked={webPolicy.webSearch} disabled={webPolicy.loading||webPolicy.saving} onChange={e=>void webPolicy.change(e.target.checked)}/></label>
    <ErrorBanner message={webPolicy.error}/>
    <button type="button" className="assistant-tool-row" aria-label="快速学习与调研" disabled={sourceOpening||!!requiredReference} onClick={()=>{closeInputTools();setResearch({draft:{goal:query.trim()||turns.at(-1)?.query||'',threadId:activeThread,references:[...references]}});}}><Search size={19} aria-hidden="true"/><span><strong>快速学习与调研</strong><small>发起调研，或查看已有计划与报告</small></span><ArrowUpRight size={16} aria-hidden="true"/></button>
    <button type="button" className="assistant-tool-row" aria-label="从这个话题创建任务" disabled={!query.trim()&&!turns.length} onClick={()=>{closeInputTools();sessionStorage.setItem('taskDraft',JSON.stringify({goal:query.trim()||turns.at(-1)?.query||'',threadId:activeThread,references}));location.hash='workTasks';}}><ListTodo size={19} aria-hidden="true"/><span><strong>创建任务</strong><small>把讨论变成下一步行动</small></span><ArrowUpRight size={16} aria-hidden="true"/></button>
    <button type="button" className="assistant-tool-row" aria-label="整理搜索简报 · 去 DeepSeek 网页端" disabled={busy||briefBusy||sourceOpening||!!activeThread&&loadedThread!==activeThread||(!query.trim()&&!turns.length)} onClick={()=>{closeInputTools();void makeBrief();}}><Copy size={19} aria-hidden="true"/><span><strong>{briefBusy?'整理中…':'整理搜索简报'}</strong><small>带着背景去 DeepSeek 搜索</small></span><ArrowUpRight size={16} aria-hidden="true"/></button>
   </section>
   <form className="ask-composer" onSubmit={e=>{e.preventDefault();setInputToolsOpen(false);ask();}}>
    <button ref={toolsTrigger} type="button" className="assistant-tools-trigger" aria-label="输入工具" aria-expanded={inputToolsOpen} aria-controls="assistant-input-tools" title={references.length?`输入工具 · 已引用 ${references.length} 条资料`:'添加资料与工具'} onClick={()=>setInputToolsOpen(open=>!open)}><Plus size={24} aria-hidden="true"/>{references.length>0&&<span className="assistant-tools-count" aria-hidden="true">{references.length}</span>}</button>
    <textarea ref={composerInput} id="assistant-question" aria-label="向助手提问" rows={1} placeholder="有问题，随便问…" title="Enter 发送，Shift + Enter 换行" value={query} onChange={e=>setQuery(e.target.value)} maxLength={2000} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();setInputToolsOpen(false);ask();}}}/>
    <button type="submit" className="send-btn" aria-label="发送问题" title="发送问题" disabled={busy||!query.trim()||!!activeThread&&loadedThread!==activeThread}>{busy?<Spinner label=""/>:<ArrowUp size={21} aria-hidden="true"/>}</button>
   </form>
  </section>
 </section>
 {research&&<AssistantResearch key={research.id||'new'} {...research} onClose={()=>setResearch(null)}/>}
 <ConversationSidebar
  hidden={!topicsOpen}
  items={threads} total={directory.total} activeThread={activeThread}
  loading={directory.loading} error={directory.error} hasMore={directory.hasMore}
  onNew={()=>{viewEpoch.current++;setSourceOpening(false);setActiveThread(null);setLatest(null);setProject('');setProjectId('');setReferences([]);setRequiredReference(null);setError('');}}
  onSelect={selectThread} onRemove={removeThread} onReload={directory.reload} onMore={()=>void directory.more()}
 />{briefOpen&&<Modal title="DeepSeek 联网搜索简报" onClose={()=>setBriefOpen(false)} wide><div className="search-brief"><p>先核对并编辑要分享的背景。复制后在 DeepSeek 网页端粘贴，并打开「联网搜索」。</p><ErrorBanner message={briefCopyError}/><textarea aria-label="搜索简报内容" value={brief} onChange={e=>setBrief(e.target.value)} rows={18}/><div className="search-brief-actions"><button type="button" className="btn secondary" onClick={()=>void copyBrief()}><Copy size={16}/>复制简报</button><button type="button" className="btn primary" onClick={()=>void copyBrief(true)}><Globe2 size={16}/>复制并打开 DeepSeek</button></div></div></Modal>}{pickerOpen&&<Modal title="引用记录或要事" onClose={()=>setPickerOpen(false)} wide><div className="reference-picker">{requiredReference&&<div className="subtle-notice"><p>本次需要引用：{requiredReference.title}。请先移除一条旧引用，随后会自动加入。</p>{references.map(ref=><button type="button" className="btn secondary" key={ref.kind+ref.id} onClick={()=>setReferences(old=>old.filter(item=>item.kind!==ref.kind||item.id!==ref.id))}>移除：{ref.title}</button>)}</div>}<p>选择最多 5 条资料，搭子会优先阅读它们；选中的资料会保留在当前话题中。</p><div className="reference-picker-tabs" role="group" aria-label="引用资料类型"><button type="button" className={pickerType==='note'?'selected':''} aria-pressed={pickerType==='note'} onClick={()=>setPickerType('note')}><FileText size={16}/>记录 · {data.notes.length}</button><button type="button" className={pickerType==='event'?'selected':''} aria-pressed={pickerType==='event'} onClick={()=>setPickerType('event')}><CalendarClock size={16}/>要事 · {data.events.length}</button></div><label className="reference-picker-search"><Search size={17}/><input aria-label="搜索可引用资料" value={pickerSearch} onChange={e=>setPickerSearch(e.target.value)} placeholder="搜索标题或内容"/></label><div className="reference-picker-list">{pickerItems.slice(0,pickerLimit).map(item=>{const selected=references.some(ref=>ref.kind===pickerType&&ref.id===item.id);const unavailable=pickerType==='note'&&((item as Note).referenceIssue!==undefined?!!(item as Note).referenceIssue:(((item as Note).status==='needs_text'&&(item as Note).summaryMode!=='ai')||!((item as Note).content||(item as Note).summary)));const excerpt=pickerType==='note'?((item as Note).summary||(item as Note).content||(item as Note).transcript?.segments.map(segment=>segment.text).join(' ')):(item as EventRecord).summary;return <button type="button" key={item.id} className={'reference-picker-item'+(selected?' selected':'')} aria-pressed={selected} disabled={!selected&&(!!unavailable||references.length>=5)} onClick={()=>toggleReference(item)}><span className="reference-picker-check">{selected?'✓':''}</span><span className="reference-picker-copy"><strong>{item.title}</strong><small>{unavailable?(item as Note).referenceIssue||'暂无可引用文字':excerpt||'点击引用这条资料'}</small></span></button>;})}{pickerItems.length===0&&<div className="reference-picker-empty">没有找到匹配的{pickerType==='note'?'记录':'要事'}。</div>}{pickerItems.length>pickerLimit&&<div className="reference-picker-more"><p>已显示 {pickerLimit} / {pickerItems.length} 条匹配资料。</p><button type="button" className="btn secondary" onClick={()=>setPickerLimit(limit=>limit+100)}>查看更多资料</button></div>}</div><div className="reference-picker-footer"><span>已选 {references.length}/5</span><button type="button" className="btn primary" onClick={()=>setPickerOpen(false)}>完成引用</button></div></div></Modal>}</div>;
}
