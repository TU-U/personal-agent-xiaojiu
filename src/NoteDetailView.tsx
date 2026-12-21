import {useEffect,useRef,useState} from 'react';
import {Copy,Download,Files,FileText,Flag,Link2,MoreHorizontal,Pencil,Pin,Scissors,Sparkles,Trash2} from 'lucide-react';
import {fileUrl,readableDate} from './api';
import {ErrorBanner,Markdown,Spinner,TypeIcon,typeName} from './components';
import ClassificationStatus from './ClassificationStatus';
import DiscussSource from './DiscussSource';
import ProcessingStatus from './ProcessingStatus';
import TranscriptPanel from './TranscriptPanel';
import type {Attachment,Note} from './types';

type Props={
 note:Note;busy:boolean;error:string;markdownPreview:boolean;
 onPreviewChange:(preview:boolean)=>void;onUpdated:(note:Note)=>void;onBusyChange:(busy:boolean)=>void;
 onCopyImage:(attachment:Attachment,cut?:boolean)=>Promise<void>;
 onEdit:()=>void;onOrganize:()=>void;onSummarize:()=>Promise<void>;onMakeEvent:()=>Promise<void>;
 onPin:()=>Promise<void>;onMemory:()=>Promise<void>;onDelete:()=>void;onDiscuss:()=>void;
};

