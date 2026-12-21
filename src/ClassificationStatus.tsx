import {contractPost,contractGet} from './api';
import {randomId} from './randomId';
import {useEffect,useRef,useState} from 'react';
import NoteCategoryPicker from './NoteCategoryPicker';
import type {Note} from './types';
import type {NoteCategory} from './CategoryTools';

export default function ClassificationStatus({note,onUpdated,busy,onBusyChange}:{note:Note;onUpdated:(n:Note)=>void;busy:boolean;onBusyChange:(busy:boolean)=>void}){
 const [categories,setCategories]=useState<NoteCategory[]>([]),[error,setError]=useState(''),[loading,setLoading]=useState(true),[attempt,setAttempt]=useState(0);
 const operation=useRef({categoryId:'',revision:0,opId:randomId()});
 useEffect(()=>{
  let active=true;setLoading(true);
  void contractGet('getCategories','/categories').then(list=>{if(active){setCategories(list.items);setError('');}}).catch(e=>{if(active)setError((e as Error).message);}).finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[attempt]);
 async function update(categoryId:string){
  if(busy)return false;
  if(operation.current.categoryId!==categoryId||operation.current.revision!==note.revision)operation.current={categoryId,revision:note.revision,opId:randomId()};
  onBusyChange(true);setError('');
  try{
   await contractPost('postNotesCategories','/notes/categories',{opId:operation.current.opId,categoryId,notes:[{id:note.id,revision:note.revision}]});
   const next=await contractGet('getNotesByIdClassification',`/notes/${note.id}/classification`);
   onUpdated(next.note);return true;
  }catch(e){setError((e as Error).message);return false;}finally{onBusyChange(false);}
 }
 return <NoteCategoryPicker categories={categories} value={note.categoryId||''} disabled={busy} loading={loading} error={error} onRetry={()=>setAttempt(v=>v+1)} onSelect={update}/>;
}
