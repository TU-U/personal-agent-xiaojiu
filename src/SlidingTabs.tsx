import {useLayoutEffect,useRef,type ComponentPropsWithoutRef} from 'react';
import './SlidingTabs.css';

type Props=ComponentPropsWithoutRef<'div'>&{value:string};

function positionIndicator(container:HTMLDivElement|null) {
  if(!container)return;
  const selected=container.querySelector<HTMLButtonElement>(':scope > button[aria-pressed="true"],:scope > button[aria-selected="true"]');
  const indicator=container.querySelector<HTMLSpanElement>(':scope > .sliding-tab-indicator');
  if(!indicator)return;
  if(!selected){delete indicator.dataset.ready;return;}
  const firstPlacement=!indicator.dataset.ready;
  if(firstPlacement)indicator.style.transition='none';
  indicator.style.setProperty('--tab-x',selected.offsetLeft+'px');
  indicator.style.setProperty('--tab-y',selected.offsetTop+'px');
  indicator.style.setProperty('--tab-width',selected.offsetWidth+'px');
  indicator.style.setProperty('--tab-height',selected.offsetHeight+'px');
  indicator.dataset.ready='true';
  if(firstPlacement){
    // Place the first selection immediately; only subsequent choices slide.
    indicator.getBoundingClientRect();
    indicator.style.removeProperty('transition');
  }
}

/** A shared selection surface follows the existing, accessible buttons. */
export default function SlidingTabs({value,className='',children,...props}:Props) {
  const ref=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{positionIndicator(ref.current);},[value]);
  useLayoutEffect(()=>{
    const container=ref.current;
    if(!container)return;
    const observer=new ResizeObserver(()=>positionIndicator(container));
    observer.observe(container);
    container.querySelectorAll(':scope > button').forEach(button=>observer.observe(button));
    return ()=>observer.disconnect();
  },[]);
  return <div {...props} ref={ref} className={'sliding-tabs '+className}>
    <span className="sliding-tab-indicator" aria-hidden="true"/>
    {children}
  </div>;
}
