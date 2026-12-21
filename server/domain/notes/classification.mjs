import {db,get,transaction} from '../../store.mjs';
import {fileJobs} from '../../jobs/file-jobs.mjs';

// Invalidate leases so a late result from an older worker cannot change a category.
export function cancelLegacyClassificationJobs(){
 return transaction(()=>{
  const jobs=db.prepare("SELECT id FROM background_jobs WHERE kind='classify-note' AND state IN ('pending','running','failed')").all();
  for(const job of jobs)fileJobs.cancel(job.id);
  return jobs.length;
 });
}

export function installClassification(app){
 cancelLegacyClassificationJobs();
 // Keep the read endpoint for clients reading existing category assignments.
 app.get('/api/notes/:id/classification',(req,res)=>{
  const note=get(req.params.id,'note');
  if(!note)throw Object.assign(new Error('记录不存在。'),{status:404});
  res.json({note,job:null});
 });
 app.post('/api/notes/:id/classification',()=>{
  throw Object.assign(new Error('记录 AI 自动分类已移除，请手动选择类别。'),{status:410});
 });
}
