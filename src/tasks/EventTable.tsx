import {CalendarClock,Check,ChevronRight,Image as ImageIcon,Link2,Pencil,Sparkles,Trash2} from 'lucide-react';
import {API_BASE} from '../api';
import DiscussSource from '../DiscussSource';
import {PetSourcePrompt} from '../PetReminderContext';
import type {Attachment,Bootstrap,EventRecord,Note} from '../types';
import EventChecks from './EventChecks';
import './TrackingTable.css';
import './EventTable.css';

export function EventImages({images,url}:{images:Attachment[];url:(image:Attachment)=>string}){
 return images.length?<div className="event-images">{images.map(image=><a key={image.id} href={url(image)} target="_blank" rel="noopener noreferrer" aria-label={'查看图片：'+image.name}><img src={url(image)} alt={image.name} loading="lazy"/><span>{image.name}</span></a>)}</div>:null;
}

type Props={events:EventRecord[];data:Bootstrap;expandedId:string;busy:boolean;onToggle:(id:string)=>void;onEdit:(event:EventRecord)=>void;onReview:(event:EventRecord)=>Promise<void>;onConfirm:(event:EventRecord)=>Promise<void>;onRemove:(event:EventRecord)=>Promise<void>;onRefresh:()=>Promise<void>;onOpenNote:(note:Note)=>void};
export default function EventTable({events,data,expandedId,busy,onToggle,onEdit,onReview,onConfirm,onRemove,onRefresh,onOpenNote}:Props){
 return <div className="tracking-table-frame event-table-frame"><div className="tracking-table-scroll event-table-scroll" role="region" aria-label="要事表格" tabIndex={0}>
  <table className="tracking-table event-table" aria-label="要事跟进列表">
   <colgroup><col className="event-col-title"/><col className="event-col-type"/><col className="event-col-priority"/><col className="event-col-status"/><col className="event-col-date"/><col className="event-col-actions"/></colgroup>
   <thead><tr><th scope="col">要事</th><th scope="col">类型</th><th scope="col">等级</th><th scope="col">状态</th><th scope="col">检查时间</th><th scope="col">操作</th></tr></thead>
   {events.map(event=>{
    const ended=event.lifecycleStatus==='ended'||event.status==='ended';
    const due=!ended&&event.status==='open'&&!!event.dueAt&&Date.parse(event.dueAt)<=Date.now();
    const expanded=expandedId===event.id,source=data.notes.find(note=>note.id===event.sourceNoteId);
    const state=ended?'已结束':event.status==='confirmed'?'本次已确认':due?'待你确认':event.dueAt?'等待检查':'未设提醒';
    const date=event.dueAt?new Date(event.dueAt):null;
    return <tbody key={event.id} className={expanded?'expanded':''}>
     <tr id={'event-'+event.id} tabIndex={-1} className={'event-table-row'+(due?' due':'')}>
      <th scope="row" className="event-title-cell"><button type="button" className="event-title-button" onClick={()=>onToggle(event.id)} aria-expanded={expanded} aria-controls={'event-details-'+event.id}><ChevronRight size={17} aria-hidden="true"/><span>{event.title}</span></button>
       {event.summary&&<p className="event-row-summary">{event.summary}</p>}
       {(event.project||event.tags.length||event.images?.length)?<div className="event-row-meta">{event.project&&<span className="event-row-project">{event.project}</span>}{event.tags.slice(0,2).map(tag=><span key={tag}>#{tag}</span>)}{event.tags.length>2&&<span>+{event.tags.length-2} 标签</span>}{!!event.images?.length&&<span><ImageIcon size={13} aria-hidden="true"/>{event.images.length} 张图片</span>}</div>:null}
      </th>
      <td className="event-type-cell">{event.eventType==='long_term'?'长期':event.eventType==='one_off'?'一次性':'待选择'}</td>
      <td><span className={'event-table-priority '+event.priority}>{event.priority==='high'?'高等级':'普通'}</span></td>
      <td><span className={'event-table-state '+(ended?'ended':due?'due':event.status==='confirmed'?'confirmed':'')}>{state}</span>{event.status==='confirmed'&&!ended&&<small className="event-state-note">要事仍在进行</small>}</td>
      <td className="event-date-cell">{date?<time dateTime={event.dueAt}><span>{date.toLocaleDateString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit'})}</span><small>{date.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})}</small></time>:<span className="event-date-empty">—</span>}</td>
      <td><div className="event-row-actions"><button type="button" className={'event-row-detail-button'+(due?' needs-action':'')} onClick={()=>onToggle(event.id)} aria-expanded={expanded} aria-controls={'event-details-'+event.id}>{expanded?'收起':due?'查看 / 处理':'详情'}</button><button type="button" className="event-row-edit-button" onClick={()=>onEdit(event)}><Pencil size={14} aria-hidden="true"/>编辑</button></div></td>
     </tr>
     <tr id={'event-details-'+event.id} className="event-detail-row" hidden={!expanded}><td colSpan={6}>{expanded&&<section className="event-table-detail" aria-label={'要事详情：'+event.title}>
      <PetSourcePrompt kind="event" id={event.id}/>
      <div className="event-detail-table-frame"><table className="event-detail-table" aria-label={'要事详细信息：'+event.title}>
       <colgroup><col className="event-detail-label-col"/><col/></colgroup><tbody>
        <tr><th scope="row">要事内容</th><td><p className="event-full-summary">{event.summary||'暂无摘要'}</p></td></tr>
        {!!event.images?.length&&<tr><th scope="row">图片附件</th><td className="event-detail-images"><EventImages images={event.images} url={image=>`${API_BASE}/events/${event.id}/image/${image.id}`}/></td></tr>}
        {event.occurredAt&&<tr><th scope="row">发生日期</th><td>{event.occurredAt}</td></tr>}
        {event.project&&<tr><th scope="row">所属项目</th><td>{event.project}</td></tr>}
        {!!event.tags.length&&<tr><th scope="row">标签</th><td><div className="event-detail-tags">{event.tags.map(tag=><span key={tag}>#{tag}</span>)}</div></td></tr>}
        {!!event.relatedEventIds?.length&&<tr><th scope="row">相关要事</th><td>{event.relatedEventIds.map(id=>data.events.find(item=>item.id===id)?.title).filter(Boolean).join('、')||'关联要事已不可用'}</td></tr>}
        {due&&event.priority==='high'&&<tr className="event-detail-review-row"><th scope="row">到点复核</th><td><div className="event-review"><strong><CalendarClock size={16} aria-hidden="true"/>{event.reviewStale?'旧建议依据已变化，需重新复核':'到点复核建议 · 由你决定'}</strong><p>{event.reviewText||event.reviewNotice||event.reviewJob?.error||(event.reviewJob?.state==='running'?'正在复核，结果会自动更新。':'正在等待后台复核；约定和输入已保存，完成后可确认提醒。')}</p>{event.reviewSnapshot&&<details><summary>本次复核依据</summary><p>生成于 {new Date(event.reviewSnapshot.createdAt).toLocaleString('zh-CN')}</p>{event.reviewSnapshot.sources.map((item,i)=><p key={item.kind+item.id+i}>{item.title} · {item.issue||(item.missing?'来源缺失':'版本 '+item.revision)}</p>)}<p>图片仅采用已有文字解释，本次未直接识图。</p></details>}</div></td></tr>}
        <tr className="event-detail-action-row"><th scope="row">操作</th><td><div className="event-detail-actions"><div className="event-actions-secondary">
         {source&&<button type="button" className="btn secondary event-source-link" title={source.title} onClick={()=>onOpenNote(source)}><Link2 size={14} aria-hidden="true"/>查看来源</button>}
         <DiscussSource id={event.id} kind="event" showIcon/><EventChecks event={event} onRefresh={onRefresh}/></div><div className="event-actions-primary">
       {due&&<button className="btn secondary small" onClick={()=>onEdit(event)}><Pencil size={15} aria-hidden="true"/>稍后确认 / 编辑</button>}
       {due&&event.priority==='high'&&<button className="btn secondary small" disabled={busy} onClick={()=>void onReview(event)}><Sparkles size={15} aria-hidden="true"/>{event.reviewedDueAt===event.dueAt?'重新复核':'立即复核'}</button>}
       {due&&<button className="btn primary small" disabled={busy||(event.priority==='high'&&(event.reviewedDueAt!==event.dueAt||event.reviewStale))} onClick={()=>void onConfirm(event)}><Check size={15} aria-hidden="true"/>确认提醒</button>}
       <span className="event-delete-action"><button className="icon-btn danger" title="删除要事" aria-label={'删除要事：'+event.title} onClick={()=>void onRemove(event)}><Trash2 size={16} aria-hidden="true"/></button></span>
      </div></div></td></tr>
       </tbody></table></div>
     </section>}</td></tr>
    </tbody>;
   })}
  </table>
 </div></div>;
}
