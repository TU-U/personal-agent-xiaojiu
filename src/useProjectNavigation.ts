import {useCallback,useEffect,useMemo,useState} from 'react';
import {contractGet} from './api';
import {buildProjectNavigation,type NavigationCategory,type NavigationProject} from './projectNavigation';
import type {Note} from './types';

const emptyNotes:Note[]=[];
export function useProjectNavigation(notes:Note[]|undefined,cursor:number|undefined,enabled:boolean) {
 const [projects,setProjects]=useState<NavigationProject[]>([]);
 const [categories,setCategories]=useState<NavigationCategory[]>([]);
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[version,setVersion]=useState(0);
 const reload=useCallback(()=>setVersion(v=>v+1),[]);
 useEffect(()=>{
  if(!enabled){setProjects([]);setCategories([]);return;}
  let active=true;
  setLoading(true);
  void Promise.allSettled([contractGet('getProjects','/projects'),contractGet('getCategories','/categories')]).then(([projectResult,categoryResult])=>{
   if(!active)return;
   const failures:string[]=[];
   if(projectResult.status==='fulfilled')setProjects(projectResult.value.items);else failures.push('项目加载失败');
   if(categoryResult.status==='fulfilled')setCategories(categoryResult.value.items);else failures.push('默认标签加载失败');
   setError(failures.join('，'));setLoading(false);
  });
  return()=>{active=false;};
 },[enabled,cursor,version]);
 const entries=useMemo(()=>buildProjectNavigation(notes||emptyNotes,projects,categories),[notes,projects,categories]);
 return {entries,projects,categories,loading,error,reload};
}
