import {installChatPolicy,threadWebPolicy} from './chat-policy.mjs';
import {startChatRun,chatRun,writeChatRun} from './chat-budget.mjs';
import {runChatAgent,recoverChatRun} from './chat-agent.mjs';
import {updateAiContext} from '../core/ai-context.mjs';
import {conversationSourceIssue} from './conversation-source-state.mjs';
import {conversationSourceExcerpt} from './conversation-source-excerpt.mjs';
import {conversationScope} from './conversation-scope.mjs';
import {memoryApplies} from '../retrieval/retrieval-scope.mjs';
import {refreshMemoryCandidates,saveMemoryTurn} from '../domain/memory/memory-lifecycle.mjs';
import {reviewMemoryBatch,editMemoryProposal} from '../domain/memory/memory-review.mjs';
import {conversationRequest} from './conversation-requests.mjs';
import {installSourceThreads,threadUnavailable,markThreadDeleted} from './source-threads.mjs';
import {threadContext,updateThreadContext,assembleThreadContext,threadHistorySignature} from './thread-context.mjs';
import {randomUUID} from 'node:crypto';
import {all,get,save,remove,transaction} from '../store.mjs';
import {answer,providerAvailable} from '../ai/engine.mjs';
import {prepareSearchBrief} from '../ai/web/search-brief.mjs';

