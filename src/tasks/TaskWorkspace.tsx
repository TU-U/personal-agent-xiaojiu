import {useEffect,useState,type KeyboardEvent} from 'react';
import {CalendarClock,ClipboardList} from 'lucide-react';
import type {Bootstrap,Note} from '../types';
import ExecutionTasks from './ExecutionTasks';
import ImportantEvents from './ImportantEvents';
import SlidingTabs from '../SlidingTabs';
import {taskHash,taskViewFromHash,type TaskView} from './navigation';
import './TaskWorkspace.css';

export interface ExecutionStats {total:number;active:number}
export default function TaskWorkspace({data,onRefresh,onOpenNote,onToast}:{data:Bootstrap;onRefresh:()=>Promise<void>;onOpenNote:(note:Note)=>void;onToast:(message:string)=>void}) {
  const [view,setView]=useState<TaskView>(()=>taskViewFromHash());
  const [stats,setStats]=useState<ExecutionStats|null>(null);
  const activeEvents=data.events.filter(event=>event.lifecycleStatus!=='ended'&&event.status!=='ended').length;
  useEffect(()=>{
    const change=()=>setView(taskViewFromHash());
    window.addEventListener('hashchange',change);
    return ()=>window.removeEventListener('hashchange',change);
  },[]);
  function choose(next:TaskView) {setView(next);location.hash=taskHash(next);}
  function tabKeys(event:KeyboardEvent<HTMLDivElement>) {
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    event.preventDefault();
    const next=event.key==='Home'?'events':event.key==='End'?'execution':view==='execution'?'events':'execution';
    choose(next);document.getElementById('task-tab-'+next)?.focus();
  }
  return <section className="tasks-workspace" aria-label="任务模块">
    <header className="tasks-workspace-heading"><div><h1>任务</h1><p>安排执行计划，跟进重要的事；提醒和检查统一在这里处理。</p></div>
      <div className="tasks-workspace-summary"><span><ClipboardList size={16} aria-hidden="true"/>进行中任务 <strong>{stats?.active??'—'}</strong></span><span><CalendarClock size={16} aria-hidden="true"/>进行中要事 <strong>{activeEvents}</strong></span></div>
    </header>
    <SlidingTabs value={view} className="tasks-workspace-tabs" role="tablist" aria-label="任务分类" onKeyDown={tabKeys}>
      <button type="button" role="tab" id="task-tab-events" aria-controls="task-pane-events" aria-selected={view==='events'} tabIndex={view==='events'?0:-1} onClick={()=>choose('events')}><CalendarClock size={18} aria-hidden="true"/>要事跟进<span>{data.events.length}</span></button>
      <button type="button" role="tab" id="task-tab-execution" aria-controls="task-pane-execution" aria-selected={view==='execution'} tabIndex={view==='execution'?0:-1} onClick={()=>choose('execution')}><ClipboardList size={18} aria-hidden="true"/>执行任务{stats&&<span>{stats.total}</span>}</button>
    </SlidingTabs>
    <div id="task-pane-execution" className="task-workspace-pane" role="tabpanel" aria-labelledby="task-tab-execution" hidden={view!=='execution'}>
      <ExecutionTasks onStats={setStats}/>
    </div>
    <div id="task-pane-events" className="task-workspace-pane" role="tabpanel" aria-labelledby="task-tab-events" hidden={view!=='events'}>
      <ImportantEvents data={data} onRefresh={onRefresh} onOpenNote={onOpenNote} onToast={onToast}/>
    </div>
  </section>;
}
