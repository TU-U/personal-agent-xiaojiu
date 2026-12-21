import {useState,type ChangeEvent} from 'react';
import type {components} from '../contracts/generated/types';
import type {ContractInput} from './api';

const expenses=['美食','日用','花呗','交通','房租/还款','其他支出','医疗','演出/漫展','旅游','衣物/化妆品','护肤品'],incomes=['工资','奖金','兼职','投资','其他'];
type Draft={type:string;amount:string;category:string;date:string;note:string;channel:string;merchant:string;sourceRef:string};
type Row = components['schemas']['AccountingImportRow'];
type Edit={rowId:string;rowNumber:number;sheetName?:string;decision:string;draft:Draft;reason:string;acceptWarnings:boolean;exclusionOverride:string;issues:string[];excluded:boolean};
type Review = components['schemas']['AccountingReviewPreview'];
type ReviewInput = ContractInput<'postAccountingImportsByIdReview'>;

const money=(n:number|null|undefined)=>n==null?'待核对':(n/100).toFixed(2);

export function useAccountingImportDraft(storage:string,currentBatchId:()=>string|undefined,onError:(message:string)=>void){
 const [draft,setDraft]=useState<{edits:Record<string,Edit>;review:Review|null}>(()=>{
  try{
   const saved=JSON.parse(sessionStorage.getItem(storage)||'null');
   return {edits:saved?.edits||{},review:saved?.review||null};
  }catch{return {edits:{},review:null};}
 });
 const {edits,review}=draft;
 const [ack,setAck]=useState<string[]>([]),[fieldErrors,setFieldErrors]=useState<Record<string,string>>({});
 function update(edits:Record<string,Edit>,review:Review|null,batchId=currentBatchId()){
  const next={edits,review};
  setDraft(next);
  setAck([]);
  try{sessionStorage.setItem(storage,JSON.stringify({batchId,...next}));}
  catch{onError('浏览器无法保存草稿，请保持此页面打开。');}
 }
 function reset(batchId?:string){
  setFieldErrors({});
  update({},null,batchId);
 }
 function acceptPreview(review:Review){update(edits,review);}
 function edit(row:Row,patch:Partial<Edit>){const current=edits[row.rowId]||{rowId:row.rowId,rowNumber:row.rowNumber,sheetName:row.sheetName,decision:'pending',draft:{...row.draft,amount:row.draft.amountCents==null?'':money(row.draft.amountCents),channel:row.draft.source,merchant:row.values.merchant||''},reason:'',acceptWarnings:false,exclusionOverride:'',issues:row.issues,excluded:row.status==='excluded'};const updated={...edits,[row.rowId]:{...current,...patch}};update(updated,null);}
 async function prepare(preview:(choices:ReviewInput['choices'])=>Promise<Review>){
  const selected=Object.values(edits).filter(edit=>edit.decision!=='pending');
  if(!selected.length)throw new Error('先选择至少一行的入账或跳过决定。');
  const errors:Record<string,string>={};
  const choices:ReviewInput['choices']=[];
  for(const edit of selected){
   const {rowId,draft,acceptWarnings,exclusionOverride}=edit;
   const add=(field:string,message:string)=>{errors[rowId+'.'+field]=message;};
   if(edit.decision==='skip'){
    if(!edit.reason.trim())add('reason','请说明跳过原因。');
    choices.push({rowId,decision:'skip',reason:edit.reason});
    continue;
   }
   const {type,amount,category,date,note,channel}=draft;
   const validType=type==='income'||type==='expense';
   const validChannel=channel==='wechat'||channel==='alipay'||channel==='manual'||channel==='ocr';
   if(!validType)add('type','请选择收支方向。');
   if(!/^(0|[1-9]\d*)(\.\d{1,2})?$/.test(amount)||Number(amount)<=0||Number(amount)>1e9)add('amount','金额应大于0、最多两位小数且不超过10亿元。');
   if(!(type==='income'?incomes:expenses).includes(category))add('category','请选择分类，未知分类不自动兜底。');
   if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T00:00:00Z'))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)add('date','请填写真实日期。');
   if(note.length>1000)add('note','备注超过1000字，请编辑；原文仍保留。');
   if(!validChannel)add('channel','请选择渠道。');
   if((edit.issues.length||edit.excluded)&&!acceptWarnings)add('warnings','请确认已经核对本行提示。');
   if(edit.excluded&&!exclusionOverride.trim())add('exclusionOverride','仅在识别有误时说明更正原因。');
   if(validType&&validChannel){
    choices.push({rowId,decision:'include',draft:{type,amount,category,date,note,channel,merchant:draft.merchant,sourceRef:draft.sourceRef},acceptWarnings,...(exclusionOverride.trim()?{exclusionOverride}:{})});
   }
  }
  setFieldErrors(errors);
  if(Object.keys(errors).length)throw new Error('部分行需要修改，请查看字段下方提示；其他页面的编辑也保留着。');
  acceptPreview(await preview(choices));
 }
 return {hasEdits:Object.keys(edits).length>0,edits,review,ack,setAck,fieldErrors,edit,prepare,reset,acceptPreview};
}

