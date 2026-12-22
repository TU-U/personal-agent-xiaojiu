import {useEffect,useId,useRef,useState} from 'react';
import {Check,LoaderCircle,Pencil,X} from 'lucide-react';
import {ApiError,contractPatch} from './api';
import type {Todo} from './types';
import './TodoTitle.css';

export default function TodoTitle({todo,disabled,onBusy,onRefresh,onToast}:{todo:Todo;disabled:boolean;onBusy:(busy:boolean)=>void;onRefresh:()=>Promise<void>;onToast:(message:string)=>void}) {
  const [editing,setEditing]=useState(false),[value,setValue]=useState(''),[error,setError]=useState('');
  const [saving,setSaving]=useState(false);
  const original=useRef({title:todo.title,revision:todo.revision});
  const pending=useRef(false),cancelled=useRef(false),input=useRef<HTMLInputElement>(null),editor=useRef<HTMLDivElement>(null),button=useRef<HTMLButtonElement>(null);
  const returnFocus=useRef(false);
  const id=useId();
  useEffect(()=>{if(editing){input.current?.focus();input.current?.select();}},[editing]);
  useEffect(()=>{if(!editing&&!saving&&!disabled&&returnFocus.current){returnFocus.current=false;button.current?.focus();}},[editing,saving,disabled]);

  function begin(){original.current={title:todo.title,revision:todo.revision};cancelled.current=false;setValue(todo.title);setError('');setEditing(true);}
  function cancel(){if(pending.current)return;cancelled.current=true;returnFocus.current=true;setEditing(false);setError('');}
  async function save(restoreFocus=false){
    if(pending.current||cancelled.current)return;
    const title=value.trim();
    if(!title){setError('待办内容不能为空。');return;}
    if(title===original.current.title){returnFocus.current=restoreFocus;setEditing(false);return;}
    pending.current=true;setSaving(true);onBusy(true);setError('');
    try{
      await contractPatch('patchTodosById','/todos/'+todo.id,{title,revision:original.current.revision});
      returnFocus.current=restoreFocus;
      setEditing(false);
      try{await onRefresh();}catch{onToast('修改已保存，列表暂未刷新，请稍后刷新。');}
    }catch(cause){
      setError(cause instanceof ApiError&&cause.status===409?'这条待办已在别处修改。请先取消，再重新编辑。':(cause as Error).message);
      if(cause instanceof ApiError&&cause.status===409)await onRefresh().catch(()=>{});
    }finally{pending.current=false;setSaving(false);onBusy(false);}
  }

  if(!editing)return <button ref={button} type="button" className="todo-title-button" title={todo.title} aria-label={'编辑待办：'+todo.title} disabled={disabled} onClick={begin}>
    <span className="todo-title-copy"><span className="todo-title-text">{todo.title}</span></span><Pencil size={12} aria-hidden="true"/>
  </button>;
  return <div ref={editor} className="todo-title-editor">
    <div className="todo-title-input-row">
      <input ref={input} enterKeyHint="done" aria-label="编辑待办内容" aria-invalid={error?true:undefined} aria-describedby={error?id:undefined} maxLength={160} value={value} readOnly={saving||disabled}
        onChange={event=>{setValue(event.target.value);setError('');}}
        onBlur={event=>{if(!editor.current?.contains(event.relatedTarget as Node)&&!error)void save();}}
        onKeyDown={event=>{if(event.nativeEvent.isComposing||event.keyCode===229)return;if(event.key==='Enter'){event.preventDefault();void save(true);}if(event.key==='Escape'){event.preventDefault();cancel();}}}/>
      {saving?<LoaderCircle size={15} className="spin" aria-label="正在保存"/>:<>
        <button type="button" aria-label="保存待办修改" title="保存" disabled={disabled} onMouseDown={event=>event.preventDefault()} onClick={()=>void save(true)}><Check size={17}/></button>
        <button type="button" aria-label="取消编辑待办" title="取消" onMouseDown={event=>event.preventDefault()} onClick={cancel}><X size={16}/></button>
      </>}
    </div>
    {error&&<p id={id} className="todo-title-error" role="alert">{error}</p>}
  </div>;
}
