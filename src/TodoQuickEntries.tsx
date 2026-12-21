import {useId,useRef,useState} from 'react';
import {LoaderCircle} from 'lucide-react';
import {contractPost} from './api';
import './TodoQuickEntries.css';

type Draft = {id:number;value:string;saving:boolean;error:string};
const TOTAL_SLOTS = 5;
const emptyDraft = (id:number):Draft=>({id,value:'',saving:false,error:''});

export default function TodoQuickEntries({hidden,filledCount,getDay,onRefresh,onToast}:{hidden:boolean;filledCount:number;getDay:()=>string;onRefresh:()=>Promise<void>;onToast:(message:string)=>void}) {
  const [drafts,setDrafts] = useState<Draft[]>(()=>Array.from({length:TOTAL_SLOTS},(_,i)=>emptyDraft(i)));
  const inputs = useRef(new Map<number,HTMLInputElement>());
  const nextId = useRef(TOTAL_SLOTS);
  const pending = useRef(new Set<number>());
  const id = useId();
  const visibleDrafts = drafts.slice(0,Math.max(0,TOTAL_SLOTS-filledCount));

  function update(draftId:number,patch:Partial<Draft>) {
    setDrafts(previous=>previous.map(draft=>draft.id===draftId?{...draft,...patch}:draft));
  }

  async function save(draftId:number,advance=false) {
    const title = drafts.find(draft=>draft.id===draftId)?.value.trim();
    // Enter and blur can arrive together; only one request may save this slot.
    if (!title || pending.current.has(draftId)) return;
    pending.current.add(draftId);
    update(draftId,{saving:true,error:''});
    let saved = false;
    try {
      await contractPost('postTodos','/todos',{title,day:getDay()});
      saved = true;
      try { await onRefresh(); }
      catch { onToast('待办已保存，列表暂未刷新，请稍后刷新。'); }
    } catch (cause) {
      update(draftId,{error:(cause as Error).message});
    } finally {
      if (saved && advance && document.activeElement===inputs.current.get(draftId)) {
        // Moving focus blurs this row; keep the lock until that event finishes.
        const index=visibleDrafts.findIndex(draft=>draft.id===draftId);
        const next=visibleDrafts[index+1]||visibleDrafts.find(draft=>draft.id!==draftId);
        if(next)inputs.current.get(next.id)?.focus();
      }
      if(saved){
        // Consume this slot; other drafts keep their identities and contents.
        const replacement=emptyDraft(nextId.current++);
        setDrafts(previous=>[...previous.filter(draft=>draft.id!==draftId),replacement]);
      }else{
        update(draftId,{saving:false});
      }
      pending.current.delete(draftId);
    }
  }

  return <div className="todo-quick-entries" hidden={hidden}>
    <ol className="todo-entry-slots" aria-label="填写今日待办">
      {visibleDrafts.map((draft,index)=><li key={draft.id} aria-busy={draft.saving}>
        <div className="todo-entry-line">
          <span className="todo-slot-marker" aria-hidden="true"/>
          <input ref={node=>{if(node)inputs.current.set(draft.id,node);else inputs.current.delete(draft.id);}} data-todo-slot={index} aria-label={`待办空位 ${index+1}`} aria-describedby={draft.error?`${id}-error-${index}`:`${id}-hint`} aria-invalid={draft.error?true:undefined}
            placeholder={index===0?'今天想完成什么？':undefined} maxLength={160} value={draft.value} readOnly={draft.saving}
            onChange={event=>update(draft.id,{value:event.target.value,error:''})}
            onBlur={()=>{if(!draft.error)void save(draft.id);}}
            onKeyDown={event=>{if(event.key==='Enter'&&!event.nativeEvent.isComposing&&event.keyCode!==229){event.preventDefault();void save(draft.id,true);}}}/>
          {draft.saving&&<span className="todo-entry-saving" role="status"><LoaderCircle size={15} className="spin" aria-hidden="true"/><span className="sr-only">正在保存</span></span>}
          {draft.error&&<button type="button" className="todo-entry-retry" onClick={()=>void save(draft.id)}>重试</button>}
        </div>
        {draft.error&&<p className="todo-entry-error" id={`${id}-error-${index}`} role="alert">{draft.error}</p>}
      </li>)}
    </ol>
    <p className="todo-entry-hint" id={`${id}-hint`}>{filledCount>TOTAL_SLOTS?'超出的待办收在第 5 格，每项可单独处理':filledCount===TOTAL_SLOTS?'5 个位置已填满':'回车或移开光标自动保存'}</p>
  </div>;
}
