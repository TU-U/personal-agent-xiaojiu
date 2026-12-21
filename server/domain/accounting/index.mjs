import multer from 'multer';
import {all,remove,transaction} from '../../store.mjs';
import {saveAccountingTransaction} from './accounting-transactions.mjs';
import {installAccountingStatistics} from './accounting-statistics.mjs';
import {installAccountingSettings} from './accounting-settings.mjs';
import {installAccountingClassification} from './accounting-classification.mjs';
import {installAccountingReview} from './accounting-import-review.mjs';
import {installAccountingImports} from './accounting-imports.mjs';
import {createAccountingClassifier} from './accounting-jev.mjs';

export function installAccounting(app,{complete,providerAvailable,requireRevision}){
 app.get('/api/transactions',(_req,res)=>res.json({transactions:all('transaction').sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt.localeCompare(a.createdAt))}));
 app.post('/api/transactions',(req,res)=>res.status(201).json(saveAccountingTransaction(null,req.body)));
 app.patch('/api/transactions/:id',(req,res)=>res.json(saveAccountingTransaction(req.params.id,req.body)));
 app.delete('/api/transactions/:id',(req,res)=>{transaction(()=>remove(req.params.id,'transaction',requireRevision(req)));res.json({ok:true});});
 installAccountingSettings(app);
 const classifier=createAccountingClassifier({complete,providerAvailable});
 installAccountingStatistics(app,classifier);
 const accountingUpload=multer({storage:multer.memoryStorage(),limits:{fileSize:12*1024*1024,files:1}});
 installAccountingImports(app,accountingUpload);
 installAccountingReview(app,{classifier});
 installAccountingClassification(app,{classifier});
 app.post(['/api/transactions/import/preview','/api/transactions/import/commit'],(_req,res)=>res.status(410).json({error:'旧导入接口已替换，请刷新网页后使用账单导入与核对。'}));
 app.post('/api/transactions/ocr',(_req,res)=>res.status(410).json({error:'截图识别已移到导入与核对入口，请刷新网页；新流程会保留原图。'}));
}
