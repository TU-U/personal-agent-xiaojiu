import Login from './Login';
import LibraryPage,{useLibraryBrowse} from './LibraryPage';
import {LibraryCapture,useLibraryCapture} from './LibraryCapture';
import {contractGet} from './api';
import {PetReminderProvider} from './PetReminderContext';
import ProjectsPanel from './ProjectsPanel';
import ProjectSidebar from './ProjectSidebar';
import {useProjectNavigation} from './useProjectNavigation';
import {projectLabelKey} from './projectNavigation';
import TaskWorkspace from './tasks/TaskWorkspace';
import {pageFromHash,pageHash} from './tasks/navigation';
import {openPetSource} from './PetReminderTable';
import LibraryFiles from './LibraryFiles';
import {useState,useEffect,useRef,useCallback} from 'react';
import {Plus,Inbox,MessagesSquare,FilePenLine,Wallet,Settings as SettingsIcon,Menu,RefreshCw,CalendarDays,ListTodo} from 'lucide-react';
import {Logo,Toast,Spinner,ErrorBanner} from './components';
import type {Bootstrap,Note,Page} from './types';
import NoteEditor from './NoteEditor';
import NoteOrganization from './NoteOrganization';
import Assistant from './Assistant';
import Artifacts from './Artifacts';
import Memories from './Memories';
import Settings from './Settings';
import {applyTheme,readTheme,type ThemeId} from './theme';
import PetBuddy from './PetBuddy';
import {desktop} from './desktop';
import {DesktopNavigation} from './DesktopSurface';
import ComputerFiles from './ComputerFiles';
import Accounting from './Accounting';
import CalendarPage from './CalendarPage';
import {useUiMotion} from './useUiMotion';
import './AppNavigation.css';

