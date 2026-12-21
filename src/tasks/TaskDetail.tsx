import {useState} from 'react';
import type {components} from '../../contracts/generated/types';
import {API_BASE,contractGet} from '../api';
import {ErrorBanner,Markdown,Modal} from '../components';
import {openPetSource} from '../PetReminderTable';
import {PetSourcePrompt} from '../PetReminderContext';
import {focusPetSource} from '../usePetTarget';
import SupervisionConditions from './SupervisionConditions';
import TaskLibrarySources from './TaskLibrarySources';
import TaskRunCard from './TaskRunCard';
import {currentTaskRun,taskRuns,taskState,type Run,type Task,type TaskDetailTab} from './TaskList';

type TaskData=components['schemas']['WorkTaskList'];
type Props={
 task:Task;
 runs:Run[];
 today:string;
 detailTab:TaskDetailTab;
 setDetailTab:(tab:TaskDetailTab)=>void;
 recapRun:string;
 busy:boolean;
 error:string;
 act:(url:string,body:Record<string,unknown>)=>Promise<TaskData|undefined>;
 load:()=>Promise<TaskData|undefined>;
 onClose:()=>void;
 onError:(message:string)=>void;
 openRun:(run:Run)=>void;
 finishRun:(run:Run)=>Promise<void>;
 confirmRun:(run:Run)=>Promise<void>;
};
export default function TaskDetail({
 task,runs,today,detailTab,setDetailTab,recapRun,busy,error,act,load,onClose,onError,openRun,finishRun,confirmRun,
}:Props){
 const [conditionEditing,setConditionEditing]=useState(false);
 const [external,setExternal]=useState('');
 const [output,setOutput]=useState('');
 const selectedRuns=taskRuns(runs,task.id),current= currentTaskRun(selectedRuns,today);
 const renderRun=(value:Run)=><TaskRunCard key={value.id} run={value} task={task} busy={busy} recapOpen={recapRun===value.id} act={act} onOpen={openRun} onFinish={finishRun} onConfirm={confirmRun}/>;
 return <>
 <Modal title="任务详情" onClose={()=>{if(!busy)onClose();}} closeDisabled={busy} wide><div className="phase-panel task-detail-panel">
 <header className="task-detail-heading"><span className="task-detail-state">{taskState(task,current,today).label} · {task.repeat==='daily'?'每日任务':'单次任务'}</span><h2>{task.title}</h2></header>
 <div className="task-detail-tabs" role="group" aria-label="任务详情内容">{([{id:'current',label:'本次执行'},{id:'plan',label:'计划与要求'},{id:'history',label:'执行历史'}] as const).map(item=><button key={item.id} aria-pressed={detailTab===item.id} onClick={()=>setDetailTab(item.id)}>{item.label}{item.id==='history'&&<span>{selectedRuns.length}</span>}</button>)}</div>
 <ErrorBanner message={error}/>
 {detailTab==='current'&&(current?renderRun(current):<div className="task-list-empty"><h3>{task.status==='draft'?'先确认计划，再开始任务':'还没有执行记录'}</h3><button className="btn primary" onClick={()=>setDetailTab('plan')}>查看计划与要求</button></div>)}
 {detailTab==='history'&&<div className="task-detail-history">{selectedRuns.length?selectedRuns.map(value=><details className="task-history-entry" key={value.id} open={recapRun===value.id||undefined}><summary><span>{value.day}</span><span>{{completed:'已完成',skipped:'已跳过',review:'待验收',open:'未完成'}[value.status]||value.status}</span></summary>{renderRun(value)}</details>):<p className="task-list-empty">开始任务后，每次的投入、验收和复盘会保存在这里。</p>}</div>}
 <div className="task-plan-content" hidden={detailTab!=='plan'}><section className="task-plan-overview"><h3>任务目标</h3><p>{task.plan.goal}</p></section>{task.sourceContext&&<details><summary>生成计划时的来源与背景</summary><p>{task.sourceContext.notice}</p>{task.sourceContext.sources.map(source=><details key={source.kind+source.id}><summary>{source.title} · 版本 {source.revision}</summary><pre className="preserve-text">{source.quote}</pre></details>)}{task.sourceContext.summary&&<Markdown>{task.sourceContext.summary}</Markdown>}{task.sourceContext.history.map(turn=><details key={turn.id}><summary>{turn.query}</summary><Markdown>{turn.answer}</Markdown></details>)}</details>}{task.sourceResearch&&<button className="btn text" onClick={()=>openPetSource({sourceKind:'workTask',sourceId:task.sourceResearch!.taskId,actionTarget:{page:'assistant',id:task.sourceResearch!.taskId}})}>查看来源调研报告</button>}{task.sourceTodoId&&<button className="btn text" onClick={()=>openPetSource({sourceKind:'todo',sourceId:task.sourceTodoId!,actionTarget:{page:'library',id:task.sourceTodoId!,day:task.sourceTodoDay}})}>查看来源待办（{task.sourceTodoDay}）</button>}<section className="task-plan-steps"><h3>执行步骤</h3><p>{typeof task.plan.conditions==='string'?task.plan.conditions:JSON.stringify(task.plan.conditions)}</p><ol>{task.plan.steps.map((s,i)=><li key={i}>{s}</li>)}</ol></section><section className="task-plan-requirements"><h3>完成标准</h3><p>{task.plan.deliverable}</p><p>本任务开始提醒：{task.startTime||'09:00'} · 结束 / 验收提醒：{task.time}</p><p>完成条件：{task.requirement}；投入至少 {task.minutes} 分钟。</p><SupervisionConditions key={task.id} task={task} locked={task.status==='cancelled'||(task.repeat!=='daily'&&selectedRuns.length>0)} onSaved={async()=>{await load();}} onEditing={setConditionEditing}/></section><PetSourcePrompt kind="workTask" id={task.id}/>{task.notice&&<details><summary>执行状态详情</summary><p>{task.notice}</p></details>}<div className="phase-actions"><button className="btn primary" disabled={busy||conditionEditing||['running','supervising','cancelled'].includes(task.status)||(task.repeat!=='daily'&&!!current&&['completed','skipped'].includes(current.status))} onClick={async()=>{const next=await act('/work-tasks/'+task.id+'/action',{action:'start',planVersion:task.planVersion||1});if(next){onClose();focusPetSource('task-'+task.id);}}}>{task.status==='draft'?'确认计划，准备开始':task.executionMode==='supervision'?'恢复监督':'继续执行'}</button><button className="btn secondary" disabled={busy||!['running','supervising'].includes(task.status)} onClick={()=>void act('/work-tasks/'+task.id+'/action',{action:'pause'})}>暂停</button><button className="btn text" disabled={busy||task.status==='cancelled'} onClick={()=>void act('/work-tasks/'+task.id+'/action',{action:'cancel'})}>取消任务</button></div>{task.status==='waiting'&&<><p>复制以下简报到 DeepSeek 网页端搜索，再带回带来源的结果。</p><textarea readOnly rows={6} value={`背景：${task.goal}\n目标：${task.plan.deliverable}\n关键问题：${task.plan.steps.join('；')}\n请联网查证，按「结论、依据及URL、适用条件、风险、未核实项、下一步」回答。`}/><a href="https://chat.deepseek.com" target="_blank" rel="noreferrer" className="btn secondary">打开 DeepSeek</a><textarea aria-label="外部搜索结果" rows={6} value={external} onChange={e=>setExternal(e.target.value)}/><button className="btn primary" disabled={busy||!external.trim()} onClick={()=>void act('/work-tasks/'+task.id+'/action',{action:'external',text:external})}>保存外部资料</button></>}<details className="task-plan-materials"><summary>参考资料与执行记录</summary><TaskLibrarySources taskId={task.id} revision={task.revision} onChanged={()=>void load()}/><h3>产物</h3>{task.outputs.map(id=><span key={id}><a className="btn text" href={(API_BASE + "/work-tasks/")+task.id+'/artifacts/'+id}>下载 Markdown</a><button className="btn secondary" key={id} onClick={()=>void contractGet('getArtifactsById','/artifacts/'+id).then(artifact=>setOutput(artifact.body)).catch(e=>onError(e.message))}>查看产物</button></span>)}<h3>执行记录</h3>{task.logs.map((l,i)=><details key={i}><summary>{new Date(l.at).toLocaleString()} · {l.type}</summary><pre className="preserve-text">{l.content}</pre></details>)}</details></div></div></Modal>
 {output&&<Modal title="任务产物" onClose={()=>setOutput('')} wide><div className="phase-panel"><Markdown>{output}</Markdown></div></Modal>}
 </>;
}
