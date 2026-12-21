import TaskDetail from './TaskDetail';
import TaskRunReview from './TaskRunReview';
import {contractGet} from '../api';
import type {components} from '../../contracts/generated/types';
import type {ConversationReference} from '../types';
import {ResearchSources} from '../ResearchTasks';
import {openPetSource} from '../PetReminderTable';
import {runTimerRequest} from './runTimerRequest';
import RunTimerRecovery from './RunTimerRecovery';
import {usePetTarget} from '../usePetTarget';
import TaskList,{currentTaskRun,taskRuns,taskState,type Task,type TaskDetailTab} from './TaskList';
import './TaskFlow.css';
import {useEffect,useState} from 'react';
import {post} from '../api';
import {ErrorBanner,Modal,Spinner} from '../components';
type Run = components['schemas']['WorkRun'];
type TaskData = components['schemas']['WorkTaskList'];
export default function ExecutionTasks({onStats}:{onStats?:(stats:{total:number;active:number})=>void}={}){
 const [data,setData]=useState<TaskData>({tasks:[],runs:[]}),[goal,setGoal]=useState(''),[minutes,setMinutes]=useState(0),[repeat,setRepeat]=useState(false),[time,setTime]=useState('20:00'),[startTime,setStartTime]=useState('09:00'),[requirement,setRequirement]=useState(''),[web,setWeb]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false),[selected,setSelected]=useState(''),[run,setRun]=useState<Run|null>(null),[recapRun,setRecapRun]=useState('');
 const [createOpen,setCreateOpen]=useState(false),[detailTab,setDetailTab]=useState<TaskDetailTab>('current');
 const [loaded,setLoaded]=useState(false),[sourceThread,setSourceThread]=useState(''),[draftReferences,setDraftReferences]=useState<ConversationReference[]>([]);
 async function load(){try{const next=await contractGet('getWorkTasks','/work-tasks');setData(next);setLoaded(true);return next;}catch(e){setError((e as Error).message);}}
 useEffect(()=>{const pending=sessionStorage.getItem('taskDraft');if(pending){try{const draft=JSON.parse(pending);setGoal(draft.goal||'');setCreateOpen(true);setSourceThread(draft.threadId||'');setDraftReferences(draft.references||[]);}catch{} }void load();const timer=setInterval(()=>void load(),3000);return()=>clearInterval(timer);},[]);
 usePetTarget('workTasks',item=>{
  if(!loaded)return false;
  const target=data.tasks.find(t=>t.id===item.actionTarget.id),value=data.runs.find(r=>r.id===item.actionTarget.runId);
  if(!target||(item.actionTarget.runId&&(!value||value.taskId!==target.id))){setError('任务或执行记录已不存在，请刷新提示。');return true;}
  if(target.executionMode==='research'){openPetSource({sourceKind:'workTask',sourceId:target.id,actionTarget:{page:'assistant',id:target.id}});return true;}
  if(value&&!['completed','skipped'].includes(value.status)&&target.status!=='cancelled')openRun(value);
  else {openTask(target,item.actionTarget.history||value?'history':undefined);if(value)setRecapRun(value.id);}
  return true;
 });
 function openTask(value:Task,tab?:TaskDetailTab){setRun(null);setSelected(value.id);setDetailTab(tab||(taskRuns(data.runs,value.id).length?'current':'plan'));}
 async function taskAction(value:Task,current:Run|undefined){
  const state=taskState(value,current,today);
  if(state.kind==='start'&&current)await act('/work-runs/'+current.id+'/action',{action:'start'});
  else if(state.kind==='finish'&&current)await finishRun(current);
  else if(state.kind==='review'&&current)openRun(current);
  else {openTask(value,state.kind==='plan'?'plan':undefined);if(current&&['completed','skipped'].includes(current.status))setRecapRun(current.id);}
 }
 function openRun(value:Run){setSelected('');setRun(value);}
 async function finishRun(value:Run){const next=await act('/work-runs/'+value.id+'/action',{action:'finish'});const latest=next?.runs.find(item=>item.id===value.id);if(latest)openRun(latest);}
 async function confirmRun(value:Run){const next=await act('/work-runs/'+value.id+'/action',{action:'confirm'});if(next){setRun(null);setRecapRun(value.id);setSelected(value.taskId);setDetailTab(currentTaskRun(taskRuns(next.runs,value.taskId),today)?.id===value.id?'current':'history');}}

 async function act(url:string,body:Record<string,unknown>){setBusy(true);setError('');try{if(['snooze','skip'].includes(String(body.action)))body={...body,scheduleVersion:run?.scheduleVersion||1};if(['evidence','confirm'].includes(String(body.action))){const id=url.split('/')[2];const target=body.action==='evidence'&&run?.id===id?run:data.runs.find(r=>r.id===id);body={...body,evidenceRevision:target?.evidenceRevision||1,...(body.action==='confirm'?{assessmentId:target?.assessment?.id||''}:{})};}if(url.startsWith('/work-runs/')&&['start','stop','finish','adjust','evidence','confirm','snooze','skip','retry-reminder'].includes(String(body.action)))await runTimerRequest(url,body);else await post(url,body);return await load();}catch(e){setError((e as Error).message);return undefined;}finally{setBusy(false);}}
 const task=data.tasks.find(t=>t.id===selected);const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 // Older reminders still target the task page; open their research in the assistant.
 useEffect(()=>{if(task?.executionMode==='research'){setSelected('');openPetSource({sourceKind:'workTask',sourceId:task.id,actionTarget:{page:'assistant',id:task.id}});}},[task?.id,task?.executionMode]);
 const tasks=data.tasks.filter(t=>t.executionMode!=='research');
 useEffect(()=>{if(loaded)onStats?.({total:tasks.length,active:tasks.filter(task=>!['cancelled','completed'].includes(task.status)&&!(task.repeat==='once'&&data.runs.some(run=>run.taskId===task.id&&['completed','skipped'].includes(run.status)))).length});},[data,loaded,onStats]);

 return <section className="phase-panel work-tasks-page">
  <ErrorBanner message={error}/><RunTimerRecovery onRecovered={async()=>{setError('');await load();}} onError={setError}/>
  <TaskList tasks={tasks} runs={data.runs} today={today} loaded={loaded} error={!!error} busy={busy} onCreate={()=>setCreateOpen(true)} onOpen={openTask} onAction={(task,run)=>void taskAction(task,run)}/>
  {createOpen&&<Modal title="新建任务" onClose={()=>{if(!busy)setCreateOpen(false);}} closeDisabled={busy} wide><div className="phase-panel task-create-panel"><ErrorBanner message={error}/><p className="task-create-intro">先定一个目标，小九帮你整理计划。确认后再开始。</p><form className="task-create-form" onSubmit={async e=>{e.preventDefault();const next=await act('/work-tasks',{executionMode:'supervision',goal,minutes,repeat:repeat?'daily':'once',time,startTime,requirement,web,threadId:sourceThread,references:draftReferences.map(({id,kind,revision}:ConversationReference)=>({id,kind,revision}))});if(next){const created=next.tasks.find(item=>!data.tasks.some(previous=>previous.id===item.id));setCreateOpen(false);if(created&&created.executionMode!=='research')openTask(created,'plan');setGoal('');setSourceThread('');setDraftReferences([]);sessionStorage.removeItem('taskDraft');}}}><label>想完成什么<textarea required value={goal} onChange={e=>setGoal(e.target.value)} maxLength={4000} placeholder="例如：读完一章书，整理三个要点" rows={3}/></label><details className="task-create-sources"><summary>参考资料与搜索（可选）</summary><fieldset disabled={busy} style={{border:0,padding:0,minWidth:0}}>{sourceThread&&<p>已关联搭子话题，生成计划会读取该话题背景。<button type="button" className="btn text" onClick={()=>setSourceThread('')}>移除话题背景</button></p>}<ResearchSources refs={draftReferences} setRefs={setDraftReferences} maxRefs={5}/></fieldset><label className="check-row"><input type="checkbox" checked={web} onChange={e=>setWeb(e.target.checked)}/><span>允许应用内联网搜索</span></label></details><label>完成要求<textarea value={requirement} onChange={e=>setRequirement(e.target.value)} placeholder="例如：提交学习总结，说明三个要点与一个实践例子" rows={3}/></label><div className="phase-actions task-schedule"><label className="check-row"><input type="checkbox" checked={repeat} onChange={e=>setRepeat(e.target.checked)}/><span>每天重复</span></label><label>开始提醒<input type="time" required value={startTime} onChange={e=>setStartTime(e.target.value)}/></label><label>结束 / 验收提醒<input type="time" required value={time} onChange={e=>setTime(e.target.value)}/></label><label>至少投入分钟<input type="number" min={0} max={1440} value={minutes} onChange={e=>setMinutes(Number(e.target.value))}/></label></div><div className="task-form-actions"><button type="button" className="btn text" disabled={busy} onClick={()=>setCreateOpen(false)}>收起，稍后继续</button><button className="btn primary" disabled={busy||!goal.trim()}>{busy?<Spinner label="正在处理…"/>:'生成待确认计划'}</button></div></form></div></Modal>}
 {task&&task.executionMode!=='research'&&<TaskDetail key={task.id} task={task} runs={data.runs} today={today}
  detailTab={detailTab} setDetailTab={setDetailTab} recapRun={recapRun} busy={busy} error={error}
  act={act} load={load} onClose={()=>setSelected('')} onError={setError} openRun={openRun} finishRun={finishRun} confirmRun={confirmRun}/>}
 {run&&<TaskRunReview key={run.id} run={run} setRun={setRun} taskTitle={data.tasks.find(item=>item.id===run.taskId)?.title}
  busy={busy} error={error} onError={setError} load={load} act={act} confirmRun={confirmRun}/>}
 </section>;
}
