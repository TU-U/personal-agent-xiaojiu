import {ArrowDown,ArrowUpRight,BookOpen,MessageCircle,MessagesSquare,Plus,Trash2} from 'lucide-react';
import {ErrorBanner,Spinner} from './components';
import type {ThreadItem} from './useThreadDirectory';
import './ConversationSidebar.css';

type Props={
 hidden:boolean;
 items:ThreadItem[];
 total:number;
 activeThread:string|null;
 loading:boolean;
 error:string;
 hasMore:boolean;
 onNew:()=>void;
 onSelect:(item:ThreadItem)=>void;
 onRemove:(id:string)=>void;
 onReload:()=>void;
 onMore:()=>void;
};

export default function ConversationSidebar({hidden,items,total,activeThread,loading,error,hasMore,onNew,onSelect,onRemove,onReload,onMore}:Props){
 return <aside id="assistant-topics-panel" className="conversation-sidebar conversation-panel" hidden={hidden} aria-labelledby="conversation-panel-title">
  <header className="conversation-panel-header">
   <span className="conversation-panel-icon" aria-hidden="true"><MessagesSquare size={23}/></span>
   <div><h2 id="conversation-panel-title">话题会话</h2><p>留个话头，下次接着聊。</p></div>
  </header>
  <button type="button" className="conversation-new" onClick={onNew}><Plus size={20} aria-hidden="true"/>新建话题<ArrowUpRight size={18} aria-hidden="true"/></button>
  <section className="conversation-directory" aria-labelledby="conversation-directory-title">
   <div className="conversation-directory-heading"><h3 id="conversation-directory-title">最近聊过</h3><span aria-label={`共 ${total} 个话题`}>{total}<small>个话题</small></span></div>
   <div className="conversation-directory-scroll" role="region" aria-label="话题列表" tabIndex={0}>
    {error&&<div className="conversation-directory-feedback"><ErrorBanner message={error}/><button type="button" onClick={onReload} disabled={loading}>刷新话题目录</button></div>}
    {items.map(item=>{
     const id=item.threadId||item.id,title=item.threadTitle||item.query,selected=activeThread===id;
     return <div className={'history-item'+(selected?' selected':'')} key={id}>
      <button type="button" className="conversation-topic-open" aria-current={selected?'true':undefined} title={title} onClick={()=>onSelect(item)}>
       <span className="conversation-topic-title">{title}</span>
       <small className="conversation-topic-meta"><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleDateString('zh-CN')}</time><span>{selected?<><i aria-hidden="true"/>正在聊</>:<>继续聊<ArrowUpRight size={12} aria-hidden="true"/></>}</span></small>
      </button>
      <button type="button" className="conversation-topic-delete" aria-label={'删除会话：'+title} title="删除这个话题" onClick={()=>onRemove(id)}><Trash2 size={16} aria-hidden="true"/></button>
     </div>;
    })}
    {loading&&<div className="conversation-directory-feedback"><Spinner label={items.length?'读取更多话题…':'读取话题目录…'}/></div>}
    {!items.length&&!loading&&!error&&<div className="conversation-directory-empty"><span aria-hidden="true"><MessageCircle size={26}/></span><h4>从一句话开始</h4><p>聊过的话题会留在这里，<br/>随时回来，继续上次的想法。</p></div>}
    {hasMore&&<button type="button" className="conversation-more" disabled={loading} onClick={onMore}>更多话题<ArrowDown size={16} aria-hidden="true"/></button>}
   </div>
  </section>
  <footer className="conversation-panel-footer">
   <button type="button" className="conversation-memory" aria-label="管理记忆与偏好" onClick={()=>{location.hash='memories';}}>
    <span className="conversation-memory-icon" aria-hidden="true"><BookOpen size={21}/></span><span><strong>记忆与偏好</strong><small>看看搭子记住了什么</small></span><ArrowUpRight size={18} aria-hidden="true"/>
   </button>
  </footer>
 </aside>;
}
