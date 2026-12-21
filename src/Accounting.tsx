import {contractPost} from './api';
import {contractGet} from './api';
import type {components} from '../contracts/generated/types';
import {API_BASE} from './api';
import {accountingRequest,pendingAccountingRequest,retryAccountingRequest} from './accountingRequest';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {createPortal} from 'react-dom';
import {ArrowDownLeft,ArrowUpRight,Check,ChevronDown,ChevronLeft,ChevronRight,FileSpreadsheet,Filter,Plus,Receipt,Save,Search,Sparkles,Trash2,X,Utensils,Edit3} from 'lucide-react';
import {patch as patchApi,del} from './api';
import {Empty,ErrorBanner,Modal,Spinner} from './components';
import type {LedgerTransaction} from './types';
import AccountingImports from './AccountingImports';
import {formatAccountingCents as formatCents} from './accountingFormatting';
import './Accounting.css';

const expenseCategories=['美食','日用','花呗','交通','房租/还款','其他支出','医疗','演出/漫展','旅游','衣物/化妆品','护肤品'];
const incomeCategories=['工资','奖金','兼职','投资','其他'];
const palette=['#637c55','#c17a53','#759a98','#bf9c51','#937da5','#71917a','#c36c5d','#6993ab','#92945e','#bc806e','#65716d'];
type TxForm={type:'income'|'expense';amount:string;category:string;date:string;note:string;source:NonNullable<LedgerTransaction['source']>};
type AccountingView = components['schemas']['AccountingView'];
type Check = components['schemas']['AccountingCheck'];
type Props={syncVersion:number;onToast:(message:string)=>void};
const today=()=>new Date().toLocaleDateString('sv-SE');
type Suggestion={type:TxForm['type'];note:string;category:string|null;notice:string};
const categoryList=(type:'income'|'expense')=>type==='income'?incomeCategories:expenseCategories;
const validDate=(date:string)=>/^\d{4}-\d{2}-\d{2}$/.test(date)&&!Number.isNaN(Date.parse(`${date}T00:00:00`))&&new Date(`${date}T00:00:00`).toLocaleDateString('sv-SE')===date;

type ChartMonth={month:string;label:string;income:bigint;expense:bigint};
function AccountingBars({months,maximum,label}:{months:ChartMonth[];maximum:bigint;label:string}){
 const [tooltip,setTooltip]=useState<{month:ChartMonth;left:number;top:number}|null>(null);
 const visible=tooltip!==null;
 useEffect(()=>{
  if(!visible)return;
  const hide=()=>setTooltip(null);
  window.addEventListener('scroll',hide,true);
  window.addEventListener('resize',hide);
  return()=>{window.removeEventListener('scroll',hide,true);window.removeEventListener('resize',hide);};
 },[visible]);
 function show(month:ChartMonth,element:HTMLElement){
  const rect=element.getBoundingClientRect();
  const left=Math.max(8,Math.min(window.innerWidth-184,rect.left+(rect.width-176)/2));
  const top=Math.max(8,Math.min(window.innerHeight-88,rect.top+6));
  setTooltip({month,left,top});
 }
 return <>
  <div className="accounting-bars" role="group" aria-label={label}>
   {months.map(month=><div className="accounting-bar-month" key={month.month} tabIndex={0}
    aria-label={`${month.month} 收入 ${formatCents(month.income)}，支出 ${formatCents(month.expense)}`}
    onPointerEnter={event=>show(month,event.currentTarget)} onPointerLeave={()=>setTooltip(null)}
    onFocus={event=>show(month,event.currentTarget)} onBlur={()=>setTooltip(null)}
    onKeyDown={event=>{if(event.key==='Escape')setTooltip(null);}}>
    <div className="accounting-bar-pair" aria-hidden="true">
     <i className="income-bar" style={{height:`${Number(month.income*100n/maximum)}%`}}/>
     <i className="expense-bar" style={{height:`${Number(month.expense*100n/maximum)}%`}}/>
    </div>
    <small aria-hidden="true">{month.label}</small>
   </div>)}
  </div>
  {tooltip&&createPortal(<div className="accounting-chart-tooltip" aria-hidden="true" style={{left:tooltip.left,top:tooltip.top}}>
   <strong>{tooltip.month.month}</strong>
   <div><span>收入</span><b>{formatCents(tooltip.month.income)}</b></div>
   <div><span>支出</span><b>{formatCents(tooltip.month.expense)}</b></div>
  </div>,document.body)}
 </>;
}