export default function NoteDetailView({note,busy,error,markdownPreview,onPreviewChange,onUpdated,onBusyChange,onCopyImage,onEdit,onOrganize,onSummarize,onMakeEvent,onPin,onMemory,onDelete,onDiscuss}:Props){
 const [moreOpen,setMoreOpen]=useState(false);
 const more=useRef<HTMLDivElement>(null),moreButton=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
  if(!moreOpen)return;
  const outside=(event:PointerEvent)=>{if(!more.current?.contains(event.target as Node))setMoreOpen(false);};
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setMoreOpen(false);moreButton.current?.focus();}};
  document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape,true);
  return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape,true);};
 },[moreOpen]);

 return <>
  <div className="reader-scroll-area">
   <header className="reader-heading">
    <h1 className="detail-title">{note.title}</h1>
    <div className="detail-meta"><span className={'type-label '+note.type}><TypeIcon type={note.type}/>{typeName(note.type)}</span><time dateTime={note.createdAt}>{readableDate(note.createdAt,true)}</time>{note.sample&&<span className="sample-badge">示例</span>}</div>

   {(note.project||note.tags.length>0)&&<section className="reader-labels" aria-label="项目与标签">
     {note.project&&<div><span className="project-pill">{note.project}</span></div>}
     {note.tags.length>0&&<div><div className="detail-tags">{note.tags.map(tag=><span className="tag" key={tag}>#{tag}</span>)}</div></div>}
   </section>}
   </header>

   <section className="reader-body" aria-label="记录正文">
    <div className="reader-section-heading"><div className="note-view-switch" role="group" aria-label="正文显示方式"><button type="button" className={!markdownPreview?'active':''} aria-pressed={!markdownPreview} onClick={()=>onPreviewChange(false)}>原文排版</button><button type="button" className={markdownPreview?'active':''} aria-pressed={markdownPreview} onClick={()=>onPreviewChange(true)}>Markdown 预览</button></div></div>
    <div className="reader-text-surface">{markdownPreview?<Markdown showImages>{note.content||'还没有文字描述，点击编辑补充内容。'}</Markdown>:<div className="note-original">{note.content||'还没有文字描述，点击编辑补充内容。'}</div>}</div>
   </section>

   {note.attachments.length>0&&<section className="reader-files" aria-label="记录附件">
    <div className="reader-section-heading"><h3>图片与附件</h3><span>{note.attachments.length} 个附件</span></div>
    <div className={'reader-attachments'+(note.attachments.length===1?' single':'')}>{note.attachments.map(attachment=><div key={attachment.id} className="attachment">
     {attachment.mime.startsWith('image/')?<><img src={fileUrl(note.id,attachment.id)} alt={attachment.name}/><div className="attachment-image-actions"><button type="button" className="btn secondary small" onClick={()=>void onCopyImage(attachment)} disabled={busy}><Copy size={15} aria-hidden="true"/>复制图片</button><button type="button" className="btn secondary small" onClick={()=>void onCopyImage(attachment,true)} disabled={busy}><Scissors size={15} aria-hidden="true"/>剪切图片</button></div></>:attachment.mime.startsWith('audio/')?<audio controls src={fileUrl(note.id,attachment.id)} preload="metadata"/>:null}
     <a className="file-download" href={fileUrl(note.id,attachment.id)+'?download=1'} download><FileText size={18} aria-hidden="true"/><span>{attachment.name}<small>{(attachment.size/1024).toFixed(1)} KB · 原始文件</small></span><Download size={18} aria-hidden="true"/></a>
    </div>)}</div>
   </section>}

   {note.attachments.some(attachment=>attachment.mime.startsWith('audio/'))&&<TranscriptPanel note={note} onUpdated={onUpdated}/>}
   {note.attachments.some(attachment=>/\.(pdf|docx)$/i.test(attachment.name))&&<ProcessingStatus note={note} onUpdated={onUpdated}/>}
   {note.sourcePath&&<div className="note-source-path"><strong>电脑来源</strong><code>{note.sourcePath}</code><small>拾光保存的是导入时的副本；电脑原文件之后的改动不会自动同步。</small></div>}
   {note.notice&&<div className="subtle-notice">{note.notice}</div>}
   {note.summaryMode==='ai'&&<section className="note-summary"><strong>AI 内容归纳 · 请核对原件</strong><p>{note.summary}</p>{note.summaryInputs&&<details><summary>本次归纳读取范围</summary><p>记录版本 {note.summaryInputs.sourceRevision} · 正文/转写 {note.summaryInputs.textCharacters} 字符 · 图片 {note.summaryInputs.imageIds.length} 张</p>{note.summaryInputs.imageNames.length>0&&<ul>{note.summaryInputs.imageNames.map((name,index)=><li key={index}>{name}</li>)}</ul>}<p>音频使用已有转写；文档使用已有解析正文，不代表重新读取非图片原件。</p></details>}</section>}
  </div>

  {error&&<div className="reader-feedback"><ErrorBanner message={error}/></div>}
  <footer className="detail-actions reader-actions">
   <div className="reader-secondary-actions">
    <DiscussSource id={note.id} kind="note" onOpened={onDiscuss} showIcon/>
    <ClassificationStatus note={note} onUpdated={onUpdated} busy={busy} onBusyChange={onBusyChange}/>
    <div className="reader-more" ref={more} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setMoreOpen(false);}}>
     <button ref={moreButton} type="button" className="btn secondary reader-more-trigger" aria-expanded={moreOpen} aria-label="更多记录操作" title="更多记录操作" onClick={()=>setMoreOpen(open=>!open)}><MoreHorizontal size={21} aria-hidden="true"/></button>
     {moreOpen&&<div className="reader-more-menu" role="group" aria-label="记录更多操作">
      <button type="button" onClick={()=>{setMoreOpen(false);moreButton.current?.focus();void onPin();}} aria-label={note.pinned?'取消置顶':'置顶记录'} aria-pressed={note.pinned} disabled={busy}><Pin size={17} aria-hidden="true"/>{note.pinned?'取消置顶':'置顶记录'}</button>
      <button type="button" onClick={()=>void onSummarize()} disabled={busy}>{busy?<Spinner label="归纳中"/>:<><Sparkles size={17} aria-hidden="true"/>AI 归纳</>}</button>
      <button type="button" onClick={onOrganize} disabled={busy||!!note.referenceIssue}><Files size={17} aria-hidden="true"/>整理记录</button>
      <button type="button" onClick={()=>void onMakeEvent()} disabled={busy}><Flag size={17} aria-hidden="true"/>记为要事</button>
      <button type="button" onClick={()=>void onMemory()} disabled={busy||!note.content.trim()}><Link2 size={17} aria-hidden="true"/>提为候选记忆</button>
      <button type="button" className="reader-delete" onClick={()=>{setMoreOpen(false);onDelete();}} disabled={busy} aria-label="删除记录"><Trash2 size={17} aria-hidden="true"/>删除记录</button>
     </div>}
    </div>
   </div>
   <button type="button" className="btn primary reader-edit" onClick={onEdit} disabled={busy}><Pencil size={16} aria-hidden="true"/>编辑</button>
  </footer>
 </>;
}
