import {useState} from 'react';
import type {components} from '../../contracts/generated/types';
import {ErrorBanner,Modal} from '../components';
import {PetSourcePrompt} from '../PetReminderContext';
import ManualTimeAdjustment from './ManualTimeAdjustment';
import RunEvidenceSources,{type EvidenceRef} from './RunEvidenceSources';
import RunTimerRecovery from './RunTimerRecovery';
import type {Run} from './TaskList';

type TaskData=components['schemas']['WorkTaskList'];
type Props={
 run:Run;
 setRun:(run:Run|null)=>void;
 taskTitle?:string;
 busy:boolean;
 error:string;
 onError:(message:string)=>void;
 load:()=>Promise<TaskData|undefined>;
 act:(url:string,body:Record<string,unknown>)=>Promise<TaskData|undefined>;
 confirmRun:(run:Run)=>Promise<void>;
};
export default function TaskRunReview({run,setRun,taskTitle,busy,error,onError,load,act,confirmRun}:Props){
 const [evidence,setEvidence]=useState(run.evidence);
 const [evidenceRefs,setEvidenceRefs]=useState<EvidenceRef[]>(run.evidenceRefs||[]);
 const [until,setUntil]=useState('');
 return <Modal title="本次任务验收" closeDisabled={busy} onClose={()=>{if(!busy)setRun(null);}}><div className="phase-panel"><ErrorBanner message={error}/><RunTimerRecovery onRecovered={async()=>{onError('');await load();}} onError={onError}/><PetSourcePrompt kind="workRun" id={run.id}/><p>任务：{taskTitle} · {run.day}</p><p>小九：{run.finishedAt?'本次执行已结束，请提交说明或资料，我会按约定条件帮你检查。':'提交本次证据后，我会按约定条件帮你检查；最终完成仍由你确认。'}</p>{run.reminderJob?.state==='failed'&&<div><p role="status">{run.reminderJob.error}</p><button className="btn secondary" disabled={busy} onClick={async()=>{if(await act('/work-runs/'+run.id+'/action',{action:'retry-reminder',jobId:run.reminderJob!.id}))setRun(null);}}>重试提醒</button></div>}<label>说明与总结<textarea disabled={busy} rows={8} value={evidence} onChange={e=>setEvidence(e.target.value)}/></label>{run.artifactId&&!run.evidenceRefs?.length&&<p>旧成果引用没有保存版本，请在下方重新选择后检查。</p>}<RunEvidenceSources runId={run.id} refs={evidenceRefs} onChange={setEvidenceRefs} disabled={busy}/><button className="btn primary" disabled={busy||(!evidence.trim()&&!evidenceRefs.length)} onClick={async()=>{const next=await act('/work-runs/'+run.id+'/action',{action:'evidence',evidence,artifactId:'',evidenceRefs});const latest=next?.runs.find(item=>item.id===run.id);if(latest)setRun(latest);}}>检查证据</button>{run.assessment&&<div className="task-assessment-result"><h3>本次验收结果</h3><p>{run.assessment.reason}</p>{run.assessment.status==='satisfied'&&run.assessment.version===2?<button className="btn primary" disabled={busy} onClick={()=>void confirmRun(run)}>确认完成，进入复盘</button>:<p>请按缺少的条件补充证据，再次检查。</p>}</div>}<details><summary>调整本次提醒、补记或跳过</summary><label>稍后检查时间<input type="datetime-local" value={until} onChange={e=>setUntil(e.target.value)}/></label><button className="btn secondary" disabled={busy||!until} onClick={async()=>{if(await act('/work-runs/'+run.id+'/action',{action:'snooze',until:new Date(until).toISOString()}))setRun(null);}}>安排稍后检查</button><ManualTimeAdjustment busy={busy} onSubmit={async body=>{if(await act('/work-runs/'+run.id+'/action',{action:'adjust',...body}))setRun(null);}}/><form onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);if(await act('/work-runs/'+run.id+'/action',{action:'skip',reason:f.get('reason')}))setRun(null);}}><h3>跳过本次</h3><input name="reason" required placeholder="跳过原因"/><button className="btn text" disabled={busy}>确认跳过</button></form></details></div></Modal>;
}
