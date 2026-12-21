import {useEffect,useRef,useState} from 'react';
import {contractGet} from './api';
import type {Conversation} from './types';

export const threadKey=(c:{id:string;threadId?:string})=>c.threadId||c.id;
export function useThreadHistory(activeThread:string|null,conversations:Conversation[],latest:Conversation|null){
 const [historyCursor,setHistoryCursor]=useState<string|null>(null),[olderBusy,setOlderBusy]=useState(false);const historyEpoch=useRef(0);
 const [loadedTurns,setLoadedTurns]=useState<Conversation[]>([]),[loadedThread,setLoadedThread]=useState<string|null>(null),[historyAttempt,setHistoryAttempt]=useState(0),[historyError,setHistoryError]=useState('');
 useEffect(()=>{const epoch=++historyEpoch.current;setLoadedThread(null);setLoadedTurns([]);setHistoryCursor(null);setOlderBusy(false);setHistoryError('');if(activeThread)void contractGet('getThreadsByIdTurns','/threads/'+activeThread+'/turns?limit=30').then(r=>{if(historyEpoch.current===epoch){setLoadedTurns(r.items);setHistoryCursor(r.nextCursor);setLoadedThread(activeThread);}}).catch(e=>{if(historyEpoch.current===epoch)setHistoryError(e.message);});return()=>{historyEpoch.current++;};},[activeThread,historyAttempt]);
 async function loadOlder(){if(!activeThread||!historyCursor||olderBusy)return;const epoch=historyEpoch.current;setOlderBusy(true);setHistoryError('');try{const r=await contractGet('getThreadsByIdTurns','/threads/'+activeThread+'/turns?limit=30&cursor='+encodeURIComponent(historyCursor));if(historyEpoch.current===epoch){setLoadedTurns(old=>[...new Map([...old,...r.items].map(t=>[t.id,t])).values()]);setHistoryCursor(r.nextCursor);}}catch(e){if(historyEpoch.current===epoch)setHistoryError((e as Error).message);}finally{if(historyEpoch.current===epoch)setOlderBusy(false);}}
 const turns=activeThread?[...new Map([...loadedTurns.filter(c=>threadKey(c)===activeThread).map(c=>conversations.find(current=>current.id===c.id&&current.revision>c.revision)||c),...(latest&&threadKey(latest)===activeThread?[latest]:[])].map(c=>[c.id,c])).values()].sort((a,b)=>a.createdAt.localeCompare(b.createdAt)):[];
 return {historyCursor,olderBusy,loadedThread,historyError,reloadHistory:()=>setHistoryAttempt(value=>value+1),loadOlder,turns};
}
