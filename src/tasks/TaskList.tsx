import {useState} from 'react';
import {ArrowRight,ClipboardCheck,Play,Plus,Repeat2,Search,X} from 'lucide-react';
import type {components} from '../../contracts/generated/types';
import './TrackingTable.css';
import './TaskTable.css';

export type Task=components['schemas']['WorkTask'];
export type Run=components['schemas']['WorkRun'];
export type TaskDetailTab='current'|'plan'|'history';
type Filter='all'|'ready'|'active'|'review'|'ended';
export const isRunEnded=(run:Run)=>['completed','skipped'].includes(run.status);
export function taskRuns(runs:Run[],taskId:string){return runs.filter(run=>run.taskId===taskId).sort((a,b)=>b.day.localeCompare(a.day));}
export function currentTaskRun(runs:Run[],today:string){
 return runs.find(run=>run.timerAt&&!isRunEnded(run))||runs.find(run=>run.day===today&&!isRunEnded(run))||runs.find(run=>!isRunEnded(run))||runs[0];
}
export function taskState(task:Task,run:Run|undefined,today:string):{label:string;filter:Filter;tone:string;action:string;kind:'plan'|'start'|'finish'|'review'|'detail';rank:number}{
 if(task.status==='cancelled')return {label:'已取消',filter:'ended',tone:'muted',action:'查看记录',kind:'detail',rank:6};
 if(task.status==='draft')return {label:'待确认计划',filter:'ready',tone:'neutral',action:'确认计划',kind:'plan',rank:3};
 if(task.status==='paused'||task.supervisionStatus==='paused')return {label:'已暂停',filter:'active',tone:'muted',action:'查看与恢复',kind:'plan',rank:4};
 if(run&&isRunEnded(run)){
  if(task.repeat==='daily')return {label:run.day===today?'今日已结束':'等待下次执行',filter:'ready',tone:'neutral',action:'查看记录',kind:'detail',rank:5};
  return {label:run.status==='completed'?'已完成':'已跳过',filter:'ended',tone:'done',action:'查看复盘',kind:'detail',rank:6};
 }
 if(run&&(run.finishedAt||run.status==='review'||run.reminded)&&!run.timerAt)return {label:'待验收',filter:'review',tone:'review',action:'去验收',kind:'review',rank:0};
 if(run?.timerAt)return {label:'执行中',filter:'active',tone:'active',action:'结束任务',kind:'finish',rank:1};
 if(run)return {label:run.seconds||run.timerSessions?.length?'执行已暂停':'待开始',filter:run.seconds||run.timerSessions?.length?'active':'ready',tone:'neutral',action:run.seconds||run.timerSessions?.length?'继续任务':'开始任务',kind:'start',rank:2};
 if(task.status==='waiting')return {label:'等待补充资料',filter:'active',tone:'review',action:'补充资料',kind:'plan',rank:2};
 if(task.status==='failed')return {label:'需要处理',filter:'active',tone:'review',action:'查看原因',kind:'plan',rank:2};
 if(task.status==='completed')return {label:'已完成',filter:'ended',tone:'done',action:'查看记录',kind:'detail',rank:6};
 return {label:task.status==='running'?'执行中':'待开始',filter:task.status==='running'?'active':'ready',tone:'neutral',action:'查看任务',kind:'plan',rank:3};
}
export function runMinutes(run:Run){return Math.floor((run.seconds+(run.timerAt?Math.max(0,(Date.now()-Date.parse(run.timerAt))/1000):0))/60);}
const filters:{id:Filter;label:string}[]=[{id:'all',label:'全部'},{id:'ready',label:'待开始'},{id:'active',label:'进行中'},{id:'review',label:'待验收'},{id:'ended',label:'已结束'}];

