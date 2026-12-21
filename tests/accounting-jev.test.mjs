import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAccountingClassifier} from '../server/domain/accounting/accounting-jev.mjs';

const choice=(choice,confidence=0.9,probability=0.96)=>({type:'choice',choice,confidence,probabilities:{[choice]:probability}});

test('Jev classifies bounded options with one native request per batch and sends only direction and description',async()=>{
 const bodies=[];
 const classifier=createAccountingClassifier({
  env:{TYPESAFE_API_KEY:'fixture-key'},providerAvailable:()=>true,complete:()=>assert.fail('general model was called'),
  request:async(url,options)=>{
   assert.equal(url,'https://api.typesafe.ai/v1/systemone');
   assert.equal(options.method,'POST');
   assert.equal(options.headers.Authorization,'Bearer fixture-key');
   const body=JSON.parse(options.body);bodies.push(body);
   return Response.json({answers:Object.fromEntries(Object.entries(body.state).map(([key,row])=>[key,
    row.描述==='未明' ? choice('unclear'):
    row.描述==='信心低' ? choice('category_0',0.2):
    row.描述==='跨组无效' ? choice('category_10'):
    row.描述==='竞争分类' ? choice('category_0',0.9,0.5):choice('category_0'),
   ]))});
  },
 });
 assert.equal(classifier.provider(),'jev');
 const expense={type:'expense',category:'',note:'食堂',amountCents:3550,sourceRef:'private-reference',date:'2026-10-08',merchant:'private-merchant'};
 const income={...expense,type:'income',note:'工资'};
 const rows=[expense,income,{...income,note:'跨组无效'},{...expense,note:'未明'},{...expense,note:'信心低'},{...expense,note:'竞争分类'},{...expense,note:''},...Array(21).fill(expense)];
 const result=await classifier.classify(rows);
 assert.equal(bodies.length,2);
 assert.equal(Object.keys(bodies[0].questions).length,25);
 assert.equal(Object.keys(bodies[1].questions).length,2);
 assert.equal(bodies[0].model,'jev-latest');
 assert.deepEqual(bodies[0].state.row_1,{收支:'支出',描述:'食堂'});
 assert.match(bodies[0].questions.row_1.criteria.category_0,/美食/);
 assert.match(bodies[0].questions.row_2.criteria.category_0,/工资/);
 assert.match(bodies[0].questions.row_2.instructions,/row_2/);
 assert.ok(!JSON.stringify(bodies).includes('private-'));
 assert.deepEqual(result.rows.slice(0,7).map(row=>row.category),['美食','工资','','','','','']);
 assert.equal(result.rows.at(-1).category,'美食');
 assert.match(result.notice,/手动核对/);
});

test('Jev configuration supports a pinned model and a failed request never falls back to the general model',async()=>{
 const classifier=createAccountingClassifier({
  env:{TYPESAFE_API_KEY:'fixture-key',ACCOUNTING_JEV_MODEL:'jev-1.16.0'},
  providerAvailable:()=>true,complete:()=>assert.fail('general model was called'),
  request:async(_url,options)=>{
   assert.equal(JSON.parse(options.body).model,'jev-1.16.0');
   return new Response('not exposed to the caller',{status:401});
  },
 });
 await assert.rejects(classifier.classify([{type:'expense',category:'',note:'食堂'}]),{status:502,message:/密钥无效/});
});

test('legacy classifier and manual entry remain available without a TypeSafe key',async()=>{
 const input=[{type:'expense',category:'',note:'食堂'}];
 const existing=createAccountingClassifier({env:{},providerAvailable:()=>true,complete:async()=>'[{"index":0,"category":"美食"}]'});
 assert.equal(existing.provider(),'existing');
 assert.equal((await existing.classify(input)).rows[0].category,'美食');
 const manual=createAccountingClassifier({env:{},providerAvailable:()=>false});
 assert.equal(manual.provider(),'manual');
 assert.equal((await manual.classify(input)).rows[0].category,'');
});