export function installConversation(app,{fail,validString,requireRevision}){
 function resolveConversationReferences(references=[],query=''){
  if(!Array.isArray(references)||references.length>5||references.some(ref=>!ref||!['note','event','libraryFile'].includes(ref.kind)||!validString(ref.id,80)||!/^[0-9a-f-]{36}$/i.test(ref.id)))throw fail('最多引用 5 条已有记录或要事。');
  if(new Set(references.map(ref=>`${ref.kind}:${ref.id}`)).size!==references.length)throw fail('不能重复引用同一条资料。');
  return references.map(ref=>{
   const entity=get(ref.id,ref.kind);if(!entity)throw fail('引用的记录或要事已删除，请移除后重试。',404);if(ref.revision!==undefined&&(!Number.isInteger(ref.revision)||ref.revision!==entity.revision))throw fail('引用资料版本已变化，请刷新后重新发送。',409);
   const issue=conversationSourceIssue(entity,ref.kind);if(issue)throw fail(`「${entity.title}」${issue}`,422);
   return {id:entity.id,kind:ref.kind,title:entity.title,...conversationSourceExcerpt(entity,ref.kind,query),revision:entity.revision,createdAt:entity.createdAt};
  });
 }
 app.post('/api/search-brief',async(req,res)=>{
  if(!validString(req.body.query,2000)||!req.body.query.trim())throw fail('先输入想搜索的问题。');
  const selectedSources=resolveConversationReferences(req.body.references,req.body.query.trim());
  const history=req.body.threadId?all('conversation').filter(turn=>(turn.threadId||turn.id)===req.body.threadId).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)).slice(-6):[];
  if(req.body.threadId&&(threadUnavailable(req.body.threadId)||(!history.length&&!get(req.body.threadId,'thread'))))throw fail('会话不存在或已删除。',404);
  res.json(await prepareSearchBrief(req.body.query.trim(),selectedSources,history,{summary:req.body.threadId?threadContext(req.body.threadId).text:''}));
 });
 installSourceThreads(app);
 installChatPolicy(app);
 app.get('/api/threads/:id/context',(req,res)=>res.json(threadContext(req.params.id)));
 app.post('/api/threads/:id/context',async(req,res)=>res.json(await updateThreadContext(req.params.id)));
 app.post('/api/ask',async(req,res)=>{const response=await conversationRequest(req.body,async commit=>{
  if(!validString(req.body.query,2000)||!req.body.query.trim())throw fail('先输入你想问的问题。');if(!validString(req.body.project||'',80))throw fail('项目名称无效。');
  if(req.body.webSearch!==undefined&&typeof req.body.webSearch!=='boolean')throw fail('联网分析选项无效。');
  if(req.body.continueRunId!==undefined&&(!validString(req.body.continueRunId,100)||req.body.continueRunId.length<8))throw fail('继续执行标识无效。');
  const selectedSources=resolveConversationReferences(req.body.references,req.body.query.trim());
  const requestedThread=req.body.threadId;
  if(requestedThread!==undefined&&(!validString(requestedThread,80)||!/^[0-9a-f-]{36}$/i.test(requestedThread)))throw fail('会话标识无效。');
  const existing=requestedThread?all('conversation').filter(c=>(c.threadId||c.id)===requestedThread).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)):[];
  if(requestedThread&&(threadUnavailable(requestedThread)||(!existing.length&&!get(requestedThread,'thread'))))throw fail('会话不存在或已删除，请新建会话。',404);
  const previousRun=req.body.opId?chatRun(req.body.opId):null;
  const threadId=requestedThread||previousRun?.threadId||randomUUID();
  updateAiContext({threadId});
  const retrievalContext=conversationScope(req.body,threadId);
  const threadTitle=existing[0]?.threadTitle||existing[0]?.query.slice(0,40)||req.body.query.trim().slice(0,40);
  const assembled=assembleThreadContext(threadId);
  let result,proposals,runId;
  if(providerAvailable()){
   runId=req.body.opId||randomUUID();
   if(!get(threadId,'thread')&&!get('thread-state:'+threadId,'thread'))save('thread',{id:get(threadId)?'thread-state:'+threadId:threadId,threadId,title:threadTitle,status:'active'});
   if(previousRun)recoverChatRun(runId);
   startChatRun(runId,req.body,threadId,{historyRevision:assembled.usage.historyRevision});
   const answerResult=await runChatAgent({id:runId,query:req.body.query.trim(),scope:retrievalContext,history:assembled.history,summary:assembled.text,selectedSources});
   ({proposals,...result}=answerResult);
  }else{
   if(req.body.webSearch)throw fail('联网分析需要先连接 AI 模型。',422);
   result=await answer(req.body.query.trim(),retrievalContext.project,assembled.history,selectedSources,[],assembled.text,retrievalContext);
   proposals={items:[],notice:'未配置 AI 模型，本轮没有生成记忆候选。'};
  }
  const validSources=result.sources.filter(s=>{if(s.kind==='web')return true;const entity=get(s.id,s.kind==='memory'?'memory':s.kind==='event'?'event':s.kind==='libraryFile'?'libraryFile':'note');return entity&&entity.revision===s.revision&&(s.kind!=='memory'||memoryApplies(entity,retrievalContext));});
  if(validSources.length!==result.sources.length)throw fail('回答期间有来源记录被删除，请重新提问。',409);
  const conversation=commit(()=>{conversationScope(retrievalContext,threadId);if(threadHistorySignature(threadId)!==assembled.usage.historyRevision)throw fail('回答期间话题历史已变化，请重新提问。',409);if(threadUnavailable(threadId))throw fail('会话已删除，本轮未保存。',410);for(const source of selectedSources){const current=get(source.id,source.kind);if(!current||current.revision!==source.revision)throw fail('讨论期间引用资料已变化，请重新提问。',409);}for(const source of result.sources){if(source.kind==='web')continue;const entity=get(source.id,source.kind||'note');if(!entity||entity.revision!==source.revision||(source.kind==='memory'&&!memoryApplies(entity,retrievalContext)))throw fail('保存回答前有引用来源或记忆已变化，请重新提问。',409);}const saved=saveMemoryTurn({contextUsage:assembled.usage,threadId,threadTitle,project:retrievalContext.project,projectId:retrievalContext.projectId,query:req.body.query.trim(),references:selectedSources.map(({id,kind,title,revision})=>({id,kind,title,revision})),webSearch:threadWebPolicy(threadId).webSearch,...result,memoryProposals:proposals.items,memoryNotice:proposals.notice,memoryReview:proposals.items.length?'pending':'none'});if(runId)writeChatRun({...chatRun(runId),conversationId:saved.id});return saved;});return conversation;
 });res.json(response);});
 app.get('/api/conversations/:id',(req,res)=>{const initial=get(req.params.id,'conversation');if(!initial)throw fail('会话轮次不存在或已删除。',404);if(threadUnavailable(initial.threadId||initial.id))throw fail('会话已删除。',410);refreshMemoryCandidates(initial.threadId||initial.id);res.json(get(initial.id,'conversation'));});
 app.patch('/api/conversations/:id/memory-proposals/:index',(req,res)=>res.json(editMemoryProposal(req.params.id,Number(req.params.index),req.body)));
 app.post('/api/conversations/:id/memory-review',async(req,res)=>res.json(await reviewMemoryBatch(req.params.id,req.body)));
 app.delete('/api/conversations/:id',(req,res)=>{transaction(()=>remove(req.params.id,'conversation',requireRevision(req)));res.json({ok:true});});
 app.delete('/api/threads/:id',(req,res)=>{const turns=all('conversation').filter(c=>(c.threadId||c.id)===req.params.id);if(!turns.length&&!get(req.params.id,'thread'))throw fail('会话不存在或已删除。',404);transaction(()=>{markThreadDeleted(req.params.id);for(const turn of turns)remove(turn.id,'conversation',turn.revision);});res.json({ok:true});});
}
