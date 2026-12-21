import type {Page} from '../types';

export type TaskView='execution'|'events';
export function taskHash(view:TaskView='execution') {
  return view==='events'?'workTasks?view=events':'workTasks';
}
export function taskViewFromHash(hash=location.hash):TaskView {
  const value=hash.replace(/^#/,'');
  return value.split('?')[0]==='events'||new URLSearchParams(value.split('?')[1]||'').get('view')==='events'?'events':'execution';
}
export function pageHash(page:string) {
  return page==='events'?taskHash('events'):page;
}
export function pageFromHash(hash=location.hash):Page {
  const name=hash.replace(/^#/,'').split('?')[0];
  if(name==='events')return 'workTasks';
  return ['workTasks','library','calendar','assistant','artifacts','memories','settings','accounting'].includes(name)?name as Page:'library';
}
