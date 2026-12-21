import {useEffect,useState} from 'react';
import {contractGet,contractPost,ApiError} from '../api';
import type {components} from '../../contracts/generated/types';
import {randomId} from '../randomId';
import {ErrorBanner} from '../components';
import {NotebookPen} from 'lucide-react';
import TaskSectionHeading from './TaskSectionHeading';
type Run=components['schemas']['WorkRun'];
type Snapshot=components['schemas']['SupervisionRecapSnapshot'];
type Pending={day:string;runId:string;signature:string;opId:string};
export default function SupervisionRecap({run,autoOpen=false}:{run:Run;autoOpen?:boolean}){
 const day=run.logicalDay||run.day,key='shiguang-pending-supervision-recap:'+run.id;
 const [pending,setPending]=useState<Pending|null>(()=>{try{const value=JSON.parse(sessionStorage.getItem(key)||'null');return value?.runId===run.id&&value.day===day?value:null;}catch{return null;}});
 const [open,setOpen]=useState(autoOpen||!!pending),[snapshot,setSnapshot]=useState<Snapshot|null>(null),[attempt,setAttempt]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState(''),[loading,setLoading]=useState(false);
 useEffect(()=>{if(autoOpen)setOpen(true);},[autoOpen]);
 useEffect(()=>{const refresh=()=>setAttempt(value=>value+1);window.addEventListener('business-changed',refresh);return()=>window.removeEventListener('business-changed',refresh);},[]);
 useEffect(()=>{if(!open)return;let current=true;setLoading(true);setError('');void contractGet('getSupervisionRecap','/supervision/recap?day='+encodeURIComponent(day)+'&runId='+encodeURIComponent(run.id)).then(value=>{if(current)setSnapshot(value);}).catch(error=>{if(current)setError(error.message);}).finally(()=>{if(current)setLoading(false);});return()=>{current=false;};},[day,run.id,open,attempt]);
 async function generate(){if(!snapshot&&!pending)return;setBusy(true);setError('');try{const body=pending||{day,runId:run.id,signature:snapshot!.signature,opId:randomId()};sessionStorage.setItem(key,JSON.stringify(body));setPending(body);await contractPost('postSupervisionRecap','/supervision/recap',body);sessionStorage.removeItem(key);setPending(null);setAttempt(value=>value+1);}catch(error){if(error instanceof ApiError&&((error.status>=400&&error.status<500)||error.status===502)){sessionStorage.removeItem(key);setPending(null);}setError((error as Error).message);}finally{setBusy(false);}}
 const item=snapshot?.items.find(item=>item.id===run.id),advice=snapshot?.recap?.items.find(item=>item.runId===run.id);
 return <details className="task-recap" open={open} onToggle={event=>setOpen(event.currentTarget.open)}><TaskSectionHeading icon={NotebookPen} title="本次任务复盘" description="回看这次投入、完成证据和下一步"/><div className="phase-panel"><ErrorBanner message={error}/>{loading&&<p role="status">正在读取本次记录…</p>}{pending&&<p role="status">生成请求尚待确认，重试沿用原操作编号。</p>}{item&&<><p>{day} · {item.status==='completed'?'已验收并确认完成':item.status==='skipped'?'本次已跳过':'尚未确认完成'} · 实际投入 {(item.seconds/60).toFixed(1)} 分钟 / 约定 {item.minimumSeconds===null?'未记录':item.minimumSeconds/60+' 分钟'}</p><p>本次目标：{item.conditions.map(condition=>condition.description).join('；')||'历史条件未记录'}</p>{item.skipReason&&<p>跳过原因：{item.skipReason}</p>}<details><summary>回看本次交付与证据</summary><p className="preserve-text">{item.evidence||'没有文字证据'}</p>{item.references.map((ref,index)=><details key={ref.id||index}><summary>{ref.title}{ref.revision!==undefined?' · 版本 '+ref.revision:''}{ref.invalid?' · 已失效':''}</summary><p className="preserve-text">{ref.invalid?ref.invalidReason:ref.content}</p></details>)}</details>{snapshot?.recap&&snapshot.recap.signature!==snapshot.signature&&<p role="status">本次事实已变化，旧建议仅供回看，可以重新生成。</p>}{advice&&<section><h4>AI 复盘建议</h4><p className="preserve-text">{advice.advice}</p></section>}</>}<div className="task-inline-actions"><button className="btn secondary" disabled={busy} onClick={()=>setAttempt(value=>value+1)}>刷新本次事实</button><button className="btn primary" disabled={busy||(!pending&&(loading||!item))} onClick={()=>void generate()}>{busy?'正在生成复盘…':pending?'重试本次复盘':advice?'重新生成本次复盘':'生成本次 AI 复盘'}</button></div><p className="muted small-copy">只使用这条任务本次执行的目标、投入和证据；复盘建议由你决定是否采用。</p></div></details>;
}
