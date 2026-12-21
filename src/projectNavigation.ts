import type {components} from '../contracts/generated/types';
import type {Note} from './types';

export type NavigationProject = components['schemas']['Project'];
export type NavigationCategory = components['schemas']['Category'];
export type ProjectNavigationEntry = {
 key:string;
 name:string;
 projectIds:string[];
 categoryIds:string[];
 legacyNames:string[];
 count:number;
};

export const projectLabelKey=(name:string)=>name.normalize('NFKC').trim().toLocaleLowerCase();

export function matchesProjectEntry(note:Note,entry:ProjectNavigationEntry,categories:NavigationCategory[]) {
 const projectId=note.projectId||categories.find(category=>category.id===note.categoryId)?.projectId;
 return (!!projectId&&entry.projectIds.includes(projectId))||
  (!!note.categoryId&&entry.categoryIds.includes(note.categoryId))||
  entry.legacyNames.includes(note.project);
}

// Combine sidebar labels only; stable project membership and original records stay intact.
export function buildProjectNavigation(notes:Note[],projects:NavigationProject[],categories:NavigationCategory[]):ProjectNavigationEntry[] {
 const entries=new Map<string,ProjectNavigationEntry>();
 const entryFor=(name:string)=>{
  const key=projectLabelKey(name);
  let entry=entries.get(key);
  if(!entry){entry={key,name:name.trim(),projectIds:[],categoryIds:[],legacyNames:[],count:0};entries.set(key,entry);}
  return entry;
 };
 for(const category of [...categories].sort((a,b)=>a.sortOrder-b.sortOrder))entryFor(category.name).categoryIds.push(category.id);
 for(const project of projects)entryFor(project.name).projectIds.push(project.id);
 for(const note of notes){
  if(!note.project?.trim())continue;
  const entry=entryFor(note.project);
  if(!entry.legacyNames.includes(note.project))entry.legacyNames.push(note.project);
 }
 for(const entry of entries.values())entry.count=notes.filter(note=>matchesProjectEntry(note,entry,categories)).length;
 return [...entries.values()];
}
