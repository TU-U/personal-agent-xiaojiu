import {useEffect,useRef,useState} from 'react';
import {ChevronDown,FolderOpen,MoreHorizontal,Plus,Trash2} from 'lucide-react';
import {contractPost} from './api';
import {ErrorBanner,Modal,Spinner} from './components';
import {projectLabelKey,type ProjectNavigationEntry} from './projectNavigation';
import {randomId} from './randomId';

const hiddenKey='shiguang.web.project-labels.hidden';
const expandedKey='shiguang.web.project-labels.expanded';
function readHidden():string[]{
 try{const value:unknown=JSON.parse(localStorage.getItem(hiddenKey)||'[]');return Array.isArray(value)?value.filter((key):key is string=>typeof key==='string'):[];}catch{return [];}
}
const displayName=(entry:ProjectNavigationEntry)=>entry.name==='全部'?'全部（项目标签）':entry.name;

type Props={
 entries:ProjectNavigationEntry[];
 total:number;
 selectedName:string;
 active:boolean;
 loading:boolean;
 error:string;
 onRetry:()=>void;
 onSelect:(name:string)=>void;
 onRemoved:(keys:string[])=>void;
 onOpenProjects:(id?:string)=>void;
 onProjectsChanged:()=>void;
};

export default function ProjectSidebar({entries,total,selectedName,active,loading,error,onRetry,onSelect,onRemoved,onOpenProjects,onProjectsChanged}:Props){
 const [expanded,setExpanded]=useState(()=>{try{return localStorage.getItem(expandedKey)==='true';}catch{return false;}});
 const [hidden,setHidden]=useState(readHidden),[more,setMore]=useState(false),[dialog,setDialog]=useState<'add'|'delete'|null>(null);
 const [name,setName]=useState(''),[checked,setChecked]=useState<string[]>([]),[busy,setBusy]=useState(false),[formError,setFormError]=useState('');
 const section=useRef<HTMLElement>(null),moreButton=useRef<HTMLButtonElement>(null),operation=useRef(randomId());
 const selectedKey=projectLabelKey(selectedName),visible=entries.filter(entry=>!hidden.includes(entry.key));
 const removed=entries.filter(entry=>hidden.includes(entry.key));

 useEffect(()=>{
  const sync=(event:StorageEvent)=>{if(event.key===hiddenKey||event.key===null)setHidden(readHidden());};
  window.addEventListener('storage',sync);return()=>window.removeEventListener('storage',sync);
 },[]);
 useEffect(()=>{
  if(!more)return;
  const outside=(event:PointerEvent)=>{if(!section.current?.contains(event.target as Node))setMore(false);};
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){setMore(false);moreButton.current?.focus();}};
  document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);
  return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};
 },[more]);

 function toggleExpanded(){
  setExpanded(value=>{try{localStorage.setItem(expandedKey,String(!value));}catch{/* Disclosure still works without persistent storage. */}return !value;});
 }
 function openManager(mode:'add'|'delete'){
  setMore(false);setDialog(mode);setName('');setChecked([]);setFormError('');operation.current=randomId();
 }
 function closeManager(){setDialog(null);moreButton.current?.focus();}
 function saveHidden(next:string[]){
  try{localStorage.setItem(hiddenKey,JSON.stringify(next));setHidden(next);return true;}
  catch{setFormError('浏览器暂时无法保存标签设置，请允许此站点使用本地存储后重试。');return false;}
 }
 function restore(key:string){
  if(saveHidden(hidden.filter(item=>item!==key))){setExpanded(true);closeManager();}
 }
 async function add(){
  const value=name.trim(),key=projectLabelKey(value);
  if(!value||busy)return;
  setFormError('');
  if(key===projectLabelKey('全部')){setFormError('“全部”是固定入口，请使用其他标签名称。');return;}
  const existing=entries.find(entry=>entry.key===key);
  if(existing){if(hidden.includes(key))restore(key);else setFormError('这个标签已在左栏中，无需重复添加。');return;}
  setBusy(true);
  try{
   await contractPost('postProjects','/projects',{name:value,opId:operation.current});
   onProjectsChanged();
   if(hidden.includes(key)&&!saveHidden(hidden.filter(item=>item!==key)))return;
   setExpanded(true);closeManager();setName('');operation.current=randomId();
  }catch(e){setFormError((e as Error).message);}finally{setBusy(false);}
 }
 function remove(){
  const keys=checked.filter(key=>visible.some(entry=>entry.key===key));
  if(!keys.length)return;
  if(saveHidden([...new Set([...hidden,...keys])])){onRemoved(keys);closeManager();setChecked([]);}
 }

 return <>
  <section className="project-sidebar" ref={section} aria-label="项目资料导航">
   <div className="project-sidebar-heading">
    <button type="button" className="nav-item project-sidebar-toggle" aria-expanded={expanded} aria-controls="sidebar-project-labels" onClick={toggleExpanded}>
     <FolderOpen size={19}/><span>项目资料</span><ChevronDown className={expanded?'expanded':''} size={15}/>
    </button>
    <button ref={moreButton} type="button" className="icon-btn project-sidebar-more" aria-label="管理项目标签" aria-expanded={more} aria-controls="sidebar-project-actions" onClick={()=>setMore(value=>!value)}><MoreHorizontal size={19}/></button>
   </div>
   {more&&<div id="sidebar-project-actions" className="project-sidebar-actions" role="group" aria-label="项目标签操作">
    <button type="button" onClick={()=>openManager('add')}><Plus size={15}/>添加标签</button>
    <button type="button" onClick={()=>openManager('delete')}><Trash2 size={15}/>删除标签</button>
    <button type="button" onClick={()=>{setMore(false);onOpenProjects(entries.find(entry=>entry.key===selectedKey)?.projectIds[0]);}}><FolderOpen size={15}/>查看项目资料</button>
   </div>}
   <div id="sidebar-project-labels" className="project-sidebar-disclosure" hidden={!expanded}>
    <div className="project-sidebar-panel">
     <div className="project-sidebar-labels" role="group" aria-label="项目标签">
      <button type="button" className={active&&!selectedName?'selected':''} aria-pressed={active&&!selectedName} onClick={()=>onSelect('')}><i className="project-label-all"/><span>全部</span><small aria-label={`${total} 条记录`}>{total}</small></button>
      {visible.map(entry=><button type="button" key={entry.key} title={displayName(entry)} className={active&&selectedKey===entry.key?'selected':''} aria-pressed={active&&selectedKey===entry.key} onClick={()=>onSelect(entry.name)}><i/><span>{displayName(entry)}</span><small aria-label={`${entry.count} 条记录`}>{entry.count}</small></button>)}
      {loading&&!entries.length&&<div className="project-sidebar-status"><Spinner label="加载标签…"/></div>}
      {error&&<div className="project-sidebar-status" role="status"><span>{error}</span><button type="button" onClick={onRetry}>重试</button></div>}
     </div>
    </div>
   </div>
  </section>
  {dialog&&<Modal title={dialog==='add'?'添加项目标签':'删除项目标签'} onClose={()=>{if(!busy)closeManager();}} closeDisabled={busy}>
   <div className="project-label-manager">
    <ErrorBanner message={formError}/>
    {dialog==='add'?<>
     <form onSubmit={e=>{e.preventDefault();void add();}}>
      <label>标签名称<input autoFocus maxLength={80} placeholder="例如：旅行计划" value={name} disabled={busy||loading||!!error} onChange={e=>{setName(e.target.value);setFormError('');operation.current=randomId();}}/></label>
      <button type="submit" className="btn primary" disabled={busy||loading||!!error||!name.trim()}>{busy?<Spinner label="正在添加…"/>:hidden.includes(projectLabelKey(name))?'恢复标签':'添加标签'}</button>
     </form>
     {removed.length>0&&<><h3>重新添加已移除的标签</h3><div className="project-label-options">{removed.map(entry=><button key={entry.key} type="button" disabled={busy} onClick={()=>restore(entry.key)}><span>{displayName(entry)}</span><Plus size={16}/></button>)}</div></>}
    </>:<>
     <p>选择要从左栏移除的标签。项目和资料会保留，之后可通过“添加标签”恢复。“全部”固定保留。</p>
     <div className="project-label-options">{visible.map(entry=><label key={entry.key}><input type="checkbox" checked={checked.includes(entry.key)} onChange={e=>setChecked(old=>e.target.checked?[...old,entry.key]:old.filter(key=>key!==entry.key))}/><span>{displayName(entry)}</span><small>{entry.count} 条记录</small></label>)}</div>
     {!visible.length&&<p className="muted">没有可删除的标签。</p>}
     <button type="button" className="btn primary" disabled={!checked.length} onClick={remove}>删除选中标签{checked.length?`（${checked.length}）`:''}</button>
    </>}
    {error&&<div className="project-label-load-error" role="alert">{error}<button type="button" className="btn text" onClick={onRetry}>重试加载</button></div>}
    <small className="project-label-storage-note">左栏入口设置保存在当前浏览器中。</small>
   </div>
  </Modal>}
 </>;
}