export default function Accounting({syncVersion,onToast}:Props){
 const [period,setPeriod]=useState('month'),[kind,setKind]=useState('all'),[category,setCategory]=useState('all'),[start,setStart]=useState(today().slice(0,7)+'-01'),[end,setEnd]=useState(today());
 const [form,setForm]=useState<TxForm|null>(null),[editing,setEditing]=useState<LedgerTransaction|null>(null),[errors,setErrors]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [suggestion,setSuggestion]=useState<Suggestion|null>(null),[suggesting,setSuggesting]=useState(false);
 const suggestionVersion=useRef(0);
 const [pendingSave,setPendingSave]=useState(pendingAccountingRequest);
 async function retrySave(){setBusy(true);setError('');try{await retryAccountingRequest();setForm(null);refreshLedger();onToast('已确认上次账单保存结果');}catch(e){setError((e as Error).message);}finally{setBusy(false);setPendingSave(pendingAccountingRequest());}}
 const [budgetRevision,setBudgetRevision]=useState(0);
 const [checkHistory,setCheckHistory]=useState<Check[]>([]);
 const [check,setCheck]=useState<Check|null>(null),[checkBusy,setCheckBusy]=useState(false);
 useEffect(()=>{const refresh=()=>void contractGet('getAccountingChecks','/accounting/checks').then(r=>{setCheck(r.current);setCheckHistory(r.history);}).catch(e=>setError(e.message));refresh();const timer=window.setInterval(refresh,60000);return()=>clearInterval(timer);},[]);
 async function confirmCheck(){if(!check||checkBusy)return;setCheckBusy(true);try{await contractPost('postAccountingChecksConfirm','/accounting/checks/confirm',{day:check.day,confirmed:true});setCheck({...check,status:'completed'});setCheckHistory(old=>[{...check,status:'completed'},...old.filter(c=>c.day!==check.day)]);onToast('本次账单检查已确认');}catch(e){setError((e as Error).message);}finally{setCheckBusy(false);}}
 const [budgetDraft,setBudgetDraft]=useState(''),[budgetEditing,setBudgetEditing]=useState(false),[budgetBusy,setBudgetBusy]=useState(false);
 const [importMode,setImportMode]=useState<'automatic'|'manual'|null>(null),[rankMonth,setRankMonth]=useState(today().slice(0,7)),[chartYear,setChartYear]=useState(today().slice(0,4));
 const [rankingLimit,setRankingLimit]=useState(10);
 const monthChartViewport=useRef<HTMLDivElement>(null);
 const [search,setSearch]=useState(''),[limit,setLimit]=useState(50);
 const query=new URLSearchParams({period,kind,category,start,end,search,rankMonth,chartYear}).toString();
 const [view,setView]=useState<AccountingView|null>(null),[viewKey,setViewKey]=useState(''),[viewError,setViewError]=useState(''),[viewLoading,setViewLoading]=useState(true),[retry,setRetry]=useState(0);
 useEffect(()=>{const controller=new AbortController();setViewLoading(true);setViewError('');const timer=setTimeout(()=>{void contractGet('getAccountingView','/accounting/view?'+query,{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])}).then(data=>{if(controller.signal.aborted)return;setView(data);setViewKey(query);setViewLoading(false);}).catch(e=>{if(!controller.signal.aborted){setViewError(e.message);setViewLoading(false);}});},150);return()=>{clearTimeout(timer);controller.abort();};},[query,syncVersion,retry]);
 const refreshLedger=()=>setRetry(version=>version+1);
 const summaryReady=!!view&&!viewLoading&&!viewError&&viewKey===query;
 const filtered=view?.filtered||[],filteredIncome=BigInt(view?.filteredTotals.income||0),filteredExpense=BigInt(view?.filteredTotals.expense||0),monthIncome=BigInt(view?.monthTotals.income||0),monthExpense=BigInt(view?.monthTotals.expense||0),livingSpent=BigInt(view?.livingSpent||0),budgetRemaining=BigInt(view?.budgetRemaining||0),monthlySpend=BigInt(view?.monthlySpend||0);
 const pieData=(view?.categories||[]).map(c=>({...c,value:BigInt(c.value)})),rankCategories=pieData;
 let angle=0;const pieGradient=monthlySpend===0n?'conic-gradient(#e9e9df 0deg 360deg)':`conic-gradient(${pieData.map(item=>{const begin=angle;angle+=Number(item.value*36000n/monthlySpend)/100;return `${palette[item.i]} ${begin}deg ${angle}deg`;}).join(',')})`;
 const chartYears=view?.chartYears||[chartYear],monthOptions=view?.monthOptions||[rankMonth];
 const monthChart=(view?.monthChart||[]).map(m=>({...m,income:BigInt(m.income),expense:BigInt(m.expense)})),recentMonthChart=(view?.recentMonthChart||[]).map(m=>({...m,income:BigInt(m.income),expense:BigInt(m.expense)}));
 const maximum=monthChart.reduce((m,r)=>r.income>m?(r.income>r.expense?r.income:r.expense):r.expense>m?r.expense:m,1n),recentMaximum=recentMonthChart.reduce((m,r)=>r.income>m?(r.income>r.expense?r.income:r.expense):r.expense>m?r.expense:m,1n),ranking=view?.ranking||[];

 const classifier=view?.classifier;
 const classifierName=classifier==='jev'?'Jev':'AI';
 const activeSuggestion=suggestion&&form?.type===suggestion.type&&form.note.trim()===suggestion.note?suggestion:null;
 function resetSuggestion(){suggestionVersion.current++;setSuggestion(null);setSuggesting(false);}
 function beginCreate(){setEditing(null);setForm({type:'expense',amount:'',category:expenseCategories[0],date:today(),note:'',source:'manual'});setErrors({});setError('');resetSuggestion();}
 function beginEdit(tx:LedgerTransaction){setEditing(tx);setForm({type:tx.type,amount:(tx.amountCents/100).toFixed(2),category:tx.category,date:tx.date,note:tx.note,source:tx.source||'manual'});setErrors({});setError('');resetSuggestion();}
 async function suggestCategory(){
  if(!form?.note.trim()||suggesting)return;
  const input={type:form.type,note:form.note.trim()},version=++suggestionVersion.current;
  setSuggestion(null);setSuggesting(true);
  try{
   const result=await contractPost('postAccountingSuggestCategory','/accounting/suggest-category',input);
   if(suggestionVersion.current===version)setSuggestion({...input,...result});
  }catch(e){
   if(suggestionVersion.current===version)setSuggestion({...input,category:null,notice:(e as Error).message});
  }finally{
   if(suggestionVersion.current===version)setSuggesting(false);
  }
 }
 function changeType(type:'income'|'expense'){setForm(current=>current?{...current,type,category:categoryList(type)[0]}:current);setErrors(current=>({...current,category:''}));}
 async function submitForm(event:FormEvent){event.preventDefault();if(!form||busy)return;const next:Record<string,string>={};if(!/^\d+(?:\.\d{1,2})?$/.test(form.amount.trim())||Number(form.amount)<=0)next.amount='金额必须大于 0，最多保留两位小数。';if(!categoryList(form.type).includes(form.category))next.category='请选择有效分类。';if(!validDate(form.date))next.date='请选择有效日期。';if(form.note.length>1000)next.note='备注最多 1,000 字。';setErrors(next);if(Object.keys(next).length)return;setBusy(true);setError('');try{const body={type:form.type,amount:form.amount,category:form.category,date:form.date,note:form.note,source:form.source};if(editing)await accountingRequest('PATCH','/transactions/'+editing.id,{...body,revision:editing.revision});else await accountingRequest('POST','/transactions',body);setForm(null);refreshLedger();onToast(editing?'账单已更新':'账单已保存');}catch(e){setError((e as Error).message);}finally{setBusy(false);setPendingSave(pendingAccountingRequest());}}
 async function remove(tx:LedgerTransaction){if(!window.confirm(`确认删除这笔${tx.type==='income'?'收入':'支出'} ¥${(tx.amountCents/100).toFixed(2)} 吗？`))return;setError('');try{await del('/transactions/'+tx.id,tx.revision);refreshLedger();onToast('账单已删除');}catch(e){setError((e as Error).message);}}
 async function saveBudget(event:FormEvent){event.preventDefault();if(budgetBusy)return;setBudgetBusy(true);setError('');try{await patchApi('/accounting/budget',{amount:budgetDraft,revision:budgetRevision});refreshLedger();setBudgetEditing(false);onToast('生活费预算已更新');}catch(e){setError((e as Error).message);}finally{setBudgetBusy(false);}}

 return <section className="accounting-page">
  <header className="accounting-heading"><h1>记账</h1><div className="accounting-heading-actions"><button className="btn primary" onClick={beginCreate}><Plus size={17}/>记一笔</button></div></header>
  <section className="accounting-capture" aria-label="导入账单">
   <div className="accounting-capture-icon"><FileSpreadsheet size={23} aria-hidden="true"/></div>
   <div className="accounting-capture-copy"><h2>导入账单，一键分类计算</h2><p>微信、支付宝 Excel 明细和付款截图</p></div>
   <div className="accounting-capture-actions"><button className="btn primary" onClick={()=>setImportMode('automatic')}><Sparkles size={16}/>AI 一键记账</button><button className="btn secondary" onClick={()=>setImportMode('manual')}>导入账单 / 截图</button></div>
  </section>
  <ErrorBanner message={error}/>{pendingSave&&<div className="subtle-notice" role="status"><p>上一次账单保存尚未收到确认。请先重试确认结果，避免重复记账。</p><button className="btn secondary" disabled={busy} onClick={()=>void retrySave()}>重试确认上次保存</button></div>}
  {!summaryReady&&<div role="status">{viewError?<><ErrorBanner message={viewError}/><button className="btn secondary" onClick={()=>setRetry(n=>n+1)}>重试读取账本</button></>:<Spinner label="更新账本与统计"/>}</div>}
  <details><summary>已确认的账单检查</summary>{checkHistory.length?checkHistory.map(c=><p key={c.day}>{c.day} · {c.title} · 已确认</p>):<p>还没有确认记录。</p>}</details>
  {check&&<section className="accounting-reminder"><span>{check.day} · {check.title} · {check.status==='completed'?'已确认':'待确认'}</span>{check.status!=='completed'&&<button className="btn secondary" disabled={checkBusy} onClick={()=>void confirmCheck()}>我已核对本次账单</button>}</section>}
  <section hidden={!summaryReady} className="accounting-overview" aria-label="本月概况"><article className="accounting-hero-card income"><span>本月收入</span><strong>{formatCents(monthIncome)}</strong><small><ArrowDownLeft size={14}/>已记录的收入</small></article><article className="accounting-hero-card expense"><span>本月支出</span><strong>{formatCents(monthExpense)}</strong><small><ArrowUpRight size={14}/>已记录的支出</small></article><article className="accounting-budget-card"><div className="accounting-budget-top"><span><Utensils size={16}/>本月生活费剩余</span><button type="button" onClick={()=>{setBudgetRevision(view?.budgetRevision??0);setBudgetDraft((Number(view?.budgetCents??0)/100).toFixed(2));setBudgetEditing(value=>!value);}}>{budgetEditing?'取消':'调整预算'}</button></div><strong className={budgetRemaining<0n?'over-budget':''}>{formatCents(budgetRemaining)}</strong><div className="budget-progress"><span style={{width:`${Math.min(100,Number(livingSpent*10000n/BigInt(view?.budgetCents||1))/100)}%`}}/></div><small>预算 {formatCents(BigInt(view?.budgetCents||0))} · 仅统计美食、日用、花呗</small>{budgetEditing&&<form className="budget-edit" onSubmit={saveBudget}><label>每月生活费预算<input inputMode="decimal" value={budgetDraft} onChange={e=>setBudgetDraft(e.target.value)} aria-label="每月生活费预算"/></label><button className="btn primary small" disabled={budgetBusy}>{budgetBusy?<Spinner label="保存中"/>:<><Save size={14}/>保存</>}</button></form>}</article></section>
  <section className="accounting-filter-panel"><div className="accounting-filter-title"><Filter size={16}/><strong>账单筛选与统计</strong></div><div className="accounting-filter-controls"><label>日期范围<select value={period} onChange={e=>setPeriod(e.target.value)}><option value="all">全部日期</option><option value="today">今天</option><option value="week">本周</option><option value="month">本月</option><option value="custom">自定义</option></select></label>{period==='custom'&&<><label>从<input type="date" value={start} onChange={e=>setStart(e.target.value)}/></label><label>至<input type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label></>}<label>收支类型<select value={kind} onChange={e=>{setKind(e.target.value);setCategory('all');}}><option value="all">全部类型</option><option value="expense">支出</option><option value="income">收入</option></select></label><label>分类<select value={category} onChange={e=>setCategory(e.target.value)}><option value="all">全部分类</option>{(kind==='income'?incomeCategories:kind==='expense'?expenseCategories:[...expenseCategories,...incomeCategories]).map(item=><option key={item}>{item}</option>)}</select></label><label className="accounting-search"><Search size={15}/><input placeholder="搜索备注或分类" value={search} onChange={e=>{setSearch(e.target.value);setLimit(50);}}/><button type="button" aria-label="清空搜索" onClick={()=>setSearch('')}><X size={13}/></button></label></div><div hidden={!summaryReady} className="accounting-filter-stats"><span>收入 <strong className="money-income">{formatCents(filteredIncome)}</strong></span><span>支出 <strong className="money-expense">{formatCents(filteredExpense)}</strong></span><span>收支差额 <strong className={filteredIncome-filteredExpense<0n?'money-expense':''}>{formatCents(filteredIncome-filteredExpense)}</strong></span><span className="filter-result-count">{filtered.length} 笔账单</span></div></section>
  <section hidden={!summaryReady} className="accounting-chart-grid"><article className="accounting-chart-card"><header><div><h2>{rankMonth} 支出分类</h2></div><label className="accounting-month-select"><span>统计月份</span><select aria-label="统计图表月份" value={rankMonth} onChange={e=>{setRankMonth(e.target.value);setRankingLimit(10);}}>{monthOptions.map(month=><option key={month}>{month}</option>)}</select></label><span className="chart-total">{formatCents(monthlySpend)}</span></header>{pieData.length?<div className="accounting-pie-layout"><div className="accounting-pie" style={{background:pieGradient}} role="img" aria-label={`${rankMonth} 支出分类占比饼图`}><span>支出<small>{pieData.length} 类</small></span></div><div className="accounting-legend">{pieData.map(item=><div key={item.name}><i style={{background:palette[item.i]}}/><span>{item.name}</span><strong>{formatCents(item.value)}</strong></div>)}</div></div>:<p className="accounting-chart-empty">{rankMonth} 还没有支出记录。</p>}</article><article className="accounting-chart-card monthly-chart desktop-month-chart"><header><div><h2>每月收支</h2></div><label className="accounting-month-select"><span>年度</span><select aria-label="收支统计年份" value={chartYear} onChange={e=>setChartYear(e.target.value)}>{chartYears.map(year=><option key={year}>{year}</option>)}</select></label><div className="month-chart-controls"><button type="button" aria-label="向左查看月份" onClick={()=>monthChartViewport.current?.scrollBy({left:-240,behavior:'smooth'})}><ChevronLeft size={16}/></button><button type="button" aria-label="向右查看月份" onClick={()=>monthChartViewport.current?.scrollBy({left:240,behavior:'smooth'})}><ChevronRight size={16}/></button></div></header><div className="chart-legend"><span><i className="income-dot"/>收入</span><span><i className="expense-dot"/>支出</span></div><div className="accounting-bars-viewport" ref={monthChartViewport} tabIndex={0} aria-label={`${chartYear} 年每月收支，可左右滚动查看全年`}><AccountingBars months={monthChart} maximum={maximum} label={`${chartYear} 年每月收支图表`}/></div></article><article className="accounting-chart-card monthly-chart mobile-month-chart"><header><div><h2>每月收支</h2></div><div className="chart-legend"><span><i className="income-dot"/>收入</span><span><i className="expense-dot"/>支出</span></div></header><AccountingBars months={recentMonthChart} maximum={recentMaximum} label="近六个月收入与支出柱状图"/></article></section>
  <section hidden={!summaryReady} className="accounting-ranking-grid"><article className="accounting-ranking-card"><header><div><h2>单笔消费排名</h2></div><span className="chart-count">{rankMonth}</span></header>{ranking.length?<><p className="field-help" role="status">按金额从高到低，已显示 {Math.min(rankingLimit,ranking.length)} / {ranking.length} 笔</p><ol>{ranking.slice(0,rankingLimit).map((tx,index)=><li key={tx.id}><span className="ranking-number">{String(index+1).padStart(2,'0')}</span><span className="ranking-description"><strong>{tx.note||tx.category}</strong><small>{tx.date} · {tx.category}</small></span><b>{formatCents(tx.amountCents)}</b></li>)}</ol>{rankingLimit<ranking.length&&<button className="btn secondary accounting-more" onClick={()=>setRankingLimit(value=>value+10)}>继续查看消费排名</button>}</>:<p className="accounting-chart-empty">{rankMonth} 还没有支出。</p>}</article><article className="accounting-ranking-card"><header><div><h2>消费类型排名</h2></div><span className="chart-count">{rankCategories.length} 个分类</span></header>{rankCategories.length?<ol>{rankCategories.map((item,index)=><li key={item.name}><span className="ranking-number">{String(index+1).padStart(2,'0')}</span><span className="ranking-description"><strong>{item.name}</strong><small><i style={{width:`${Number(item.value*100n/(rankCategories[0].value||1n))}%`,background:palette[item.i]}}/></small></span><b>{formatCents(item.value)}</b></li>)}</ol>:<p className="accounting-chart-empty">{rankMonth} 还没有支出。</p>}</article></section>
  <section hidden={!summaryReady} className="accounting-ledger"><header><div><h2>账单明细</h2></div><span>{filtered.length} 笔 · 按日期倒序</span></header>{filtered.length?<><div className="accounting-table-wrap"><table><thead><tr><th>日期</th><th>类型</th><th>分类</th><th>备注</th><th className="amount-cell">金额</th><th aria-label="操作"/></tr></thead><tbody>{filtered.slice(0,limit).map(tx=><tr key={tx.id}><td data-label="日期">{tx.date}</td><td data-label="类型"><span className={`ledger-type ${tx.type}`}>{tx.type==='income'?<ArrowDownLeft size={13}/>:<ArrowUpRight size={13}/>} {tx.type==='income'?'收入':'支出'}</span></td><td data-label="分类"><span className="ledger-category">{tx.category}</span></td><td data-label="备注" className="ledger-note"><span>{tx.note||'—'}</span>{tx.source==='wechat'&&<small>微信导入</small>}{tx.source==='alipay'&&<small>支付宝导入</small>}{tx.source==='ocr'&&<small>截图识别</small>}{tx.importBatchId&&<a href={`${API_BASE}/accounting/imports/${encodeURIComponent(tx.importBatchId)}/original`}>查看原账单</a>}</td><td data-label="金额" className={`amount-cell ${tx.type==='income'?'money-income':'money-expense'}`}>{tx.type==='income'?'+':'−'}{formatCents(tx.amountCents)}</td><td data-label="操作" className="ledger-actions"><button aria-label={`编辑账单 ${tx.date} ${tx.category}`} onClick={()=>beginEdit(tx)}><Edit3 size={15}/></button><button aria-label={`删除账单 ${tx.date} ${tx.category}`} onClick={()=>void remove(tx)}><Trash2 size={15}/></button></td></tr>)}</tbody></table></div>{filtered.length>limit&&<button className="btn secondary accounting-more" onClick={()=>setLimit(value=>value+50)}><ChevronDown size={16}/>继续加载账单</button>}</>:<Empty icon={<Receipt size={28}/>} title={(view?.transactionCount??filtered.length)?'没有符合条件的账单':'还没有账单记录'} description={(view?.transactionCount??filtered.length)?'调整筛选条件，或清除搜索内容。':'可以手动记一笔，也可以导入与核对账单后逐笔核对。'} action={<button className="btn primary" onClick={beginCreate}><Plus size={16}/>记下第一笔</button>}/>}</section>
  {form&&<Modal title={editing?'编辑账单':'新增账单'} className="accounting-dialog" closeDisabled={busy} onClose={()=>{if(!busy){setForm(null);resetSuggestion();}}}>
   <form className="accounting-form" onSubmit={submitForm} noValidate>
    <ErrorBanner message={error}/>{pendingSave&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>void retrySave()}>重试确认上次保存</button>}
    <fieldset className="accounting-type-switch"><legend>收支类型</legend><button type="button" aria-pressed={form.type==='expense'} className={form.type==='expense'?'active expense':''} onClick={()=>changeType('expense')}><ArrowUpRight size={16}/>支出</button><button type="button" aria-pressed={form.type==='income'} className={form.type==='income'?'active income':''} onClick={()=>changeType('income')}><ArrowDownLeft size={16}/>收入</button></fieldset>
    <label className="accounting-amount-field">金额<input autoFocus inputMode="decimal" placeholder="0.00" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})} aria-invalid={!!errors.amount}/><span>¥</span>{errors.amount&&<small>{errors.amount}</small>}</label>
    <label>备注<textarea rows={2} maxLength={1000} placeholder="例如：午餐、地铁或工资（可选）" value={form.note} onChange={e=>setForm({...form,note:e.target.value})}/>{errors.note&&<small>{errors.note}</small>}</label>
    <div className="accounting-entry-fields">
     <label>分类<select value={form.category} onChange={e=>setForm({...form,category:e.target.value})}>{categoryList(form.type).map(item=><option key={item}>{item}</option>)}</select>{errors.category&&<small>{errors.category}</small>}</label>
     <label>发生日期<input type="date" value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/>{errors.date&&<small>{errors.date}</small>}</label>
    </div>
    {classifier&&classifier!=='manual'&&<div className="accounting-suggestion">
     <button type="button" className="btn secondary" disabled={!form.note.trim()||suggesting||busy} onClick={()=>void suggestCategory()}>{suggesting?<Spinner label="分类中"/>:<><Sparkles size={15}/>{classifierName} 建议分类</>}</button>
     {activeSuggestion?.category?<button type="button" className="btn secondary" disabled={busy} onClick={()=>{setForm({...form,category:activeSuggestion.category||form.category});setSuggestion(null);}}><Check size={15}/>应用「{activeSuggestion.category}」</button>:activeSuggestion?.notice&&<p role="status">{activeSuggestion.notice}</p>}
    </div>}
    <footer><span>保存后会立即更新列表与统计</span><button type="submit" className="btn primary" disabled={busy}>{busy?<Spinner label="保存中"/>:<><Save size={15}/>保存账单</>}</button></footer>
   </form>
  </Modal>}
  {importMode&&<AccountingImports classifier={classifier} automatic={importMode==='automatic'} onManualReview={()=>setImportMode('manual')} onClose={()=>setImportMode(null)} onRefresh={()=>{refreshLedger();setPeriod('all');setKind('all');setCategory('all');setSearch('');setLimit(50);}} onToast={onToast}/>}
 </section>;
}
