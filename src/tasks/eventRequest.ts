import {recoverableRequest} from '../recoverableRequest';

const request=recoverableRequest({
 key:'shiguang-pending-event-action',
 accepts:request=>(!request.method||request.method==='POST'||request.method==='PATCH')&&/^\/events(?:\/[a-zA-Z0-9-]+(?:\/(confirm|schedule|snooze|end|check))?)?$/.test(request.path),
 missing:'没有待确认的要事操作。',
 conflict:'上一项要事操作尚未收到确认，请先重试未确认的要事操作。',
 storageError:'无法保存操作编号，尚未发送，请检查浏览器存储设置。',
 changedEvent:'event-action-change',
});
export const pendingEventRequest=request.pending;
export const retryEventRequest=request.retry;
export const eventRequest=request.send;
