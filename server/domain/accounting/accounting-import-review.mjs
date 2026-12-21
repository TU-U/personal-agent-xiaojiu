import {createHash} from 'node:crypto';
import {z} from 'zod';
import {db,all,get,save,transaction} from '../../store.mjs';
import {bad,validateTransaction} from './accounting.mjs';
import {accountingImportView,assertAccountingOriginal,requireAccountingImport} from './accounting-imports.mjs';
import {canAutoBookScreenshot} from './accounting-ocr.mjs';
import {createAccountingClassifier} from './accounting-jev.mjs';
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
const hash=value=>createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
const key=z.string().min(1).max(100),op=key.min(8);
const draft=z.strictObject({type:z.enum(['income','expense']),amount:z.union([z.string(),z.number()]).optional(),amountCents:z.number().optional(),category:z.string(),date:z.string(),note:z.string().max(1000),channel:z.enum(['wechat','alipay','ocr','manual']),merchant:z.string().max(300),sourceRef:z.string().max(160)});
const choice=z.discriminatedUnion('decision',[
 z.strictObject({rowId:key,decision:z.literal('include'),draft,acceptWarnings:z.boolean().default(false),exclusionOverride:z.string().trim().min(1).max(1000).optional()}),
 z.strictObject({rowId:key,decision:z.literal('skip'),reason:z.string().trim().min(1).max(1000)}),
]);
const previewSchema=z.strictObject({opId:op,revision:z.number().int().positive(),choices:z.array(choice).min(1).max(200)});
const commitSchema=z.strictObject({opId:op,revision:z.number().int().positive(),reviewId:key,reviewToken:z.string().regex(/^[a-f0-9]{64}$/),approved:z.literal(true),duplicateAcknowledgements:z.array(key).max(200)});
const autoSchema=z.strictObject({opId:op,revision:z.number().int().positive()});
const autoInFlight=new Map();
function checked(schema,input){const result=schema.safeParse(input);if(!result.success)throw bad('核对提交格式无效，请检查行号、决定、账单字段与版本。');return result.data;}
function batchAt(id,revision){const batch=requireAccountingImport(id);if(batch.revision!==revision)throw bad('批次已变化，请刷新后重新核对；本次尚未入账。',409);if(batch.status!=='review')throw bad('批次尚未解析完成或已经完成核对。',409);return batch;}
function receipt(key,signature){const stored=db.prepare('SELECT result FROM operations WHERE id=?').get(key);if(!stored)return null;const result=JSON.parse(stored.result);if(result.signature!==signature)throw bad('操作编号已用于不同的核对内容。',409);return result.value;}
function writeReceipt(key,signature,value){db.prepare('INSERT INTO operations(id,result) VALUES(?,?)').run(key,JSON.stringify({signature,value}));return value;}
function normalize(batch,choices){
 if(new Set(choices.map(c=>c.rowId)).size!==choices.length)throw bad('同一行不能重复提交决定。');
 return choices.map(c=>{
  const row=batch.rows.find(r=>r.rowId===c.rowId);if(!row)throw bad(`行 ${c.rowId} 不属于当前批次。`);
  if(row.decision!=='pending')throw bad(`第${row.rowNumber}行已经处理，请刷新。`,409);
  if(c.decision==='skip')return c;
  if((row.issues.length||row.status==='excluded')&&!c.acceptWarnings)throw bad(`第${row.rowNumber}行有待核对提示，请明确确认后再入账。`);
  if(row.status==='excluded'&&!c.exclusionOverride)throw bad(`第${row.rowNumber}行建议排除；只有识别错误时说明更正原因，才能改为入账。`);
  let tx;try{const {channel,merchant,...fields}=c.draft;tx=validateTransaction({...fields,source:channel});}catch(error){throw bad(`第${row.rowNumber}行：${error.message}`,error.status||400);}
  return {...c,draft:{type:tx.type,amountCents:tx.amountCents,category:tx.category,date:tx.date,note:tx.note,channel:tx.source,sourceRef:tx.sourceRef,merchant:c.draft.merchant.trim()}};
 }).sort((a,b)=>a.rowId.localeCompare(b.rowId));
}
const merchant=value=>String(value||'').trim().toLocaleLowerCase();
const ledgerDraft=tx=>({...tx,channel:tx.source||'manual',merchant:tx.merchant||tx.note?.split(' · ')[0]||''});
const rowDraft=row=>({...row.draft,channel:row.draft.source,merchant:row.values.merchant||''});
function reasons(a,b){
 const found=[],sameChannel=a.channel===b.channel;
 if(!sameChannel&&['wechat','alipay'].includes(a.channel)&&['wechat','alipay'].includes(b.channel))return found;
 if(a.sourceRef&&a.sourceRef===b.sourceRef)found.push(sameChannel?'same_channel_trade_id':'unverified_channel_trade_id');
 if(a.type===b.type&&a.date===b.date&&a.amountCents===b.amountCents&&merchant(a.merchant)&&merchant(a.merchant)===merchant(b.merchant))found.push(sameChannel?'same_day_amount_merchant':'unverified_channel_amount_merchant');
 return found;
}
function duplicateSnapshot(batch,choices){
 const transactions=all('transaction'),selected=new Map(choices.map(c=>[c.rowId,c]));
 return choices.filter(c=>c.decision==='include').map(c=>{
  const matches=[];
  for(const tx of transactions){const basis=reasons(c.draft,ledgerDraft(tx));if(basis.length)matches.push({kind:'transaction',id:tx.id,revision:tx.revision,type:tx.type,date:tx.date,amountCents:tx.amountCents,note:tx.note,basis});}
  for(const row of batch.rows){if(row.rowId===c.rowId)continue;const other=selected.get(row.rowId),candidate=other?.decision==='include'?other.draft:rowDraft(row);const basis=reasons(c.draft,candidate);if(basis.length)matches.push({kind:'importRow',id:row.rowId,rowNumber:row.rowNumber,sheetName:row.sheetName,decision:other?.decision||row.decision,basis});}
  matches.sort((a,b)=>(a.kind+':'+a.id).localeCompare(b.kind+':'+b.id));return {rowId:c.rowId,matches};
 });
}
export function previewAccountingReview(batchId,input){
 const body=checked(previewSchema,input),signature=hash({batchId,body}),operation='accounting-review:'+body.opId;
 return transaction(()=>{
  const previous=receipt(operation,signature);if(previous)return previous;
  const batch=batchAt(batchId,body.revision),choices=normalize(batch,body.choices),duplicates=duplicateSnapshot(batch,choices),reviewToken=hash({batchId,revision:batch.revision,choices,duplicates});
  const review=save('accountingReview',{batchId,batchRevision:batch.revision,choices,duplicates,reviewToken,status:'preview'});
  return writeReceipt(operation,signature,{reviewId:review.id,revision:batch.revision,reviewToken,choices,duplicates});
 });
}
export function commitAccountingReview(batchId,input){
 const body=checked(commitSchema,input),signature=hash({batchId,body}),operation='accounting-commit:'+body.opId;
 return transaction(()=>{
  const previous=receipt(operation,signature);if(previous)return previous;
  const batch=batchAt(batchId,body.revision),review=get(body.reviewId,'accountingReview');
  if(!review||review.batchId!==batchId||review.batchRevision!==batch.revision||review.status!=='preview'||review.reviewToken!==body.reviewToken)throw bad('核对结果不属于当前批次或已变化，请重新核对。',409);
  const choices=normalize(batch,review.choices),duplicates=duplicateSnapshot(batch,choices);
  if(hash({batchId,revision:batch.revision,choices,duplicates})!==body.reviewToken)throw bad('账本或重复候选已变化，请重新查看重复项后再提交；尚未入账。',409);
  const required=duplicates.filter(d=>d.matches.length).map(d=>d.rowId).sort(),ack=[...body.duplicateAcknowledgements].sort();
  if(new Set(ack).size!==ack.length||JSON.stringify(ack)!==JSON.stringify(required))throw bad('请逐项确认疑似重复的保留决定；不会自动跳过这些账单。',409);
  return writeReceipt(operation,signature,recordDecisions(batch,review,choices,ack));
 });
}
function recordDecisions(batch,review,choices,ack,{automatic=false}={}){
  const batchId=batch.id;
  assertAccountingOriginal(batchId);
  const decisions=new Map(),transactionIds=[],confirmedAt=new Date().toISOString();
  for(const c of choices){
   let transactionId=null;
   if(c.decision==='include'){
    const {channel,merchant,...fields}=c.draft;
    const tx=save('transaction',{...validateTransaction({...fields,source:channel}),merchant,importBatchId:batchId,importRowId:c.rowId,originalSha256:batch.original.sha256,confirmedAt,reviewId:review.id});transactionId=tx.id;transactionIds.push(tx.id);
   }
   decisions.set(c.rowId,{decision:c.decision,transactionId,confirmedAt,reviewId:review.id,reviewedDraft:c.decision==='include'?c.draft:null,decisionReason:automatic?'AI 一键记账':c.decision==='skip'?c.reason:c.exclusionOverride||'',duplicateAcknowledged:ack.includes(c.rowId)});
  }
  const rows=batch.rows.map(row=>decisions.has(row.rowId)?{...row,...decisions.get(row.rowId)}:row),pending=rows.filter(row=>row.decision==='pending').length;
  const notice=automatic?`AI 一键记账已保存 ${transactionIds.length} 笔，剩余 ${pending} 行待处理。`:pending?`已保存本次决定，仍有${pending}行待核对。`:batch.notices?.length?'本工作表已核对，其他工作表仍未处理。':'全部行已核对，确认入账的交易已保存。';
  const updated=save('accountingImport',{...batch,rows,status:pending||batch.notices?.length?'review':'completed',remainingRows:pending,notice},batch.revision);
  save('accountingReview',{...review,status:'committed',confirmedAt,transactionIds},review.revision);
  return {batchId,revision:updated.revision,imported:transactionIds.length,skipped:choices.length-transactionIds.length,remainingRows:pending,transactionIds};
}
function duplicateLookup(batch){
 const index=new Map();
 function keys(draft){
  const name=merchant(draft.merchant),keys=[];
  if(draft.sourceRef)keys.push(JSON.stringify(['id',draft.sourceRef]));
  if(name)keys.push(JSON.stringify(['amount',draft.type,draft.date,draft.amountCents,name]));
  return keys;
 }
 function add(draft,rowId){
  for(const key of keys(draft)){
   if(!index.has(key))index.set(key,[]);
   index.get(key).push({draft,rowId});
  }
 }
 for(const tx of all('transaction'))add(ledgerDraft(tx));
 for(const row of batch.rows)add(rowDraft(row),row.rowId);
 return (draft,rowId)=>keys(draft).some(key=>index.get(key)?.some(other=>other.rowId!==rowId&&reasons(draft,other.draft).length));
}
function summarizeAutoBook(choices){
 const totals={income:0n,expense:0n},categories=new Map();
 for(const {draft:{type,category,amountCents}} of choices){
  const amount=BigInt(amountCents);
  totals[type]+=amount;
  const key=`${type}:${category}`,entry=categories.get(key)||{type,category,amount:0n,count:0};
  entry.amount+=amount;
  entry.count++;
  categories.set(key,entry);
 }
 return {
  income:totals.income.toString(),expense:totals.expense.toString(),net:(totals.income-totals.expense).toString(),
  categories:Array.from(categories.values(),({amount,...entry})=>({...entry,amountCents:amount.toString()})),
 };
}
async function autoBookBatch(batchId,body,operation,signature,dependencies){
 const batch=batchAt(batchId,body.revision),image=batch.original.mime.startsWith('image/');
 const classifier=dependencies.classifier??createAccountingClassifier({...dependencies,env:{}}),provider=classifier.provider();
 const isDuplicate=duplicateLookup(batch);
 const candidates=batch.rows.filter(row=>row.decision==='pending'&&(image?canAutoBookScreenshot(row):row.status==='recognized'&&!row.issues.length))
  .map(row=>{
   const draft=rowDraft(row);
   if(image&&provider==='jev'&&row.values.kind!=='huabei_repayment')draft.category='';
   return {rowId:row.rowId,draft};
  })
  .filter(({rowId,draft})=>!isDuplicate(draft,rowId));
 const unclassified=candidates.filter(({draft})=>!draft.category);
 if(unclassified.length&&provider==='manual')throw bad('请配置 Jev 或在设置中连接 AI 模型后重试，也可以核对后手动入账。',422);
 const categories=new Map();
 let classificationNotice='';
 if(unclassified.length){
  let result;
  try{result=await classifier.classify(unclassified.map(({rowId,draft})=>({...draft,rowId})));}
  catch(error){if(error.status===502)throw bad(error.message,422);throw error;}
  classificationNotice=result.notice;
  for(const row of result.rows)if(row.categorySource==='AI')categories.set(row.rowId,row.category);
 }
 return transaction(()=>{
  const previous=receipt(operation,signature);if(previous)return previous;
  const current=batchAt(batchId,body.revision),isDuplicateNow=duplicateLookup(current);
  const choices=[];
  for(const {rowId,draft} of candidates){
   const category=draft.category||categories.get(rowId);
   if(!category||isDuplicateNow(draft,rowId))continue;
   const {channel,merchant,...fields}=draft;
   let valid;
   try{valid=validateTransaction({...fields,category,source:channel});}catch(error){if(error.status===400)continue;throw error;}
   const {source,...validated}=valid;
   choices.push({rowId,decision:'include',draft:{...validated,channel:source,merchant:merchant.slice(0,300).trim()}});
  }
  const summary=summarizeAutoBook(choices);
  if(!choices.length)return writeReceipt(operation,signature,{batchId,revision:current.revision,imported:0,skipped:0,remainingRows:current.rows.filter(row=>row.decision==='pending').length,transactionIds:[],summary,classificationNotice});
  const duplicates=choices.map(({rowId})=>({rowId,matches:[]}));
  const review=save('accountingReview',{batchId,batchRevision:current.revision,choices,duplicates,reviewToken:hash({batchId,revision:current.revision,choices,duplicates}),status:'preview'});
  return writeReceipt(operation,signature,{...recordDecisions(current,review,choices,[],{automatic:true}),summary,classificationNotice});
 });
}
export async function autoBookAccountingImport(batchId,input,dependencies){
 const body=checked(autoSchema,input),signature=hash({batchId,body}),operation='accounting-auto-book:'+body.opId;
 const previous=receipt(operation,signature);if(previous)return previous;
 const running=autoInFlight.get(operation);
 if(running){
  if(running.signature!==signature)throw bad('操作编号已用于其他一键记账请求。',409);
  return running.result;
 }
 const result=autoBookBatch(batchId,body,operation,signature,dependencies);
 autoInFlight.set(operation,{signature,result});
 try{return await result;}finally{autoInFlight.delete(operation);}
}
export function installAccountingReview(app,dependencies){
 app.post('/api/accounting/imports/:id/review',(req,res)=>res.json(previewAccountingReview(req.params.id,req.body)));
 app.post('/api/accounting/imports/:id/commit',(req,res)=>res.json(commitAccountingReview(req.params.id,req.body)));
 app.post('/api/accounting/imports/:id/auto-book',async(req,res)=>res.json(await autoBookAccountingImport(req.params.id,req.body,dependencies)));
 app.get('/api/accounting/imports/:id/reviews', (req,res)=>{accountingImportView(req.params.id,{limit:1});res.json({reviews:all('accountingReview').filter(r=>r.batchId===req.params.id)});});
}
