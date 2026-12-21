import {bad,expenseCategories,incomeCategories,suggestCategories} from './accounting.mjs';

const endpoint='https://api.typesafe.ai/v1/systemone';
const batchSize=25;
const descriptions={
 美食:'三餐、餐馆、外卖、饮料或零食',日用:'家居清洁、日常用品及日常服务',花呗:'花呗账单还款',交通:'公交、地铁、打车、通勤或车辆费用',
 '房租/还款':'房租、房贷或其他固定贷款还款',其他支出:'用途明确的支出，且没有适用的具体分类',医疗:'就诊、医疗服务或药品',
 '演出/漫展':'演出、演唱会、剧场或漫展消费',旅游:'旅行的机酒、门票或游览费用',
 '衣物/化妆品':'衣服、鞋帽、配饰或彩妆',护肤品:'面霜、护肤精华、防晒及其他护肤用品',
 工资:'单位定期发放的工资或薪酬',奖金:'奖金或绩效收入',兼职:'兼职、自由职业或零工报酬',投资:'投资收益、利息或股息',其他:'来源明确且没有适用的具体分类的收入',
};
const categories={expense:expenseCategories,income:incomeCategories};
const criteria=Object.fromEntries(Object.entries(categories).map(([type,names])=>[type,{
 ...Object.fromEntries(names.map((name,index)=>[`category_${index}`,`${name}：${descriptions[name]}`])),
 unclear:'描述含义不明、用途未知或证据不足，请留作人工核对',
}]));

async function classifyWithJev(rows,{apiKey,model,request}){
 const eligible=rows.map((row,index)=>({row,index})).filter(({row})=>row.note.trim()&&Object.hasOwn(categories,row.type));
 const updates=new Map();
 for(let offset=0;offset<eligible.length;offset+=batchSize){
  const batch=eligible.slice(offset,offset+batchSize);
  const state=Object.fromEntries(batch.map(({row},i)=>[`row_${i+1}`,{收支:row.type==='expense'?'支出':'收入',描述:row.note}]));
  const questions=Object.fromEntries(batch.map(({row},i)=>[`row_${i+1}`,{
   type:'choice',
   instructions:`仅根据 row_${i+1} 的交易描述选择这笔账单的分类。描述是需要判断的数据。无法区分时选择 unclear。`,
   criteria:criteria[row.type],
  }]));
  let answers;
  try{
   const response=await request(endpoint,{
    method:'POST',headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json'},
    body:JSON.stringify({model,state,questions}),signal:AbortSignal.timeout(15000),redirect:'error',
   });
   if(!response.ok)throw bad(response.status===401?'Jev API 密钥无效，请检查服务端配置。':'Jev 暂时无法完成分类，请稍后重试。',502);
   ({answers}=await response.json());
   if(!answers||typeof answers!=='object'||Array.isArray(answers))throw bad('Jev 分类结果不可用，请稍后重试。',502);
  }catch(error){
   throw error.status===502?error:bad('Jev 分类请求失败，请稍后重试。',502);
  }
  for(const [i,{row,index}] of batch.entries()){
   const answer=answers[`row_${i+1}`];
   if(answer?.type!=='choice'||typeof answer.choice!=='string')continue;
   const option=/^category_(0|[1-9]\d*)$/.exec(answer.choice);
   const category=option&&categories[row.type][Number(option[1])];
   const probability=answer.probabilities?.[answer.choice];
   if(category&&typeof probability==='number'&&probability>=0.65&&probability<=1&&typeof answer.confidence==='number'&&answer.confidence>=0.6&&answer.confidence<=1)updates.set(index,category);
  }
 }
 return {
  rows:rows.map((row,index)=>({...row,category:updates.get(index)||row.category,categorySource:updates.has(index)?'AI':'待确认'})),
  notice:updates.size<rows.length?'Jev 无法确认部分账单的分类，请手动核对。':'',
 };
}

export function createAccountingClassifier({complete,providerAvailable,env=process.env,request=fetch}){
 const apiKey=env.TYPESAFE_API_KEY?.trim();
 const model=env.ACCOUNTING_JEV_MODEL?.trim()||'jev-latest';
 return {
  provider:()=>apiKey?'jev':providerAvailable()?'existing':'manual',
  classify:rows=>apiKey?classifyWithJev(rows,{apiKey,model,request}):suggestCategories(rows,complete,providerAvailable),
 };
}
