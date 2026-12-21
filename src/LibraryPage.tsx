import {useEffect,useRef,useState} from 'react';
import {Search,Plus,ChevronDown,Upload,Mic,X,FolderOpen,SlidersHorizontal,MoreHorizontal,Command,LibraryBig,ArrowDown,Files} from 'lucide-react';
import {contractGet} from './api';
import {Empty,Spinner} from './components';
import type {Bootstrap,Note} from './types';
import type {useProjectNavigation} from './useProjectNavigation';
import {matchesProjectEntry,projectLabelKey} from './projectNavigation';
import {HomeEventPrompts} from './PetReminderContext';
import TodayTasks from './tasks/TodayTasks';
import TodoPanel from './TodoPanel';
import NoteCard from './NoteCard';
import './LibraryPage.css';

export function useLibraryBrowse(cursor:number|undefined){
 const searchInput=useRef<HTMLInputElement>(null);
 const [query,setQueryValue]=useState(''), [type,setType]=useState(''), [project,setProject]=useState(''), [tag,setTag]=useState(''), [layout,setLayout]=useState('list'), [limit,setLimit]=useState(12), [sort,setSort]=useState('newest');
 const [attempt,setAttempt]=useState(0);
 const [result,setResult]=useState<{key:string;notes:Note[];error?:string}|null>(null);
 const term=query.trim();
 const key=JSON.stringify([term,cursor,attempt]);
 const current=result?.key===key?result:null;
 useEffect(()=>{
  if(!term)return;
  const controller=new AbortController();
  const timer=setTimeout(()=>{
   void contractGet('getSearch','/search?q='+encodeURIComponent(term),{signal:controller.signal})
    .then(response=>{if(!controller.signal.aborted)setResult({key,notes:response.notes});})
    .catch(error=>{if(!controller.signal.aborted)setResult({key,notes:[],error:error.message});});
  },200);
  return()=>{clearTimeout(timer);controller.abort();};
 },[term,key]);
 function setQuery(value:string){
  if(value.trim()!==term)setResult(null);
  setQueryValue(value);
 }
 function selectProject(name:string){
  setProject(name);setTag('');setType('');setQuery('');setLimit(12);
 }
 return {searchInput,query,setQuery,searchResults:term?current?.notes:undefined,searchBusy:!!term&&!current,searchError:term?current?.error:undefined,
  retrySearch:()=>setAttempt(value=>value+1),type,setType,project,setProject,tag,setTag,layout,setLayout,limit,setLimit,sort,setSort,selectProject};
}

