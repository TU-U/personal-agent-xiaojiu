import {useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import type {KeyboardEvent,RefObject} from 'react';
import {createPortal} from 'react-dom';
import {CalendarDays,ChevronDown,ChevronUp} from 'lucide-react';
import {calendarDateLabel,calendarKeyboardDay,calendarMonthLabel,calendarWeeks,shiftCalendarMonth} from './calendarDates';
import './TodoDatePicker.css';

export default function TodoDatePicker({value,today,onChange}:{value:string;today:string;onChange:(day:string)=>void}){
 const [open,setOpen]=useState(false),id=useId();const trigger=useRef<HTMLButtonElement>(null);
 const dateLabel=calendarDateLabel(value);
 const buttonLabel=value===today?'查看日期':value.slice(0,4)===today.slice(0,4)?dateLabel.replace(/^\d+年/,''):dateLabel;
 const accessibleLabel=value===today?buttonLabel:`查看日期，${buttonLabel}`;
 function close(restoreFocus=false){setOpen(false);if(restoreFocus)trigger.current?.focus({preventScroll:true});}
 return <>
  <button ref={trigger} type="button" className="todo-date-trigger" aria-label={accessibleLabel} aria-description={buttonLabel===dateLabel?undefined:dateLabel} aria-haspopup="dialog" aria-expanded={open} aria-controls={open?id:undefined} title={'当前日期：'+dateLabel} onClick={()=>setOpen(old=>!old)}>
   <CalendarDays size={16} aria-hidden="true"/><span>{buttonLabel}</span><ChevronDown size={14} aria-hidden="true"/>
  </button>
  {open&&createPortal(<Calendar id={id} value={value} today={today} trigger={trigger} onClose={close} onSelect={day=>{onChange(day);close(true);}}/>,document.body)}
 </>;
}

function Calendar({id,value,today,trigger,onSelect,onClose}:{id:string;value:string;today:string;trigger:RefObject<HTMLButtonElement|null>;onSelect:(day:string)=>void;onClose:(restoreFocus?:boolean)=>void}){
 const [activeDay,setActiveDay]=useState(value),[month,setMonth]=useState(value.slice(0,7));
 const panel=useRef<HTMLDivElement>(null),[position,setPosition]=useState<{left:number;top:number;maxHeight:number}|null>(null);
 const positioned=!!position;
 const monthLabel=calendarMonthLabel(month);
 const weeks=calendarWeeks(month);

 useLayoutEffect(()=>{
  function place(){
   const anchor=trigger.current?.getBoundingClientRect(),popup=panel.current;if(!anchor||!popup)return;
   const left=Math.max(12,Math.min(anchor.right-popup.offsetWidth,window.innerWidth-popup.offsetWidth-12));
   const below=Math.min(window.innerHeight-12,Math.max(12,anchor.bottom+8));
   const above=Math.max(12,Math.min(window.innerHeight-12,anchor.top-8));
   const belowSpace=window.innerHeight-12-below,aboveSpace=above-12;
   const naturalHeight=popup.scrollHeight+popup.offsetHeight-popup.clientHeight;
   const fitsBelow=naturalHeight<=belowSpace;
   const showBelow=fitsBelow||(naturalHeight>aboveSpace&&belowSpace>=aboveSpace);
   const maxHeight=showBelow?belowSpace:aboveSpace;
   const top=showBelow?below:above-Math.min(maxHeight,naturalHeight);
   setPosition({left,top,maxHeight});
  }
  place();window.addEventListener('resize',place);window.addEventListener('scroll',place,true);
  return()=>{window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true);};
 },[trigger]);
 useEffect(()=>{setActiveDay(value);setMonth(value.slice(0,7));},[value]);
 useLayoutEffect(()=>{panel.current?.querySelector<HTMLButtonElement>(`[data-day="${activeDay}"]`)?.focus({preventScroll:true});},[activeDay,month,positioned]);
 useEffect(()=>{
  const outside=(event:PointerEvent|FocusEvent)=>{const target=event.target as Node;if(!panel.current?.contains(target)&&!trigger.current?.contains(target))onClose();};
  const escape=(event:globalThis.KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();onClose(true);}};
  document.addEventListener('pointerdown',outside);document.addEventListener('focusin',outside);document.addEventListener('keydown',escape);
  return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('focusin',outside);document.removeEventListener('keydown',escape);};
 },[onClose,trigger]);

 function focusDay(day:string){setActiveDay(day);setMonth(day.slice(0,7));}
 function keyboard(event:KeyboardEvent<HTMLButtonElement>,day:string){
  const next=calendarKeyboardDay(day,event.key,event.shiftKey);
  if(next){event.preventDefault();focusDay(next);}
 }

 return <div ref={panel} id={id} className="todo-calendar" role="dialog" aria-label="选择待办日期" style={position||{visibility:'hidden'}}>
  <header className="todo-calendar-heading"><strong aria-live="polite">{monthLabel}</strong><div>
   <button type="button" aria-label="上个月" onClick={()=>focusDay(shiftCalendarMonth(activeDay,-1))}><ChevronUp size={18} aria-hidden="true"/></button>
   <button type="button" aria-label="下个月" onClick={()=>focusDay(shiftCalendarMonth(activeDay,1))}><ChevronDown size={18} aria-hidden="true"/></button>
  </div></header>
  <table role="grid" aria-label={monthLabel} data-month={month} className="todo-calendar-grid">
   <thead><tr>{['一','二','三','四','五','六','日'].map(day=><th scope="col" key={day} aria-label={'星期'+day}>{day}</th>)}</tr></thead>
   <tbody>{weeks.map(week=><tr key={week[0]}>{week.map(day=><td key={day} aria-selected={day===value}>
    <button type="button" data-day={day} data-outside-month={day.slice(0,7)!==month||undefined} aria-label={calendarDateLabel(day)} aria-current={day===today?'date':undefined} aria-pressed={day===value} tabIndex={day===activeDay?0:-1} onKeyDown={event=>keyboard(event,day)} onClick={()=>onSelect(day)}>{Number(day.slice(-2))}</button>
   </td>)}</tr>)}</tbody>
  </table>
  <footer><span>今天 · {calendarDateLabel(today)}</span><button type="button" onClick={()=>onSelect(today)}>返回今天</button></footer>
 </div>;
}
