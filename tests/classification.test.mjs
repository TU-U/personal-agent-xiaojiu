import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('retiring note classification cancels legacy jobs and fences late writes without changing records',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'shiguang-classification-retired-'));
 Object.assign(process.env,{DATA_DIR:dir,SEED_DEMO:'false',WORKER_MODE:'true'});
 const {db,save,get}=await import('../server/store.mjs');
 const {fileJobs,fileHandlers,enqueueFileParse}=await import('../server/jobs/file-jobs.mjs');
 const {cancelLegacyClassificationJobs}=await import('../server/domain/notes/classification.mjs');
 const {ensureCategories,setCategories}=await import('../server/domain/notes/categories.mjs');
 try{
  ensureCategories();
  const note=save('note',{title:'保留已有分类',content:'原文',categoryId:'category-life',classification:{state:'ai',revision:1},attachments:[]});
  const legacy=['pending','running','failed'].map(state=>{
   const job=fileJobs.enqueue({key:state,kind:'classify-note',entityId:note.id,revision:note.revision});
   if(state!=='pending')fileJobs.claim(job.id,state,60000);
   if(state==='failed')fileJobs.fail(job.id,state,'旧错误');
   return job;
  });
  const other=fileJobs.enqueue({key:'other',kind:'parse-file',entityId:note.id,revision:note.revision});
  assert.equal(cancelLegacyClassificationJobs(),3);
  assert.equal(cancelLegacyClassificationJobs(),0);
  for(const job of legacy){assert.equal(fileJobs.get(job.id).state,'cancelled');assert.equal(fileJobs.retry(job.id),false);}
  assert.equal(fileJobs.finish(legacy[1].id,'running',{categoryId:'category-work'},()=>assert.fail('late result committed')),false);
  assert.equal(fileJobs.get(other.id).state,'pending');
  assert.deepEqual(get(note.id,'note'),note);
  setCategories({opId:'manual-after-removal',categoryId:'category-reading',notes:[{id:note.id,revision:note.revision}]});
  assert.equal(get(note.id,'note').categoryId,'category-reading');
  assert.equal(get(note.id,'note').content,'原文');
  const imported=save('note',{title:'文档',content:'',attachments:[{id:'pdf',key:'original.pdf',name:'original.pdf'}]});
  const parsed=enqueueFileParse(imported);fileJobs.claim(parsed.id,'parser',60000);
  assert.equal(fileJobs.finish(parsed.id,'parser',{content:'解析后正文',originalLength:5,truncated:false},fileHandlers['parse-file'].commit),true);
  assert.equal(get(imported.id,'note').categoryId,undefined);
  assert.equal(db.prepare("SELECT count(*) AS n FROM background_jobs WHERE kind='classify-note'").get().n,3);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});
