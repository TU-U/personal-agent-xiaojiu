import {recoverableRequest} from './recoverableRequest';

const request=recoverableRequest({
 key:'shiguang-pending-accounting',
 accepts:request=>(request.method==='POST'||request.method==='PATCH')&&/^\/transactions(?:\/[a-zA-Z0-9-]+)?$/.test(request.path),
 missing:'没有待确认的账单操作。',
 conflict:'上一项账单操作尚未确认，请先点击“重试未确认操作”。',
 storageError:'浏览器无法保留操作编号，尚未发送，请检查存储设置后重试。',
});
export const pendingAccountingRequest=request.pending;
export const retryAccountingRequest=request.retry;
export function accountingRequest(method:'POST'|'PATCH',path:string,body:Record<string,unknown>){
 return request.send(path,body,method);
}