type LibraryProps={
 browse:ReturnType<typeof useLibraryBrowse>;
 data:Bootstrap;
 navigation:ReturnType<typeof useProjectNavigation>;
 onNew:()=>void;
 onOrganize:()=>void;
 onOpenProject:(id:string)=>void;
 onOpen:(note:Note)=>void;
 onRecord:()=>void;
 onUpload:()=>void;
 uploading:boolean;
 onOpenLibrary:()=>void;
 onOpenComputer:()=>void;
 onRefresh:()=>Promise<void>;
 onToast:(message:string)=>void;
};
export default function LibraryPage({browse,data,navigation,onNew,onOrganize,onOpenProject,onOpen,onRecord,onUpload,uploading,onOpenLibrary,onOpenComputer,onRefresh,onToast}:LibraryProps){
 const {searchInput,query,setQuery,searchResults,searchBusy,searchError,retrySearch,type,setType,project,setProject,tag,setTag,layout,setLayout,limit,setLimit,sort,setSort}=browse;
 const selectedProject=navigation.entries.find(entry=>entry.key===projectLabelKey(project));
 const tags=[...new Set(data.notes.flatMap(n=>n.tags))];
 let notes=(searchResults??data.notes).filter(n=>(!type||n.type===type)&&(!project||(selectedProject?matchesProjectEntry(n,selectedProject,navigation.categories):n.project===project))&&(!tag||n.tags.includes(tag)));
 if(!query.trim())notes=[...notes].sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||(sort==='oldest'?a.createdAt.localeCompare(b.createdAt):b.createdAt.localeCompare(a.createdAt)));
 const today=useRef<HTMLElement>(null);
 const filtered=!!(query||type||project||tag);
 function clearFilters(){
  setProject('');setTag('');setQuery('');setType('');setLimit(12);
 }
 return <div className="records-workspace">
  <section className="records-main" aria-label="记录">
   <header className="records-header">
    <h1>{project||'记录'}</h1>
    <button type="button" className="btn text records-organize" onClick={onOrganize} disabled={!data.notes.length}><Files size={17}/>整理记录</button>
   </header>
   <div className="records-capture" role="group" aria-label="快速记录">
    <div className="records-header-actions">
     <button type="button" className="btn primary records-new-note" onClick={onNew}><Plus size={17}/>记一条</button>
     <button type="button" className="btn secondary" aria-label="导入文件" title="导入文件" onClick={onUpload} disabled={uploading}><Upload size={17}/>导入文件</button>
     <button type="button" className="btn secondary" aria-label="语音记录" title="语音记录" onClick={onRecord}><Mic size={17}/>语音记录</button>
    </div>
     <details className="records-more" onKeyDown={event=>{
      if(event.key!=='Escape'||!event.currentTarget.open)return;
      event.currentTarget.open=false;
      event.currentTarget.querySelector('summary')?.focus();
      event.stopPropagation();
     }}>
      <summary className="btn secondary" aria-label="更多记录方式"><MoreHorizontal size={19} aria-hidden="true"/></summary>
      <div className="records-more-actions" onClick={event=>{
       if(!(event.target as Element).closest('button'))return;
       const disclosure=event.currentTarget.closest('details');
       if(disclosure){disclosure.open=false;disclosure.querySelector('summary')?.focus();}
      }}>
       <button type="button" className="btn text" onClick={onOpenLibrary}><LibraryBig size={16}/>资料库</button>
       <button type="button" className="btn text" onClick={onOpenComputer}><FolderOpen size={16}/>电脑文件</button>
      </div>
     </details>
   </div>
   <div className="records-toolbar">
   <div className="records-search">
    <div className="search-field">
     <Search size={18} aria-hidden="true"/>
     <input ref={searchInput} aria-label="搜索记录" placeholder="搜索标题或正文" value={query} onChange={event=>{setQuery(event.target.value);setLimit(12);}}/>
     {query?<button type="button" className="icon-btn" aria-label="清空搜索" onClick={()=>{setQuery('');searchInput.current?.focus();}}><X size={16}/></button>:<kbd><Command size={11}/> K</kbd>}
    </div>
   </div>
   <div className="records-tools"><details className="records-filters">
    <summary><SlidersHorizontal size={16} aria-hidden="true"/>筛选与显示{(type||tag)&&<span className="records-filter-indicator" aria-label="已应用筛选"/>}</summary>
    <div className="records-filter-fields">
     <label>记录类型<select aria-label="记录类型" value={type} onChange={event=>{setType(event.target.value);setLimit(12);}}>
      <option value="">全部记录</option><option value="text">文字</option><option value="document">文档</option><option value="image">图片</option><option value="audio">音频</option>
     </select></label>
     <label>标签<select aria-label="筛选标签" value={tag} onChange={event=>{setTag(event.target.value);setLimit(12);}}><option value="">所有标签</option>{tags.map(value=><option key={value}>{value}</option>)}</select></label>
     <label>排序<select value={query.trim()?'relevance':sort} disabled={!!query.trim()} onChange={event=>{setSort(event.target.value);setLimit(12);}}>
      {query.trim()&&<option value="relevance">搜索结果按相关性</option>}<option value="newest">最新记录</option><option value="oldest">最早记录</option>
     </select></label>
     <label>记录视图<select value={layout} onChange={event=>setLayout(event.target.value)}><option value="list">列表视图</option><option value="grid">卡片视图</option></select></label>
    </div>
   </details>
   {selectedProject?.projectIds[0]&&<button type="button" className="btn text" onClick={()=>onOpenProject(selectedProject.projectIds[0])}>项目资料</button>}
   <button type="button" className="btn text records-today-jump" onClick={()=>today.current?.focus()}>今日安排<ArrowDown size={14}/></button>
   </div>
   </div>
   {filtered&&!searchError&&<div className="records-filter-status" role="status"><span>{searchBusy?'搜索中…':`找到 ${notes.length} 条记录`}{tag&&` · #${tag}`}</span><button type="button" className="btn text" onClick={clearFilters}>清除筛选</button></div>}
   {searchError?<div className="records-filter-status" role="alert"><span>{searchError}</span><button type="button" className="btn secondary" onClick={retrySearch}>重试搜索</button></div>:searchBusy?<div className="search-loading"><Spinner label="正在寻找相关记录…"/></div>:!notes.length?
    <Empty title={filtered?'没有匹配的记录':'还没有记录'} description={filtered?'试试其他关键词，或清除筛选。':'可以先写一条，也可以导入现有文件。'}/>:
    <div className={'notes-grid '+(layout==='list'?'list-view':'')}>
     {notes.slice(0,limit).map(note=><NoteCard key={note.id} note={note} onOpen={onOpen} onSelectTag={value=>{setTag(value);setLimit(12);}} onSelectProject={value=>{setProject(value);setLimit(12);}}/>)}
    </div>}
   {!searchBusy&&notes.length>limit&&<div className="load-more"><button type="button" className="btn secondary" onClick={()=>setLimit(value=>value+12)}>加载更多<ChevronDown size={16}/></button></div>}
  </section>
  <aside className="records-today" ref={today} tabIndex={-1} aria-label="今日安排">
   <TodoPanel todos={data.todos} onRefresh={onRefresh} onToast={onToast}/>
   <TodayTasks/><HomeEventPrompts/>
  </aside>
 </div>;
}
