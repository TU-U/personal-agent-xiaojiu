import {useRef,useState,type RefObject} from 'react';
import {ApiError,contractPost} from './api';
import {randomId} from './randomId';
import {findPendingConversation,rememberPendingConversation,forgetPendingConversation,type PendingConversation} from './pendingConversation';
import {useChatProgress} from './useChatExecution';
import type {Conversation,ConversationReference,EventRecord,Note} from './types';

type Options={
 restored:PendingConversation|null;
 viewEpoch:RefObject<number>;
 ensureThread:()=>Promise<string>;
 activeThread:string|null;
 loadedThread:string|null;
 project:string;
 projectId:string;
 references:ConversationReference[];
 notes:Note[];
 events:EventRecord[];
 webSearch:boolean;
 onAnswer:(result:Conversation,text:string)=>void;
 onError:(message:string)=>void;
 onRefresh:()=>Promise<void>;
 onToast:(message:string)=>void;
};

export function useAssistantSend({
 restored,viewEpoch,ensureThread,activeThread,loadedThread,project,projectId,references,notes,events,webSearch,onAnswer,onError,onRefresh,onToast,
}:Options){
 const [busy,setBusy]=useState(false);
 const [runId,setRunId]=useState(restored?.payload.opId||null);
 const progress=useChatProgress(runId,busy);
 const sendLock=useRef(false);
 const pendingSend=useRef(restored);
 async function send(text:string,continueRunId?:string){
  continueRunId=continueRunId??(pendingSend.current?.payload.query===text?pendingSend.current.payload.continueRunId:undefined);
  if(!text.trim()||sendLock.current)return;
  const epoch=viewEpoch.current;
  sendLock.current=true;setBusy(true);onError('');
  let targetThread:string;try{targetThread=await ensureThread();}catch(cause){sendLock.current=false;setBusy(false);onError((cause as Error).message);return;}
  const key=JSON.stringify({query:text,continueRunId,project,...(projectId?{projectId}:{}),references:references.map(({id,kind})=>({id,kind})),threadId:targetThread});
  if(!pendingSend.current||pendingSend.current.key!==key){pendingSend.current=findPendingConversation(key);}
  if(!pendingSend.current){
   const refs=references.map(ref=>{const current=ref.kind==='note'?notes.find(n=>n.id===ref.id):ref.kind==='event'?events.find(e=>e.id===ref.id):undefined;return {id:ref.id,kind:ref.kind,revision:Math.max(ref.revision,current?.revision||0)};});
   pendingSend.current={key,references:[...references],payload:{query:text,project,projectId,webSearch,references:refs,threadId:targetThread,...(continueRunId?{continueRunId}:{}),opId:randomId()}};
  }
  const request=pendingSend.current;setRunId(request.payload.opId);if(!rememberPendingConversation(request))onToast('浏览器未能保留发送状态；当前页面仍可重试，请暂勿刷新。');sendLock.current=true;setBusy(true);onError('');
  try{
   if(activeThread&&loadedThread!==activeThread)throw new Error('话题历史尚未加载，请先重试加载，避免进入错误会话。');
   const result=await contractPost('postAsk','/ask',request.payload);
   forgetPendingConversation(request.payload.opId);if(pendingSend.current===request)pendingSend.current=null;
   if(viewEpoch.current===epoch)onAnswer(result,text);
   else onToast('回答已保存到原话题，可从话题目录查看。');
   await onRefresh();
  }catch(e){if(e instanceof ApiError&&[400,404,409,410,422].includes(e.status)){forgetPendingConversation(request.payload.opId);if(pendingSend.current===request)pendingSend.current=null;void onRefresh().catch(()=>{});}if(viewEpoch.current===epoch)onError((e as Error).message);else onToast('原话题发送未确认，请返回原话题重试。');}finally{sendLock.current=false;setBusy(false);}
 }
 return {busy,progress,send};
}
