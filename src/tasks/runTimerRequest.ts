import {recoverableRequest} from '../recoverableRequest';

const request=recoverableRequest({
 key:'shiguang-pending-run-timer',
 accepts:request=>(!request.method||request.method==='POST')&&/^\/work-runs\/[a-zA-Z0-9-]+\/action$/.test(request.path)
  &&typeof request.body.action==='string'&&['start','stop','finish','adjust','evidence','confirm','snooze','skip','retry-reminder'].includes(request.body.action),
 missing:'没有待确认的任务操作。',
 conflict:'上一项任务操作尚未收到确认，请先重试未确认的任务操作。',
 storageError:'无法保存操作编号，尚未发送，请检查浏览器存储设置。',
 changedEvent:'run-timer-change',
 clearOnError:(error,request)=>request.body.action==='evidence'&&error.status===502,
});
export const pendingRunTimerRequest=request.pending;
export const retryRunTimerRequest=request.retry;
export function runTimerRequest(path:string,body:Record<string,unknown>){
 return request.send(path,body);
}
