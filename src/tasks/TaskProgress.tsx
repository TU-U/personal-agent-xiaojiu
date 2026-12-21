import type {components} from '../../contracts/generated/types';
type Run=components['schemas']['WorkRun'];
const stages=['创建任务','开始执行','结束与提醒','验收确认','本次复盘'];
export default function TaskProgress({run}:{run?:Run}){
 const step=!run?0:['completed','skipped'].includes(run.status)?4:run.assessment?3:run.finishedAt||run.reminded||run.status==='review'?2:1;
 return <ol className="task-progress" aria-label="任务进度">{stages.map((label,index)=><li key={label} className={index<step&&run?.status!=='skipped'?'done':index===step?'current':''} aria-current={index===step?'step':undefined}><span aria-hidden="true">{index+1}</span>{run?.status==='skipped'&&index===3?'本次已跳过':label}</li>)}</ol>;
}
