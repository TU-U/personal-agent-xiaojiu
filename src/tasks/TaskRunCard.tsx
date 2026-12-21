import {CheckCircle2,Clock3,Pause,Play} from 'lucide-react';
import RunTimingHistory from './RunTimingHistory';
import RunEvidenceHistory from './RunEvidenceHistory';
import SupervisionRecap from './SupervisionRecap';
import {PetSourcePrompt} from '../PetReminderContext';
import TaskProgress from './TaskProgress';
import {isRunEnded,runMinutes,type Run,type Task} from './TaskList';
const formatTime=(value?:string|null)=>value?new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'未设置';

export default function TaskRunCard({run:r,task:t,busy,recapOpen,act,onOpen,onFinish,onConfirm}:{run:Run;task:Task;busy:boolean;recapOpen:boolean;act:(url:string,body:Record<string,unknown>)=>Promise<unknown>;onOpen:(run:Run)=>void;onFinish:(run:Run)=>Promise<void>;onConfirm:(run:Run)=>Promise<void>}){
 const terminal=isRunEnded(r),cancelled=t.status==='cancelled';
 const active=!cancelled&&(t.supervisionStatus?t.supervisionStatus==='active':['running','waiting','review','supervising'].includes(t.status));
 const started=!!(r.seconds||r.timerAt||r.timerSessions?.length),accepted=r.assessment?.status==='satisfied'&&r.assessment.version===2;
 const minimum=r.conditionsSnapshot?r.conditionsSnapshot.minimumSeconds/60:t.minutes;
 return <article className="task-run-card" id={'run-'+r.id} tabIndex={-1}>
  <div className="task-run-date"><Clock3 size={15} aria-hidden="true"/>{r.day} 的执行记录</div>
  {!cancelled&&<TaskProgress run={r}/>}
  <div className="task-run-metrics"><div><span>已投入{r.timerAt?' · 计时中':''}</span><strong>{runMinutes(r)}<small> 分钟</small></strong>{minimum>0&&<span>目标 {minimum} 分钟</span>}</div><div><span>开始提醒</span><strong>{formatTime(r.scheduledStartAt)}</strong></div><div><span>{r.snoozedUntil?'稍后检查':'验收提醒'}</span><strong>{formatTime(r.snoozedUntil||r.scheduledDueAt)}</strong></div></div>
  <section className="task-run-requirements"><h3>这次怎样算完成</h3>{r.conditionsSnapshot?.conditions.length?<ul>{r.conditionsSnapshot.conditions.map(condition=><li key={condition.id}><CheckCircle2 size={16} aria-hidden="true"/>{condition.description}</li>)}</ul>:<p>{t.requirement||'按计划提交本次完成说明。'}</p>}</section>
  {cancelled?<p className="task-run-note">任务已取消，执行记录保留在这里。</p>:<PetSourcePrompt kind="workRun" id={r.id}/>}
  {!terminal&&!cancelled&&<div className="task-run-actions">
   {accepted?<button className="btn primary" disabled={busy} onClick={()=>void onConfirm(r)}>确认完成，进入复盘</button>:r.timerAt?<button className="btn primary" disabled={busy||!active} onClick={()=>void onFinish(r)}>结束本次任务，进入验收</button>:r.finishedAt||r.status==='review'||r.reminded?<button className="btn primary" disabled={busy} onClick={()=>onOpen(r)}>提交证据 / 查看验收</button>:<button className="btn primary" disabled={busy||!active} onClick={()=>void act('/work-runs/'+r.id+'/action',{action:'start'})}><Play size={16} aria-hidden="true"/>{started?'继续任务':'开始任务'}</button>}
   {r.timerAt&&<button className="btn secondary" disabled={busy||!active} onClick={()=>void act('/work-runs/'+r.id+'/action',{action:'stop'})}><Pause size={16} aria-hidden="true"/>暂停计时</button>}
   {!r.timerAt&&started&&!r.finishedAt&&r.status!=='review'&&<button className="btn secondary" disabled={busy||!active} onClick={()=>void onFinish(r)}>结束本次任务，进入验收</button>}
   <button className="btn text" disabled={busy} onClick={()=>onOpen(r)}>调整提醒 / 补记</button>
   {r.finishedAt&&<button className="btn text" disabled={busy||!active} onClick={()=>void act('/work-runs/'+r.id+'/action',{action:'start'})}>继续做这次任务</button>}
  </div>}
  {r.reminderJob&&(r.reminderJob.state==='failed'||r.reminderJob.overdue)&&!cancelled&&<div className="task-reminder-warning" role="status"><p>小九：{r.reminderJob.state==='failed'?'这次提醒发送失败，可以重试。':'提醒已到时间，尚未确认送达。'}</p>{r.reminderJob.state==='failed'&&<button className="btn secondary" disabled={busy} onClick={()=>void act('/work-runs/'+r.id+'/action',{action:'retry-reminder',jobId:r.reminderJob!.id})}>重试提醒</button>}</div>}
  {r.assessment&&!terminal&&<section className="task-assessment-result"><h3>验收反馈</h3><p>{r.assessment.reason}</p>{r.assessment.version!==2&&<p>旧验收缺少逐条件依据，请重新检查后再确认。</p>}<details><summary>查看逐项依据</summary>{r.assessment.results?.map(item=><div key={item.conditionId}><h4>{r.conditionsSnapshot?.conditions.find(c=>c.id===item.conditionId)?.description||item.conditionId} · {{satisfied:'满足',missing:'缺少',unclear:'无法判断'}[item.status]||item.status}</h4><p>{item.reason}</p>{item.evidence.map((ref,i)=><p key={i}>证据 {ref.sourceTitle||'引用材料'} · 第 {ref.start+1}–{ref.end} 字：{ref.quote}</p>)}</div>)}</details></section>}
  {terminal&&<SupervisionRecap key={r.id} run={r} autoOpen={recapOpen}/>}
  <details className="task-run-history"><summary>计时、证据与调整记录</summary>
   {r.snapshotNotice&&<p className="muted small-copy">{r.snapshotNotice}</p>}
   <RunTimingHistory run={r}/><RunEvidenceHistory key={r.id} runId={r.id}/>
   {!!r.scheduleHistory?.length&&<details><summary>约定调整历史</summary>{r.scheduleHistory.map((change,i)=><p key={i}>{new Date(change.at).toLocaleString('zh-CN')} · {change.action==='snooze'?`从 ${formatTime(change.from)} 改到 ${formatTime(change.to)}`:`跳过：${change.reason}`}</p>)}</details>}
   {r.notice&&<p>{r.notice}</p>}
   {r.reminderJob&&<details><summary>提醒处理记录</summary><p>{{pending:'等待处理',running:'正在处理',failed:'处理失败',completed:'已处理',cancelled:'已撤销'}[r.reminderJob.state]||r.reminderJob.state} · 已尝试 {r.reminderJob.attempts} 次</p>{r.reminderJob.error&&<p>{r.reminderJob.error}</p>}</details>}
  </details>
 </article>;
}
