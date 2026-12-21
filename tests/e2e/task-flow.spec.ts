import {test,expect} from '@playwright/test';
import {createServer} from 'node:http';

test('a task stays in one workflow from plan through finish, acceptance and its own recap',async({page})=>{
 const calls:{kind:string;input:any}[]=[];
 const model=createServer(async(req,res)=>{
  let body='';for await(const chunk of req)body+=chunk;
  const data=JSON.parse(body),system=data.messages[0].content,input=JSON.parse(data.messages[1].content);
  const kind=system.includes('规划助手')?'plan':system.includes('验收任务证据')?'evidence':system.includes('任务复盘助手')?'recap':'unexpected';
  calls.push({kind,input});
  const result=kind==='plan'?{goal:input.goal,conditions:'阅读材料已准备',steps:['阅读','写下三条心得'],deliverable:'三条心得'}:kind==='evidence'?{results:input.conditions.map((condition:any)=>({conditionId:condition.id,status:'satisfied',reason:'本次提交了三条心得',evidence:[{sourceId:'text',quote:input.sources.find((item:any)=>item.id==='text').content}]}))}:kind==='recap'?{items:input.items.map((item:any)=>({runId:item.id,advice:'下次把本次三条心得用于一个实际例子。'}))}:{tool:'wait_external',reason:'不应自动执行代理循环'};
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(result)},finish_reason:'stop'}]}));
 });
 await new Promise<void>(resolve=>model.listen(0,'127.0.0.1',resolve));
 const port=(model.address() as {port:number}).port,errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.goto('/#workTasks');await page.getByRole('button',{name:'进入演示空间'}).click();await expect(page.locator('.app-shell')).toBeVisible();
  await page.request.patch('/api/v1/settings',{data:{provider:{baseUrl:`http://127.0.0.1:${port}`,model:'task-flow-fixture',apiKey:'fixture-key'}}});
  await page.request.post('/api/v1/work-tasks/settings',{data:{quietStart:0,quietEnd:0}});
  await expect(page.getByText('提醒设置',{exact:true})).toHaveCount(0);await expect(page.getByText('每日复盘',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'新建任务',exact:true}).click();
  const form=page.locator('.task-create-form');await form.getByRole('textbox',{name:'想完成什么',exact:true}).fill('阅读任务的一条龙流程');await form.getByRole('textbox',{name:'完成要求',exact:true}).fill('写出三条心得');
  const saved=page.waitForResponse(response=>response.url().endsWith('/api/v1/work-tasks')&&response.request().method()==='POST');await form.getByRole('button',{name:'生成待确认计划',exact:true}).click();
  const response=await saved;expect(response.ok()).toBeTruthy();const task=await response.json();expect(task.executionMode).toBe('supervision');
  const card=page.locator('#task-'+task.id);
  const plan=page.getByRole('dialog',{name:'任务详情'});await plan.getByRole('button',{name:'确认计划，准备开始',exact:true}).click();await expect(plan).toBeHidden();
  await card.getByRole('button',{name:'开始任务',exact:true}).click();await expect(card.getByText('执行中',{exact:true})).toBeVisible();
  await card.getByRole('button',{name:'结束任务',exact:true}).click();
  const review=page.getByRole('dialog',{name:'本次任务验收'});await expect(review).toBeVisible();
  const state=await(await page.request.get('/api/v1/work-tasks')).json(),run=state.runs.find((run:any)=>run.taskId===task.id);
  expect(run.finishedAt).toBeTruthy();expect(run.timerAt).toBeNull();expect(run.status).toBe('review');
  const reminders=await(await page.request.get('/api/v1/pet/reminders')).json();expect(reminders.items.find((item:any)=>item.sourceId===run.id)?.message).toContain('执行已结束');
  expect(calls.filter(call=>call.kind==='unexpected')).toHaveLength(0);
  await review.getByRole('textbox',{name:'说明与总结',exact:true}).fill('三条心得：先明确目标，再提交证据，最后人工确认。');await review.getByRole('button',{name:'检查证据',exact:true}).click();
  await expect(review.getByRole('heading',{name:'本次验收结果'})).toBeVisible();await review.getByRole('button',{name:'确认完成，进入复盘',exact:true}).click();await expect(review).toBeHidden();
  const recap=page.getByRole('dialog',{name:'任务详情'}).locator('.task-recap');await expect(recap).toHaveAttribute('open','');await expect(recap).toContainText('已验收并确认完成');
  // A second task on the same day must never enter this task's recap context.
  const other=await(await page.request.post('/api/v1/work-tasks',{data:{goal:'另一个任务不能混入',executionMode:'supervision'}})).json();await page.request.post(`/api/v1/work-tasks/${other.id}/action`,{data:{action:'start'}});
  await recap.getByRole('button',{name:'生成本次 AI 复盘',exact:true}).click();await expect(recap).toContainText('下次把本次三条心得用于一个实际例子。');
  const recapCall=calls.find(call=>call.kind==='recap');expect(recapCall?.input.runId).toBe(run.id);expect(recapCall?.input.items.map((item:any)=>item.taskId)).toEqual([task.id]);
  await page.reload();await page.locator('#task-'+task.id).getByRole('button',{name:'查看复盘',exact:true}).click();const restored=page.getByRole('dialog',{name:'任务详情'}).locator('.task-recap');await expect(restored).toContainText('下次把本次三条心得用于一个实际例子。');
  await page.screenshot({path:'/tmp/task-flow-completed.png',fullPage:true});expect(errors).toEqual([]);
 }finally{await page.request.patch('/api/v1/settings',{data:{provider:{baseUrl:'',model:'',clearKey:true}}}).catch(()=>{});model.closeAllConnections();await new Promise<void>(resolve=>model.close(()=>resolve()));}
});
