import {useEffect,useRef,useState} from 'react';
import {ArrowUpRight,BookOpen,History,Plus,RefreshCw} from 'lucide-react';
import {contractGet} from './api';
import type {components} from '../contracts/generated/types';
import {ErrorBanner,Modal,Spinner} from './components';
import {ResearchCreate,ResearchDetail} from './ResearchTasks';
import type {ResearchDraft} from './ResearchTasks';
import './AssistantResearch.css';

type ResearchTask=components['schemas']['ResearchTask'];
const statuses:Record<string,string>={planning:'正在生成计划',draft:'计划待确认',running:'正在调研',review:'报告待核对',failed:'执行失败',waiting:'等待补充资料',cancelled:'已停止'};
const kinds={learning:'快速学习',comparison:'方案比较',feasibility:'可行性分析',custom:'自定义调研'};

export default function AssistantResearch({draft,id,onClose}:{draft?:ResearchDraft;id?:string;onClose:()=>void}){
 const [view,setView]=useState<'create'|'history'>(id?'history':'create');
 const [selected,setSelected]=useState(id||'');
 const body=useRef<HTMLDivElement>(null);
 useEffect(()=>{body.current?.scrollTo({top:0});body.current?.focus({preventScroll:true});},[selected,view]);
 const [items,setItems]=useState<ResearchTask[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[attempt,setAttempt]=useState(0),[creating,setCreating]=useState(false);
 useEffect(()=>{
  const controller=new AbortController();let inFlight=false;
  async function load(){
   if(inFlight)return;inFlight=true;
   try{
    const data=await contractGet('getWorkTasks','/work-tasks',{signal:controller.signal});
    if(controller.signal.aborted)return;
    setItems(data.tasks.filter((task):task is ResearchTask=>task.executionMode==='research'));
    setError('');
   }catch(cause){if(!controller.signal.aborted)setError((cause as Error).message);}
   finally{inFlight=false;if(!controller.signal.aborted)setLoading(false);}
  }
  void load();const timer=window.setInterval(()=>{if(!document.hidden)void load();},5000);
  return()=>{controller.abort();clearInterval(timer);};
 },[attempt]);
 const refresh=()=>setAttempt(value=>value+1);

 return <Modal title={selected?'调研计划与进度':'快速学习与调研'} onClose={()=>{if(creating)return;if(selected){setSelected('');refresh();}else onClose();}} closeDisabled={creating} wide>
  <div ref={body} tabIndex={-1} className="assistant-research-body">
    {/* Keep the draft mounted while inspecting a report or switching to history. */}
    <div className="phase-panel assistant-research" hidden={!!selected}>
     <p className="assistant-research-intro">和搭子一起梳理问题、查阅材料，把答案整理成可以回看的报告。</p>
     <div className="assistant-research-switch" role="group" aria-label="调研视图">
      <button type="button" aria-pressed={view==='create'} onClick={()=>setView('create')} disabled={creating}><Plus size={17} aria-hidden="true"/>发起调研</button>
      <button type="button" aria-pressed={view==='history'} onClick={()=>setView('history')} disabled={creating}><History size={17} aria-hidden="true"/>我的调研{!loading&&!error&&<span>{items.length}</span>}</button>
     </div>
     <div hidden={view!=='create'}>
      <ResearchCreate draft={draft} onBusyChange={setCreating} onCreated={taskId=>{setSelected(taskId);refresh();}}/>
     </div>
     <section hidden={view!=='history'} aria-label="我的调研" className="assistant-research-history">
      <header><p>计划、进度和报告都保留在这里。</p><button type="button" className="btn text" aria-label="刷新调研记录" onClick={refresh}><RefreshCw size={16} aria-hidden="true"/>刷新</button></header>
      <ErrorBanner message={error}/>
      {loading&&<Spinner label="正在读取调研记录…"/>}
      {!loading&&!error&&!items.length&&<div className="assistant-research-empty"><BookOpen size={28} aria-hidden="true"/><strong>从一个好奇的问题开始</strong><p>你发起的调研会保存在这里，随时回来继续。</p><button type="button" className="btn secondary" onClick={()=>setView('create')}>发起第一份调研</button></div>}
      <div className="assistant-research-list">{items.map(task=><button type="button" className="assistant-research-item" key={task.id} aria-label={task.title} onClick={()=>setSelected(task.id)}>
       <span className="assistant-research-icon"><BookOpen size={19} aria-hidden="true"/></span>
       <span className="assistant-research-copy"><strong>{task.title}</strong><small><span>{statuses[task.status]||task.status}</span><span>{kinds[task.researchBrief.type]}</span></small></span>
       <ArrowUpRight size={18} aria-hidden="true"/>
      </button>)}</div>
     </section>
    </div>
    {selected&&<ResearchDetail key={selected} id={selected} onChanged={refresh}/>}
  </div>
 </Modal>;
}
