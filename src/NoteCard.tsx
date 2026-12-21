import {FolderOpen,Images,Pin} from 'lucide-react';
import {fileUrl,readableDate} from './api';
import {TypeIcon,typeName} from './components';
import type {Note} from './types';
import './NoteCard.css';

interface NoteCardProps {
  note: Note;
  onOpen: (note: Note) => void;
  onSelectTag: (tag: string) => void;
  onSelectProject: (project: string) => void;
}

export default function NoteCard({note,onOpen,onSelectTag,onSelectProject}:NoteCardProps) {
  const images=note.attachments.filter(attachment=>attachment.mime.startsWith('image/'));
  const cover=images[0];
  const preview=(note.content||note.notice||note.summary)?.replace(/^ {0,3}#{1,6}[\t ]+/gm,'').trim();

  return <article className={`note-card record-card ${note.type}${cover?' has-image':''}${note.pinned?' pinned':''}`}>
    <button type="button" className="note-card-body" aria-label={`查看记录：${note.title}`} onClick={()=>onOpen(note)}>
      <div className={`record-card-content${cover?' has-cover':''}`}>
        <div className="record-card-copy">
          <h2>{note.title}</h2>
          {preview&&<p className="record-preview">{preview}</p>}
        </div>
        {cover&&<div className="record-card-media">
          <img className="card-image" src={fileUrl(note.id,cover.id)} alt={`${note.title}的图片预览`} loading="lazy"/>
          {images.length>1&&<span className="record-image-count"><Images size={13} aria-hidden="true"/>{images.length} 张</span>}
        </div>}
      </div>
      <div className="note-card-meta">
        <span className="record-kind"><span className="record-kind-icon" aria-hidden="true"><TypeIcon type={note.type} size={17}/></span>{typeName(note.type)}</span>
        <span className="record-status">
          {note.sample&&<span className="sample-badge">示例</span>}
          {note.pinned&&<span className="record-pin"><Pin size={13} aria-hidden="true"/>置顶</span>}
        </span>
      </div>
    </button>
    {note.tags.length>0&&<div className="note-card-tags">{note.tags.slice(0,3).map(tag=><button type="button" key={tag} title={`筛选标签：${tag}`} onClick={()=>onSelectTag(tag)}><span aria-hidden="true">#</span><span>{tag}</span></button>)}</div>}
    <footer>
      <time dateTime={note.createdAt} title={new Date(note.createdAt).toLocaleString('zh-CN')}>{readableDate(note.createdAt)}</time>
      {note.project&&<button type="button" className="record-project" title={`查看项目：${note.project}`} onClick={()=>onSelectProject(note.project)}><FolderOpen size={14} aria-hidden="true"/><span>{note.project}</span></button>}
    </footer>
  </article>;
}