export default function TaskList({tasks,runs,today,loaded,error,busy,onCreate,onOpen,onAction}:{tasks:Task[];runs:Run[];today:string;loaded:boolean;error:boolean;busy:boolean;onCreate:()=>void;onOpen:(task:Task,tab?:TaskDetailTab)=>void;onAction:(task:Task,run:Run|undefined)=>void}){
 const [filter,setFilter]=useState<Filter>('all'),[query,setQuery]=useState('');
 const entries=tasks.map(task=>{const history=taskRuns(runs,task.id),run=currentTaskRun(history,today);return {task,run,history,state:taskState(task,run,today)};}).sort((a,b)=>a.state.rank-b.state.rank);
 const text=query.trim().toLocaleLowerCase();
 const visible=entries.filter(({task,state})=>(filter==='all'||state.filter===filter)&&(!text||[task.title,task.goal,task.requirement].some(value=>value?.toLocaleLowerCase().includes(text))));
 const reviewCount=entries.filter(entry=>entry.state.filter==='review').length;
 return <section className="task-list-section task-dashboard" aria-label="我的任务">
  <header className="task-dashboard-heading"><div><h2>我的任务</h2><p>{reviewCount?`${reviewCount} 条任务等待验收，完成后就可以复盘。`:'选一件事开始，做完后验收、复盘。'}</p></div><button className="btn primary" onClick={onCreate}><Plus size={18} aria-hidden="true"/>新建任务</button></header>
  <div className="task-list-toolbar"><div className="task-status-filters" role="group" aria-label="按任务状态筛选">{filters.map(item=><button key={item.id} type="button" aria-pressed={filter===item.id} onClick={()=>setFilter(item.id)}>{item.label}<span>{item.id==='all'?entries.length:entries.filter(entry=>entry.state.filter===item.id).length}</span></button>)}</div><div className="task-list-search"><Search size={17} aria-hidden="true"/><input type="search" aria-label="搜索任务" placeholder="搜索任务…" value={query} onChange={event=>setQuery(event.target.value)}/>{query&&<button type="button" aria-label="清除任务搜索" onClick={()=>setQuery('')}><X size={15}/></button>}</div></div>
  {!loaded?<div className="task-list-empty" role="status">{error?'任务暂时未能加载，请稍后重试。':'正在读取任务…'}</div>:!visible.length?<div className="task-list-empty"><ClipboardCheck size={30} aria-hidden="true"/><h3>{!tasks.length?'从一件想完成的事开始':'这里还没有任务'}</h3><p>{!tasks.length?'写下目标，安排时间，让小九陪你跟进。':query?'试试其他关键词，或清除筛选。':'切换状态查看其他任务，或新建一条。'}</p>{!tasks.length?<button className="btn secondary" onClick={onCreate}>新建第一条任务</button>:<button className="btn text" onClick={()=>{setFilter('all');setQuery('');}}>查看全部任务</button>}</div>:<div className="tracking-table-frame"><div className="tracking-table-scroll" role="region" aria-label="执行任务表格" tabIndex={0}><table className="tracking-table task-table" aria-label="执行任务列表">
   <colgroup><col className="task-col-title"/><col className="task-col-repeat"/><col className="task-col-status"/><col className="task-col-schedule"/><col className="task-col-time"/><col className="task-col-actions"/></colgroup>
   <thead><tr><th scope="col">任务</th><th scope="col">类型</th><th scope="col">状态</th><th scope="col">验收提醒</th><th scope="col">本次投入</th><th scope="col">操作</th></tr></thead>
   <tbody>{visible.map(({task,run,history,state})=>{
    const due=run&&!(task.repeat==='daily'&&isRunEnded(run))?(run.snoozedUntil||run.scheduledDueAt):undefined;
    const date=due?new Date(due):null;
    const minimum=run?.conditionsSnapshot?run.conditionsSnapshot.minimumSeconds/60:task.minutes;
    return <tr key={task.id} id={'task-'+task.id} className="task-row" tabIndex={-1} data-state={state.tone}>
     <th scope="row"><button className="task-row-title" onClick={()=>onOpen(task)} title={task.title}>{task.title}</button><div className="task-row-meta">{run&&<span>{run.day===today?'本次执行':run.day+' 的执行'}</span>}{history.length>1&&<span>{history.length} 次执行记录</span>}</div></th>
     <td><span className="task-repeat-label">{task.repeat==='daily'&&<Repeat2 size={13} aria-hidden="true"/>}{task.repeat==='daily'?'每日':'单次'}</span></td>
     <td><span className="task-state-label">{state.label}</span></td>
     <td className="task-table-schedule">{date?<time dateTime={due}><span>{date.toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'})}</span><small>{date.toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit'})}</small></time>:state.filter==='ended'?<span className="task-cell-muted">—</span>:<span>{task.time||'未设置'}{task.repeat==='daily'&&task.time?<small>每日约定</small>:null}</span>}</td>
     <td className="task-table-time"><span>{run?runMinutes(run)+' 分钟':'—'}</span>{run?.timerAt?<small className="task-timer-live">计时中</small>:minimum>0?<small>目标 {minimum} 分钟</small>:null}</td>
     <td><div className="task-row-actions"><button className={`btn ${['start','finish','review'].includes(state.kind)?'primary':'secondary'}`} disabled={busy} onClick={()=>onAction(task,run)}>{state.action}{state.kind==='start'?<Play size={13} aria-hidden="true"/>:<ArrowRight size={14} aria-hidden="true"/>}</button><button className="task-row-details" onClick={()=>onOpen(task)}>任务详情</button></div></td>
    </tr>;
   })}</tbody>
  </table></div></div>}

 </section>;
}