type ReviewProps={
 batch:components['schemas']['AccountingImportPage'];
 classifications:components['schemas']['AccountingClassification'][];
 draft:ReturnType<typeof useAccountingImportDraft>;
 disabled:boolean;
 busy:boolean;
 run:(action:()=>Promise<void>)=>Promise<void>;
 classify:()=>Promise<void>;
 onPage:(offset:number)=>Promise<void>;
 onPreview:(choices:ReviewInput['choices'])=>Promise<Review>;
 onConfirm:(review:Review,ack:string[])=>Promise<void>;
};

export function AccountingImportReview({batch,classifications,draft,disabled,busy,run,classify,onPage,onPreview,onConfirm}:ReviewProps){
 const {edits,review,ack,setAck,fieldErrors,edit}=draft;
 function field(row:Row,e:Edit,name:keyof Draft,title:string,options?:string[]){const key=row.rowId+'.'+name,problem=fieldErrors[key],props={id:key,value:e.draft[name],disabled,'aria-invalid':!!problem,'aria-describedby':problem?key+'-error':undefined,onChange:(event:ChangeEvent<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>)=>edit(row,{draft:{...e.draft,[name]:event.target.value,...(name==='type'?{category:''}:{})}})};return <label key={name} htmlFor={key}>{title}{options?<select {...props}><option value="">请选择</option>{options.map(o=><option key={o} value={o}>{({expense:'支出',income:'收入',wechat:'微信',alipay:'支付宝',manual:'手工/渠道不明',ocr:'历史截图/渠道不明'} as Record<string,string>)[o]||o}</option>)}</select>:name==='note'?<textarea {...props} rows={3}/>:<input {...props} type={name==='date'?'date':'text'} inputMode={name==='amount'?'decimal':undefined}/>} {problem&&<small id={key+'-error'} className="import-error">{problem}</small>}</label>;}
 return <>
 {batch.status==='review'&&<div><button className="btn secondary" disabled={disabled} onClick={()=>void run(classify)}>AI 建议本页分类</button><p>仅向 AI 发送本页的收支方向和备注。建议不自动入账，也不覆盖人工编辑。</p>{classifications[0]&&<p role="status">{classifications[0].notice}{classifications[0].status==='running'&&' 若等待较久，可刷新查看结果；服务中断后可重新请求分类。'}</p>}</div>}
 <div className="account-import-rows">{batch.rows.map(row=>{const e=edits[row.rowId],latest=classifications.find(c=>c.inputs.some(i=>i.rowId===row.rowId)),suggestion=latest?.suggestions.find(c=>c.rowId===row.rowId),suggestionMatches=suggestion&&suggestion.type===(e?.draft.type||row.draft.type)&&suggestion.note===(e?.draft.note??row.draft.note);return <article key={row.rowId} id={row.rowId}><h3>{row.sheetName?row.sheetName+' · ':''}第 {row.rowNumber} 行 · {row.draft.date||'日期待核对'} · ¥{money(row.draft.amountCents)}</h3><p>{row.draft.note||'无说明'}</p>{row.reason&&<p>解析建议：{row.reason}</p>}{row.issues.map(issue=><p className="import-error" key={issue}>{issue}</p>)}<details><summary>查看提取内容 / 原始单元格</summary><pre>{row.rawCells.map((v,i)=>`${i+1}: ${v??''}`).join('\n')}</pre></details>{row.decision!=='pending'?<p>已{row.decision==='include'?'入账':'跳过'} · {row.decisionReason||'已确认'}{row.transactionId&&'（可在账单明细中查看和修改）'}</p>:<><label>本行决定<select disabled={disabled} value={e?.decision||'pending'} onChange={event=>edit(row,{decision:event.target.value})}><option value="pending">暂不处理</option><option value="include">核对后入账</option><option value="skip">明确跳过</option></select></label>{e?.decision==='skip'&&<label>跳过原因<textarea value={e.reason} disabled={disabled} onChange={event=>edit(row,{reason:event.target.value})}/><small className="import-error">{fieldErrors[row.rowId+'.reason']}</small></label>}{suggestion&&<p>AI 建议：{suggestion.category} {suggestionMatches?<button className="btn secondary" disabled={disabled} onClick={()=>{const draft=e?.draft||{...row.draft,amount:money(row.draft.amountCents),channel:row.draft.source,merchant:row.values.merchant||''};edit(row,{decision:'include',draft:{...draft,category:suggestion.category}});}}>应用此分类</button>:<span>（描述或收支方向已修改，请重新生成建议）</span>}</p>}{e?.decision==='include'&&<><div className="account-import-fields">{field(row,e,'type','收支方向',['expense','income'])}{field(row,e,'amount','金额（元）')}{field(row,e,'category','分类',e.draft.type==='income'?incomes:expenses)}{field(row,e,'date','发生日期')}{field(row,e,'channel','支付渠道',['wechat','alipay','manual','ocr'])}{field(row,e,'merchant','交易对方')}{field(row,e,'sourceRef','原交易标识')}{field(row,e,'note','备注')}</div>{(row.issues.length>0||row.status==='excluded')&&<label><input type="checkbox" disabled={disabled} checked={e.acceptWarnings} onChange={event=>edit(row,{acceptWarnings:event.target.checked})}/>我已核对本行提示及原件<small className="import-error">{fieldErrors[row.rowId+'.warnings']}</small></label>}{row.status==='excluded'&&<label>若排除建议有误，请说明更正原因<textarea disabled={disabled} value={e.exclusionOverride} onChange={event=>edit(row,{exclusionOverride:event.target.value})}/><small className="import-error">{fieldErrors[row.rowId+'.exclusionOverride']}</small></label>}</>}</>}</article>;})}</div>
 <div className="phase-actions"><button className="btn secondary" disabled={busy||batch.offset===0} onClick={()=>void run(()=>onPage(Math.max(0,batch.offset-10)))}>上一页</button><span>{batch.totalRows?batch.offset+1:0}–{Math.min(batch.offset+10,batch.totalRows)} / {batch.totalRows} 行</span><button className="btn secondary" disabled={busy||batch.offset+10>=batch.totalRows} onClick={()=>void run(()=>onPage(batch.offset+10))}>下一页</button></div>
 {batch.status==='review'&&<button className="btn primary" disabled={disabled} onClick={()=>void run(()=>draft.prepare(onPreview))}>核对本次决定（{Object.values(edits).filter(e=>e.decision!=='pending').length} 行）</button>}
 {review&&<section className="account-import-confirm"><h2>最后核对</h2>{review.choices.map(c=><p key={c.rowId}>{edits[c.rowId]?.sheetName?edits[c.rowId].sheetName+' · ':''}第 {edits[c.rowId]?.rowNumber??c.rowId} 行：{c.decision==='include'?`入账 ¥${money(c.draft?.amountCents)} · ${c.draft?.category} · ${c.draft?.date}`:`跳过 · ${c.reason}`}</p>)}{review.duplicates.filter(d=>d.matches.length).map(d=><div key={d.rowId}><h3>{edits[d.rowId]?.sheetName?edits[d.rowId].sheetName+' · ':''}第 {edits[d.rowId]?.rowNumber??d.rowId} 行有疑似重复</h3><ul>{d.matches.map(m=><li key={m.kind+m.id}>{m.kind==='importRow'?`本批次${m.sheetName?'「'+m.sheetName+'」':''}第${m.rowNumber}行`:`已入账：${m.date} · ¥${money(m.amountCents)} · ${m.note||m.id}`} · {m.basis.some(b=>b.includes('trade_id'))?'交易标识相同':'日期、金额和对方相似'}{m.basis.some(b=>b.startsWith('unverified'))?'（渠道未核实）':''}</li>)}</ul><label><input type="checkbox" checked={ack.includes(d.rowId)} disabled={disabled} onChange={e=>setAck(old=>e.target.checked?[...old,d.rowId]:old.filter(v=>v!==d.rowId))}/>核对后仍保留{edits[d.rowId]?.sheetName?edits[d.rowId].sheetName+' · ':''}第 {edits[d.rowId]?.rowNumber??d.rowId} 行，不自动跳过</label></div>)}<button className="btn primary" disabled={disabled||review.duplicates.some(d=>d.matches.length&&!ack.includes(d.rowId))} onClick={()=>void run(()=>onConfirm(review,ack))}>确认保存本次决定</button></section>}
 </>;
}