const nav=[{id:'library',label:'记录',Icon:Inbox},{id:'calendar',label:'日历',Icon:CalendarDays},{id:'accounting',label:'记账',Icon:Wallet},{id:'workTasks',label:'任务',Icon:ListTodo}] as const;
const tools=[{id:'artifacts',label:'成果',Icon:FilePenLine},{id:'assistant',label:'搭子',Icon:MessagesSquare},{id:'settings',label:'设置与数据',Icon:SettingsIcon}] as const;
export default function App(){
 const [projectsOpen,setProjectsOpen]=useState(false);
 const [projectDetailId,setProjectDetailId]=useState<string>();
 const [libraryFilesOpen,setLibraryFilesOpen]=useState(false);
 const [organization,setOrganization]=useState<{note?:Note}|null>(null);
 const [noteTarget,setNoteTarget]=useState('');
 const [theme,setTheme]=useState<ThemeId>(readTheme);
 const [session,setSession]=useState<{authenticated:boolean;demoAccess:boolean}|null>(null),[data,setData]=useState<Bootstrap|null>(null),[page,setPage]=useState<Page>(()=>pageFromHash());
 const [error,setError]=useState(''),[online,setOnline]=useState(navigator.onLine),[toast,setToast]=useState(''),[menu,setMenu]=useState(false),[editor,setEditor]=useState<Note|'new'|null>(null),[computerFilesOpen,setComputerFilesOpen]=useState(false);
 const [accountingSync,setAccountingSync]=useState(0);
 const mainRef=useUiMotion(page,!!session?.authenticated&&!!data);
 useEffect(()=>{applyTheme(theme);},[theme]);
 const projectNavigation=useProjectNavigation(data?.notes,data?.cursor,!!session?.authenticated);
 const browse=useLibraryBrowse(data?.cursor);
 const {project,setProject,searchInput}=browse;
 const cursor=useRef(0),refreshPending=useRef<Promise<void>|null>(null),toastTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const notify=useCallback((s:string)=>{setToast(s);if(toastTimer.current)clearTimeout(toastTimer.current);toastTimer.current=setTimeout(()=>setToast(''),4200);},[]);
 const refresh=useCallback(async()=>{if(refreshPending.current)return refreshPending.current;const promise=contractGet('getBootstrap','/bootstrap').then(s=>{setData(s);cursor.current=s.cursor;setError('');setOnline(true);}).catch(e=>{setError(e.message);throw e;}).finally(()=>{refreshPending.current=null;});refreshPending.current=promise;return promise;},[]);
 const capture=useLibraryCapture(data?.settings.modelEnabled,refresh,setEditor,notify,setError);
 useEffect(()=>{contractGet('getSession','/session').then(setSession).catch(e=>setError(e.message));},[]);
 useEffect(()=>{if(session?.authenticated)void refresh().catch(()=>{});},[session?.authenticated,refresh]);
 useEffect(()=>{const expired=()=>{setSession(s=>s?{...s,authenticated:false}:s);setData(null);};const offline=()=>setOnline(false);const focus=()=>{if(!session?.authenticated)return;if(page==='accounting')setAccountingSync(version=>version+1);else void refresh().catch(()=>{});};const online=()=>{setOnline(true);focus();};window.addEventListener('session-expired',expired);window.addEventListener('offline',offline);window.addEventListener('online',online);window.addEventListener('focus',focus);return()=>{window.removeEventListener('session-expired',expired);window.removeEventListener('offline',offline);window.removeEventListener('online',online);window.removeEventListener('focus',focus);};},[session?.authenticated,page,refresh]);
 useEffect(()=>{
  if(!session?.authenticated)return;
  let active=true,accountingCursor=cursor.current;
  async function sync(){
   if(document.visibilityState!=='visible')return;
   try{
    const since=page==='accounting'?accountingCursor:cursor.current;
    const result=await contractGet('getChanges','/changes?since='+since);
    if(!active)return;
    setOnline(true);
    if(!result.changed)return;
    if(page==='accounting'){
     accountingCursor=result.cursor;
     setAccountingSync(version=>version+1);
    }else await refresh();
   }catch{if(active)setOnline(false);}
  }
  void sync();
  const timer=setInterval(()=>void sync(),4000);
  return()=>{active=false;clearInterval(timer);};
 },[session?.authenticated,page,refresh]);
 useEffect(()=>{const change=()=>{const hash=pageHash(location.hash.slice(1));if(hash!==location.hash.slice(1))history.replaceState(null,'','#'+hash);const next=pageFromHash();setPage(next);setNoteTarget(next==='library'?new URLSearchParams(hash.split('?')[1]).get('note')||'':'');};change();window.addEventListener('hashchange',change);return()=>window.removeEventListener('hashchange',change);},[]);
 useEffect(()=>{
  if(!noteTarget||!data)return;
  const note=data.notes.find(item=>item.id===noteTarget);
  if(note)setEditor(note);else notify('来源记录不存在或已删除');
  setNoteTarget('');
 },[noteTarget,data,notify]);
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(document.querySelector('[role=dialog]'))return;if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setPage('library');location.hash='library';setTimeout(()=>searchInput.current?.focus(),50);}const target=e.target as HTMLElement;if(e.key.toLowerCase()==='n'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!['INPUT','TEXTAREA','SELECT'].includes(target.tagName)&&!target.isContentEditable){e.preventDefault();setEditor('new');}if(e.key==='Escape')setMenu(false);};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[]);
 const navigate=(p:Page)=>{setPage(p);location.hash=p;setMenu(false);window.scrollTo({top:0});};
 const openNote=(n:Note)=>setEditor(n);
 const openProjects=(id?:string)=>{setProjectDetailId(id);setProjectsOpen(true);setMenu(false);};
 const closeNote=()=>{setEditor(null);if(location.hash.startsWith('#library?note='))history.replaceState(null,'','#library');};
 const organizeNote=(note:Note)=>{closeNote();setOrganization({note});};
 if(!session)return <div className="app-loading"><Logo/><h2>拾光</h2>{error?<><ErrorBanner message={error}/><button className="btn secondary" onClick={()=>location.reload()}>重新连接</button></>:<Spinner label="打开你的记忆空间…"/>}</div>;
 if(!session.authenticated)return <Login demo={session.demoAccess} onLogin={()=>setSession({...session,authenticated:true})}/>;
 if(!data)return <div className="app-loading"><Logo/>{error?<><ErrorBanner message={error}/><button className="btn secondary" onClick={()=>void refresh().catch(()=>{})}>重新加载</button></>:<Spinner label="正在找回你的记录…"/>}</div>;
 const projects=[...new Set([...projectNavigation.entries.map(entry=>entry.name),...data.notes.map(n=>n.project).filter(Boolean)])];
 return <PetReminderProvider cursor={data.cursor}><div className="app-shell"><DesktopNavigation/><a className="skip-link" href="#main-content" onClick={event=>{event.preventDefault();mainRef.current?.focus();}}>跳转到主要内容</a>{menu&&<div className="sidebar-scrim" onClick={()=>setMenu(false)}/>}
 <aside id="app-navigation" className={'sidebar '+(menu?'open':'')}>
  <button className="brand brand-button" onClick={()=>{navigate('library');browse.selectProject('');}}><Logo/><span>拾光<small>SHIGUANG</small></span></button>
  {page!=='library'&&<button className="btn primary new-note" onClick={()=>{setEditor('new');setMenu(false);}}><Plus size={18}/>新建记录<span aria-hidden="true">N</span></button>}
  <div className="sidebar-navigation">
   <nav aria-label="主导航">{nav.map(({id,label,Icon})=><button key={id} className={'nav-item '+(page===id?'active':'')} onClick={()=>navigate(id)} aria-current={page===id?'page':undefined}><Icon size={19} strokeWidth={1.7}/><span>{label}</span></button>)}</nav>
   <ProjectSidebar entries={projectNavigation.entries} total={data.notes.length} selectedName={project} active={page==='library'} loading={projectNavigation.loading} error={projectNavigation.error} onRetry={projectNavigation.reload} onSelect={name=>{navigate('library');browse.selectProject(name);}} onRemoved={keys=>{if(keys.includes(projectLabelKey(project)))setProject('');}} onOpenProjects={openProjects} onProjectsChanged={projectNavigation.reload}/>
  </div>
  <nav className="sidebar-bottom" aria-label="辅助工具">{tools.map(({id,label,Icon})=><button key={id} className={'nav-item '+(page===id?'active':'')} onClick={()=>navigate(id)} aria-current={page===id?'page':undefined}><Icon size={18} strokeWidth={1.7}/><span>{label}</span></button>)}</nav>
 </aside>
 <div className="workspace"><button type="button" className="icon-btn workspace-menu-button" aria-label="打开导航" aria-expanded={menu} aria-controls="app-navigation" onClick={()=>setMenu(true)}><Menu size={21}/></button>
 <main ref={mainRef} id="main-content" tabIndex={-1} className={'main-content '+(page==='library'?'library-page':'')}><ErrorBanner message={error}/>
  {page==='library'?<LibraryPage browse={browse} data={data} navigation={projectNavigation} onNew={()=>setEditor('new')} onOrganize={()=>setOrganization({})} onOpenProject={openProjects} onOpen={openNote} onRecord={()=>capture.setRecording(true)} onUpload={()=>capture.input.current?.click()} uploading={!!capture.importingFile} onOpenLibrary={()=>setLibraryFilesOpen(true)} onOpenComputer={()=>setComputerFilesOpen(true)} onRefresh={refresh} onToast={notify}/>
   :page==='calendar'?<CalendarPage data={data} onRefresh={refresh} onToast={notify} onOpenNote={openNote}/>
   :page==='assistant'?<Assistant onOpenLibrary={()=>setLibraryFilesOpen(true)} data={data} onRefresh={refresh} onOpen={openNote} onOpenEvent={event=>openPetSource({sourceKind:'event',sourceId:event.id,actionTarget:{page:'events',id:event.id}})} onToast={notify}/>
   :page==='workTasks'?<TaskWorkspace data={data} onRefresh={refresh} onOpenNote={openNote} onToast={notify}/>
   :page==='artifacts'?<Artifacts data={data} onRefresh={refresh} onOpen={openNote} onToast={notify}/>
   :page==='memories'?<Memories data={data} onRefresh={refresh} onOpen={openNote} onToast={notify}/>
   :page==='accounting'?<Accounting syncVersion={accountingSync} onToast={notify}/>
   :<Settings onRefresh={refresh} onToast={notify} onLogout={()=>setSession({...session,authenticated:false})} theme={theme} onThemeChange={setTheme}/>}
 </main></div>
 <nav className="mobile-bottom-nav" aria-label="手机导航">{nav.map(({id,label,Icon})=><button key={id} className={page===id?'active':''} aria-current={page===id?'page':undefined} onClick={()=>navigate(id)}><Icon size={20}/><span>{label}</span></button>)}</nav>
 {editor!==null&&<NoteEditor key={editor==='new'?'new':editor.id} note={editor==='new'?null:editor} projects={projects} onClose={closeNote} onSaved={()=>void refresh().catch(()=>{})} onDeleted={()=>{closeNote();void refresh().catch(()=>{});}} onToast={notify} onOrganize={organizeNote}/>}
 {organization&&<NoteOrganization notes={data.notes} initialNote={organization.note} initialProject={project} projects={projectNavigation.projects} modelEnabled={data.settings.modelEnabled} onClose={()=>setOrganization(null)} onToast={notify} onSaved={note=>{setOrganization(null);openNote(note);projectNavigation.reload();void refresh().catch(()=>{});}}/>}
 <LibraryCapture capture={capture}/>
 {projectsOpen&&<ProjectsPanel initialProjectId={projectDetailId} onProjectsChanged={projectNavigation.reload} onClose={()=>setProjectsOpen(false)} onNote={note=>{setProjectsOpen(false);setEditor(note);}}/>}
 {libraryFilesOpen&&<LibraryFiles onClose={()=>setLibraryFilesOpen(false)}/>}
 {computerFilesOpen&&<ComputerFiles onClose={()=>setComputerFilesOpen(false)} onImported={capture.finishImportedNote}/>}
 {!desktop&&<div className={['app-pet-overlay',page==='accounting'?'compact-pet':'',page==='calendar'||page==='accounting'||editor||organization?'hide-pet-on-mobile':''].join(' ')}><PetBuddy/></div>}
 <Toast message={toast}/>{!online&&<button className="reconnect-button" onClick={()=>void refresh().catch(()=>{})}><RefreshCw size={15}/>重试连接</button>}</div></PetReminderProvider>;
}
