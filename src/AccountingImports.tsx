import {contractGet} from './api';
import type {components} from '../contracts/generated/types';
import {useEffect,useRef,useState} from 'react';
import {FileUp,Trash2} from 'lucide-react';
import {api,ApiError,del,post} from './api';
import {Modal,Spinner} from './components';
import {AccountingImportReview,useAccountingImportDraft} from './AccountingImportReview';
import {formatAccountingCents} from './accountingFormatting';
type Batch = components['schemas']['AccountingImportPage'];
type BatchSummary = components['schemas']['AccountingImportSummary'];
type Review = components['schemas']['AccountingReviewPreview'];
type Classification = components['schemas']['AccountingClassification'];
type CommitReceipt = components['schemas']['AccountingCommitReceipt'];
type Classifier = components['schemas']['AccountingView']['classifier'];
type Pending={path:string;body:Record<string,unknown>};
const storage='shiguang-accounting-import',pendingKey=storage+'-pending',uploadKey=storage+'-upload';
const id=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
function read<T>(key:string,fallback:T):T{try{return JSON.parse(sessionStorage.getItem(key)||'null')||fallback;}catch{return fallback;}}
const labels:Record<string,string>={review:'待核对',completed:'已核对',parse_failed:'解析失败',parsing:'解析中'};
function batchTime(batch:BatchSummary){
 const timestamp=batch.createdAt||batch.updatedAt;
 return timestamp?new Date(timestamp).toLocaleString('zh-CN',{hour12:false}):'导入时间未知';
}
export default function AccountingImports({automatic,classifier,onManualReview,onClose,onRefresh,onToast}:{automatic:boolean;classifier:Classifier;onManualReview:()=>void;onClose:()=>void;onRefresh:()=>void;onToast:(s:string)=>void}){
 const saved=useRef(read<{batchId?:string}>(storage,{}));
 const [batches,setBatches]=useState<components['schemas']['AccountingImportSummary'][]>([]),[next,setNext]=useState<number|null>(null),[batch,setBatch]=useState<Batch|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[pending,setPending]=useState<Pending|null>(()=>read(pendingKey,null));
 const [classifications,setClassifications]=useState<Classification[]>([]);
 const [autoResult,setAutoResult]=useState<CommitReceipt|null>(null);
 const [uploadPending,setUploadPending]=useState<{opId:string;name:string;size:number}|null>(()=>read(uploadKey,null));
 const input=useRef<HTMLInputElement>(null),errorBox=useRef<HTMLDivElement>(null),batchRef=useRef<Batch|null>(null),running=useRef(false);
 useEffect(()=>{if(error)errorBox.current?.focus();},[error]);
 const draft=useAccountingImportDraft(storage,()=>batchRef.current?.id,setError);
 async function list(offset=0){const result=await contractGet('getAccountingImports','/accounting/imports?offset='+offset+'&limit=20');setBatches(old=>offset?[...old,...result.imports]:result.imports);setNext(result.nextOffset);}
 async function load(batchId:string,offset=0){const result=await contractGet('getAccountingImportsById',`/accounting/imports/${batchId}?offset=${offset}&limit=10`);batchRef.current=result;setBatch(result);await loadClassifications(batchId);return result;}
 async function loadClassifications(batchId:string){const result=await contractGet('getAccountingImportsByIdClassifications',`/accounting/imports/${batchId}/classifications`);setClassifications(result.classifications);}
 async function classify(){if(!batch)return;const {edits}=draft;const rows=batch.rows.filter(r=>r.decision==='pending'&&edits[r.rowId]?.decision!=='skip').map(r=>({rowId:r.rowId,type:edits[r.rowId]?.draft.type||r.draft.type,note:edits[r.rowId]?.draft.note??r.draft.note}));if(!rows.length)throw new Error('当前页没有待核对账单。');if(rows.some(r=>!['income','expense'].includes(r.type)||r.note.length>1000))throw new Error('请先修正本页账单的收支方向和超长备注，再请求分类。');await send<Classification>(`/accounting/imports/${batch.id}/classify`,{revision:batch.revision,rows});await loadClassifications(batch.id);}
 async function run(action:()=>Promise<void>){if(running.current)return;running.current=true;setBusy(true);setError('');try{await action();}catch(e){setError((e as Error).message);}finally{running.current=false;setBusy(false);}}
 function clearSelection(){
  batchRef.current=null;setBatch(null);draft.reset();setClassifications([]);setAutoResult(null);
 }
 async function loadSelection(batchId:string,offset=0){
  try{await load(batchId,offset);}catch(e){if(e instanceof ApiError&&e.status===404)clearSelection();else throw e;}
 }
 useEffect(()=>{void run(async()=>{await list();if(saved.current.batchId)await loadSelection(saved.current.batchId);});},[]);
 async function deleteBatch(target:BatchSummary){
  if(!window.confirm(`删除「${target.original.name}」的导入批次（${batchTime(target)}）？已入账的账单会继续保留。`))return;
  try{await del(`/accounting/imports/${target.id}`,target.revision);}
  catch(e){if(e instanceof ApiError&&e.status===409)await list();throw e;}
  if(batchRef.current?.id===target.id)clearSelection();
  setBatches(old=>old.filter(item=>item.id!==target.id));
  onToast('导入批次已删除');
  await list();
 }
 async function select(b:components['schemas']['AccountingImportSummary']){if(batch?.id===b.id){await load(b.id,batch.offset);return;}if(pending)throw new Error('请先恢复未收到确认的操作。');if(batch?.id!==b.id&&draft.hasEdits&&!window.confirm('切换批次会放下当前未提交的编辑，是否继续？'))return;await load(b.id);draft.reset(b.id);}
 async function send<T>(path:string,body:Record<string,unknown>):Promise<T>{if(pending)throw new Error('上一项操作还未收到确认，请先恢复。');const operation={path,body:{...body,opId:id()}};sessionStorage.setItem(pendingKey,JSON.stringify(operation));setPending(operation);return execute<T>(operation);}
 async function execute<T>(operation:Pending):Promise<T>{try{const result=await post<T>(operation.path,operation.body);if(!result||typeof result!=='object'||!('reviewId' in result||'batchId' in result||'id' in result))throw new ApiError('服务器确认内容不完整，请恢复同一操作。',502);sessionStorage.removeItem(pendingKey);setPending(null);return result;}catch(e){if(e instanceof ApiError&&e.status>=400&&e.status<500){sessionStorage.removeItem(pendingKey);setPending(null);}throw e;}}
 async function afterCommit(result:{batchId:string;imported:number;skipped:number}){draft.reset(result.batchId);onToast(`已入账 ${result.imported} 笔，明确跳过 ${result.skipped} 行`);if(result.imported)onRefresh();await load(result.batchId,batch?.offset||0);await list();}
 async function afterAutoBook(result:CommitReceipt){
  setAutoResult(result);
  if(result.imported){onToast(`AI 已入账 ${result.imported} 笔`);onRefresh();}
  await load(result.batchId,batchRef.current?.id===result.batchId?batchRef.current.offset:0);
  await list();
 }
 async function autoBook(target:Batch){
  setAutoResult(null);
  const result=await send<CommitReceipt>(`/accounting/imports/${target.id}/auto-book`,{revision:target.revision});
  await afterAutoBook(result);
 }
 async function recover(){if(!pending)return;const result=await execute<Review&Batch&CommitReceipt>(pending);if(pending.path.endsWith('/auto-book'))await afterAutoBook(result);else if(pending.path.endsWith('/commit'))await afterCommit(result);else if(pending.path.endsWith('/classify')){if(batch)await loadClassifications(batch.id);}else if(pending.path.endsWith('/review')){draft.acceptPreview(result);}else{await load(result.id);await list();}}
 async function upload(file:File){
  if(draft.hasEdits&&!window.confirm('上传新文件会放下当前未提交的编辑，是否继续？'))return;
  const operation=uploadPending||{opId:id(),name:file.name,size:file.size};
  if(operation.name!==file.name||operation.size!==file.size)throw new Error('请重新选择上次上传的同一文件，或先明确结束上次上传。');
  sessionStorage.setItem(uploadKey,JSON.stringify(operation));setUploadPending(operation);
  const form=new FormData();form.append('opId',operation.opId);form.append('file',file);
  const result=await api<Batch>('/accounting/imports',{method:'POST',body:form});
  if(!result.id)throw new Error('上传未收到有效确认，请用同一文件重试。');
  sessionStorage.removeItem(uploadKey);setUploadPending(null);draft.reset(result.id);setAutoResult(null);
  batchRef.current=result;setBatch(result);setClassifications([]);
  if(automatic&&result.status==='review')await autoBook(result);
  else{await load(result.id);await list();}
 }
 return <Modal title={automatic?'AI 一键记账':'账单导入与核对'} className="accounting-dialog" wide closeDisabled={busy} onClose={()=>{if(!running.current)onClose();}}><section className="account-import-panel phase-panel">
 <div className="accounting-upload">
  <p>{automatic?'选择账单后，自动分类、入账并计算本次收支。疑似重复、信息异常或分类不明的交易会保留待核对。':'上传账单或付款截图，核对交易信息后入账。'}</p>
  {classifier==='jev'&&<p className="accounting-classifier-note">Jev 分类使用每笔交易的收支方向和备注。</p>}
  <div className="phase-actions"><button className="btn primary" disabled={busy||!!pending} onClick={()=>input.current?.click()}><FileUp size={16} aria-hidden="true"/>{automatic?'选择账单 / 截图并自动入账':'上传账单 / 截图'}</button><button className="btn secondary" disabled={busy} onClick={()=>void run(async()=>{await list();if(batch)await loadSelection(batch.id,batch.offset);})}>刷新批次</button>{busy&&<Spinner label="处理中"/>}</div>
  <input hidden ref={input} type="file" accept=".xlsx,image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void run(()=>upload(file));}}/>
 </div>
 {error&&<div role="alert" ref={errorBox} tabIndex={-1} className="accounting-import-notice import-error">{error}</div>}
 {pending&&<div className="accounting-import-notice">上次操作尚未收到确认。请恢复同一操作，避免重复入账。<button className="btn secondary" disabled={busy} onClick={()=>void run(recover)}>恢复上次操作</button></div>}
 {uploadPending&&<div className="accounting-import-notice">上次上传尚未确认：{uploadPending.name}。重新选择同一文件可继续；也可先查看下面是否已有批次。<button className="btn secondary" disabled={busy} onClick={()=>{if(window.confirm('先检查批次列表，确认不需要恢复这次上传后再结束。结束后再次上传会创建独立批次。')){sessionStorage.removeItem(uploadKey);setUploadPending(null);}}}>结束上次上传</button></div>}
 <details open={!batch}>
  <summary>已保存的导入批次（可继续核对）</summary>
  {!batches.length&&!busy&&<p>还没有导入批次。上传后原文件会保留在拾光中。</p>}
  <div className="account-import-batches">{batches.map(b=><div className="account-import-batch" key={b.id}>
   <button className="btn secondary" disabled={busy||!!pending} onClick={()=>void run(()=>select(b))}>{b.original.name} · {batchTime(b)} · {labels[b.status]||b.status}</button>
   <button className="icon-btn danger" type="button" title="删除批次" aria-label={`删除批次：${b.original.name}，${batchTime(b)}`} disabled={busy||!!pending} onClick={()=>void run(()=>deleteBatch(b))}><Trash2 size={16} aria-hidden="true"/></button>
  </div>)}</div>
  {next!==null&&<button className="btn secondary" disabled={busy} onClick={()=>void run(()=>list(next))}>更多批次</button>}
 </details>
 {batch&&<><header><h2>{batch.original.name}</h2><a href={batch.original.url}>下载原账单</a>{batch.original.mime.startsWith('image/')&&<a href={batch.original.url}><img src={batch.original.url} alt="已保存的账单原图，点击下载" style={{display:'block',maxWidth:'100%',maxHeight:400,objectFit:'contain',marginTop:16}}/></a>}<p>{labels[batch.status]||batch.status} · 共 {batch.totalRows} 行。{batch.notice}</p>{batch.summary&&<p>待核对异常 {batch.summary.needsReview} 行 · 建议排除 {batch.summary.excluded} 行 · 疑似重复 {batch.summary.duplicateRows} 行（可能重叠）</p>}{batch.error&&<p role="alert">{batch.error}</p>}{batch.notices?.map(n=><p key={n}>{n}</p>)}</header>
 {automatic&&autoResult?.batchId===batch.id&&<section className="accounting-import-result" aria-label="本次入账统计">
  <p role="status">本次自动入账 {autoResult.imported} 笔，{autoResult.remainingRows} 行仍待处理。</p>
  {autoResult.classificationNotice&&<p className="accounting-classifier-note">{autoResult.classificationNotice}</p>}
  {autoResult.summary&&<>
   <dl><div><dt>本次收入</dt><dd className="money-income">{formatAccountingCents(autoResult.summary.income)}</dd></div><div><dt>本次支出</dt><dd className="money-expense">{formatAccountingCents(autoResult.summary.expense)}</dd></div><div><dt>收支差额</dt><dd>{formatAccountingCents(autoResult.summary.net)}</dd></div></dl>
   {!!autoResult.summary.categories.length&&<ul>{autoResult.summary.categories.map(item=><li key={`${item.type}-${item.category}`}><span className={`ledger-type ${item.type}`}>{item.type==='income'?'收入':'支出'}</span><span>{item.category}</span><small>{item.count} 笔</small><strong>{formatAccountingCents(item.amountCents)}</strong></li>)}</ul>}
  </>}
 </section>}
 {automatic&&batch.status==='review'&&<div className="phase-actions">
  {(batch.remainingRows??batch.totalRows)>0&&<button className="btn primary" disabled={busy||!!pending||draft.hasEdits} onClick={()=>void run(()=>autoBook(batch))}>自动入账此批次</button>}
  <button className="btn secondary" disabled={busy||!!pending} onClick={onManualReview}>查看待处理账单</button>
  {draft.hasEdits&&<p>此批次有人工编辑草稿，请先查看待处理账单。</p>}
 </div>}
 {['parse_failed','parsing'].includes(batch.status)&&<button className="btn secondary" disabled={busy||!!pending} onClick={()=>void run(async()=>{const result=await send<Batch>(`/accounting/imports/${batch.id}/reparse`,{revision:batch.revision});if(automatic&&result.status==='review')await autoBook(result);else{await load(result.id);await list();}})}>重试解析原件</button>}
 {!automatic&&<AccountingImportReview batch={batch} classifications={classifications} draft={draft} disabled={busy||!!pending} busy={busy} run={run} classify={classify}
  onPage={offset=>load(batch.id,offset).then(()=>{})}
  onPreview={choices=>send<Review>(`/accounting/imports/${batch.id}/review`,{revision:batch.revision,choices})}
  onConfirm={async(review,ack)=>afterCommit(await send<CommitReceipt>(`/accounting/imports/${batch.id}/commit`,{revision:review.revision,reviewId:review.reviewId,reviewToken:review.reviewToken,approved:true,duplicateAcknowledgements:ack}))}/>}</>}
 </section></Modal>;
}
