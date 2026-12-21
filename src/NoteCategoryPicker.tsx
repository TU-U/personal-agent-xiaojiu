import {useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {Check,ChevronDown} from 'lucide-react';
import './NoteCategoryPicker.css';

type Props={
 categories:{id:string;name:string}[];value:string;emptyLabel?:string;
 allowEmpty?:boolean;disabled?:boolean;loading?:boolean;error?:string;
 onRetry:()=>void;onSelect:(id:string)=>boolean|Promise<boolean>;
};

/** The list floats above its button without changing the footer or content height. */
export default function NoteCategoryPicker({categories,value,emptyLabel='待分类',allowEmpty=false,disabled=false,loading=false,error='',onRetry,onSelect}:Props){
 const [open,setOpen]=useState(false),[focused,setFocused]=useState(value);
 const root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),list=useRef<HTMLDivElement>(null),isOpen=useRef(false),pointerDown=useRef(false);
 const id=useId();
 const choices=[...(allowEmpty?[{id:'',name:emptyLabel}]:[]),...categories];
 const label=categories.find(category=>category.id===value)?.name||(value?'已选类别':emptyLabel);
 function close(returnFocus=false){isOpen.current=false;setOpen(false);if(returnFocus)requestAnimationFrame(()=>trigger.current?.focus());}
 useEffect(()=>{
  if(!open)return;
  // Let the clicked control receive its action before dismissing the popup.
  const pointer=()=>{pointerDown.current=true;};
  const cancel=()=>{pointerDown.current=false;};
  const outside=(event:MouseEvent)=>{pointerDown.current=false;if(!root.current?.contains(event.target as Node))close();};
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close(true);}};
  document.addEventListener('pointerdown',pointer,true);document.addEventListener('pointercancel',cancel,true);document.addEventListener('click',outside);document.addEventListener('keydown',escape,true);
  return()=>{pointerDown.current=false;document.removeEventListener('pointerdown',pointer,true);document.removeEventListener('pointercancel',cancel,true);document.removeEventListener('click',outside);document.removeEventListener('keydown',escape,true);};
 },[open]);
 useLayoutEffect(()=>{
  if(!open||loading)return;
  (list.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]')||list.current?.querySelector<HTMLButtonElement>('[role="option"]'))?.focus();
 },[open,loading]);
 async function choose(next:string){
  if(disabled)return;
  if(next===value){close(true);return;}
  if(await onSelect(next)){const returnFocus=isOpen.current;close(returnFocus);}
 }
 return <div ref={root} className="record-category-picker" onBlur={event=>{
  if(!pointerDown.current&&event.relatedTarget&&!event.currentTarget.contains(event.relatedTarget as Node))close();
 }}>
  <button ref={trigger} type="button" className="btn secondary record-category-trigger" aria-label={`记录类别：${label}`} title={`记录类别：${label}`} aria-haspopup="listbox" aria-expanded={open} aria-controls={open?id:undefined} disabled={disabled} onClick={()=>{
   if(open)close();else{isOpen.current=true;setOpen(true);setFocused(value);}
  }}><span>{label}</span><ChevronDown size={15} aria-hidden="true"/></button>
  {open&&<div className="record-category-dropdown">
   {loading?<p className="record-category-status" role="status">加载类别中…</p>:<div ref={list} id={id} className="record-category-options" role="listbox" aria-label="选择记录类别" aria-busy={disabled} onKeyDown={event=>{
    if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
    event.preventDefault();const options=Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="option"]:not(:disabled)'));if(!options.length)return;
    const index=options.indexOf(document.activeElement as HTMLButtonElement);
    const next=event.key==='Home'?0:event.key==='End'?options.length-1:(index+(event.key==='ArrowDown'?1:-1)+options.length)%options.length;
    options[next]?.focus();
   }}>
    {choices.map(category=><button key={category.id} type="button" role="option" aria-selected={category.id===value} tabIndex={category.id===focused?0:-1} disabled={disabled} title={category.name} onFocus={()=>setFocused(category.id)} onClick={()=>void choose(category.id)}>
     <span>{category.name}</span><Check size={15} aria-hidden="true"/>
    </button>)}
    {!choices.length&&!error&&<p className="record-category-status">暂无类别</p>}
   </div>}
   {disabled&&<p className="record-category-status" role="status">保存类别中…</p>}
   {error&&<div className="record-category-error"><p role="alert">{error}</p>{!categories.length&&<button type="button" disabled={disabled} onClick={onRetry}>重试加载类别</button>}</div>}
  </div>}
 </div>;
}
