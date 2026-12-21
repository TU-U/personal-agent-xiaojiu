import {test,expect} from '@playwright/test';
import {selectTodoDay,returnToToday} from './todo-calendar';

const dayOf=(value:Date)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(value);

test('yesterday rolls into today on sync and refresh without duplicate tasks',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:'进入演示空间'}).click();await expect(page.locator('.todo-panel')).toBeVisible();
 const today=dayOf(new Date()),yesterday=dayOf(new Date(Date.now()-86400000));
 const title='自动延续 '+Date.now();
 const response=await page.request.post('/api/v1/todos',{data:{title,day:yesterday}});expect(response.status()).toBe(201);
 const source=await response.json();
 // The changes feed must generate today's occurrence for already-open clients.
 const changes=await page.request.get('/api/v1/changes?since=0');expect(changes.ok()).toBe(true);
 const read=async()=>(await (await page.request.get('/api/v1/bootstrap')).json()).todos;
 const todayCopies=(todos:any[])=>todos.filter(todo=>todo.day===today&&todo.carriedRootId===source.id);
 const copies=todayCopies(await read());expect(copies).toHaveLength(1);const copy=copies[0];
 expect(copy.carriedFromDay).toBe(yesterday);
 await page.reload();await expect(page.locator('#todo-'+copy.id)).toContainText(title);
 await page.reload();expect(todayCopies(await read())).toHaveLength(1);
 await selectTodoDay(page,yesterday);await expect(page.locator('#todo-'+source.id)).toContainText(title);
 await expect(page.getByRole('button',{name:'加入今天：'+title,exact:true})).toBeDisabled();
 await returnToToday(page);
 await page.getByRole('button',{name:'完成：'+title,exact:true}).click();
 await expect(page.getByRole('button',{name:'重新打开：'+title,exact:true})).toHaveAttribute('aria-pressed','true');
 await page.reload();expect(todayCopies(await read())).toHaveLength(1);expect(todayCopies(await read())[0].done).toBe(true);
 await page.getByRole('button',{name:'删除：'+title,exact:true}).click();await expect(page.locator('#todo-'+copy.id)).toHaveCount(0);
 await page.reload();expect(todayCopies(await read())).toHaveLength(0);
});

test('six todos occupy five slots and the fifth keeps independent edit and completion controls',async({page},info)=>{
 const day=`2041-03-${info.project.name==='desktop'?'10':'11'}`;
 await page.clock.install({time:new Date(day+'T04:00:00Z')});
 await page.goto('/');await page.getByRole('button',{name:'进入演示空间'}).click();await expect(page.locator('.todo-panel')).toBeVisible();
 for(let i=1;i<=6;i++){
  const response=await page.request.post('/api/v1/todos',{data:{title:`收纳待办 ${i}`,day}});expect(response.status()).toBe(201);
 }
 await page.reload();
 const panel=page.locator('.todo-panel'),group=panel.getByRole('list',{name:'第五格中的待办'});
 await expect(panel.locator('.todo-list > li')).toHaveCount(5);
 await expect(group.locator(':scope > li')).toHaveCount(2);
 await expect(panel.locator('.todo-count')).toHaveText('6');
 await expect(page.getByRole('textbox',{name:/待办空位/})).toHaveCount(0);
 await expect(panel.locator('.todo-list > li').nth(4)).toContainText('2 项待办');
 const id=await group.locator(':scope > li').first().getAttribute('id');
 await group.getByRole('button',{name:/编辑待办：/}).first().click();
 const editor=panel.getByRole('textbox',{name:'编辑待办内容',exact:true});
 await editor.fill('第五格中修改后的待办');await editor.press('Enter');
 await expect(group).toContainText('第五格中修改后的待办');
 await page.reload();await expect(page.locator('#'+id)).toContainText('第五格中修改后的待办');
 await panel.screenshot({path:test.info().outputPath('five-slots-six-todos.png')});
 const bounds=await panel.boundingBox();expect(bounds!.x+bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
 await group.getByRole('button',{name:'完成：第五格中修改后的待办',exact:true}).click();
 await expect(panel.locator('.todo-count')).toHaveText('5');await expect(group.locator(':scope > li')).toHaveCount(2);
 await expect(page.locator('#'+id)).toHaveClass('done');
 await group.getByRole('button',{name:'删除：第五格中修改后的待办',exact:true}).click();
 await expect(group).toHaveCount(0);await expect(panel.locator('.todo-list > li')).toHaveCount(5);
 await panel.getByRole('button',{name:/删除：/}).first().click();
 await expect(panel.locator('.todo-list > li')).toHaveCount(4);await expect(page.getByRole('textbox',{name:/待办空位/})).toHaveCount(1);
});

test('midnight refresh requests the server rollover and keeps unfinished todos visible',async({page},info)=>{
 const day=`2042-03-${info.project.name==='desktop'?'10':'12'}`,next=`2042-03-${info.project.name==='desktop'?'11':'13'}`;
 await page.clock.install({time:new Date(day+'T23:59:50+08:00')});
 await page.goto('/');await page.getByRole('button',{name:'进入演示空间'}).click();await expect(page.locator('.todo-panel')).toBeVisible();
 const source=await (await page.request.post('/api/v1/todos',{data:{title:'跨日继续处理',day}})).json();
 await page.reload();await expect(page.locator('#todo-'+source.id)).toBeVisible();
 // Browser clock and server clock are independent. Model the server's new-day
 // response here; real rollover/persistence is exercised above and in domain tests.
 let refreshes=0;
 await page.route('**/api/v1/bootstrap',async route=>{
  refreshes++;
  const response=await route.fetch(),data=await response.json();
  data.todos.push({...source,id:'midnight-copy',day:next,carriedRootId:source.id,carriedFromId:source.id,carriedFromDay:day});
  await route.fulfill({response,json:data});
 });
 await page.clock.fastForward(31_000);
 await expect(page.locator('#todo-midnight-copy')).toContainText('跨日继续处理');expect(refreshes).toBeGreaterThan(0);
 await expect(page.locator('.todo-list > li, .todo-entry-slots > li')).toHaveCount(5);
});
