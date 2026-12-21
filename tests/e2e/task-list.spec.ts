import {test,expect} from '@playwright/test';

test('task list separates states and keeps details out of the list',async({page})=>{
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const base={revision:1,goal:'专注完成一件事',executionMode:'supervision',status:'supervising',supervisionStatus:'active',repeat:'once',minutes:30,startTime:'09:00',time:'20:00',requirement:'提交三条心得',plan:{goal:'专注完成一件事',conditions:'准备阅读材料',steps:['阅读','整理心得'],deliverable:'三条心得'},logs:[],outputs:[]};
 const tasks=[{...base,id:'ready',title:'读一章书，整理三个要点'},{...base,id:'active',title:'继续完善 PersonalAgent 的任务页面'},{...base,id:'review',title:'整理这周的学习笔记'},{...base,id:'draft',title:'给下周安排一次户外活动',status:'draft'},{...base,id:'cancelled',title:'已经取消的旧计划',status:'cancelled'},{...base,id:'done',title:'本次已经验收完成的任务'},{...base,id:'daily',title:'每日阅读：今天尚未开始',repeat:'daily'}];
 const run={day:today,status:'open',seconds:0,evidence:'',artifactId:'',timerAt:null,conditionsSnapshot:{minimumSeconds:1800,conditions:[{id:'summary',description:'提交三条心得'}]}};
 const runs=[{...run,id:'run-ready',taskId:'ready'},{...run,id:'run-active',taskId:'active',status:'review',timerAt:new Date().toISOString(),seconds:600},{...run,id:'run-review',taskId:'review',status:'review',finishedAt:new Date().toISOString()},{...run,id:'run-cancelled',taskId:'cancelled',reminded:true},{...run,id:'run-done',taskId:'done',status:'completed'},{...run,id:'run-daily',taskId:'daily',status:'completed',day:'2026-01-01'}];
 await page.route('**/api/v1/work-tasks',route=>route.fulfill({json:{tasks,runs}}));
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/#workTasks');await page.getByRole('button',{name:'进入演示空间'}).click();await expect(page.locator('.task-row')).toHaveCount(7);await expect(page.getByRole('table',{name:'执行任务列表'}).getByRole('columnheader')).toHaveCount(6);
 await expect(page.locator('.task-row .task-progress')).toHaveCount(0);await expect(page.locator('#task-cancelled').getByText('已取消',{exact:true})).toBeVisible();
 await expect(page.locator('#task-daily').getByText('等待下次执行',{exact:true})).toBeVisible();
 const filters=page.getByRole('group',{name:'按任务状态筛选'});
 await filters.getByRole('button',{name:/^待验收/}).click();await expect(page.locator('.task-row')).toHaveCount(1);await expect(page.locator('#task-review')).toBeVisible();
 await page.getByRole('searchbox',{name:'搜索任务'}).fill('找不到的任务');await expect(page.getByText('这里还没有任务',{exact:true})).toBeVisible();await page.getByRole('button',{name:'查看全部任务',exact:true}).click();
 await page.getByRole('searchbox',{name:'搜索任务'}).fill('personalagent');await expect(page.locator('.task-row')).toHaveCount(1);
 await page.locator('#task-active').getByRole('button',{name:'任务详情',exact:true}).click();const detail=page.getByRole('dialog',{name:'任务详情'});await expect(detail.getByRole('button',{name:'暂停计时',exact:true})).toBeVisible();await expect(detail.getByRole('button',{name:'结束本次任务，进入验收',exact:true})).toBeVisible();await expect(detail.locator('.task-run-card')).toHaveCount(1);
 await detail.getByRole('button',{name:'计划与要求',exact:true}).click();await expect(detail.getByRole('heading',{name:'完成标准',exact:true})).toBeVisible();await detail.getByRole('button',{name:'关闭窗口'}).click();await page.getByRole('button',{name:'清除任务搜索'}).click();
 await page.screenshot({path:'/tmp/my-tasks-mixed.png',fullPage:true});
 await page.setViewportSize({width:1024,height:900});await expect(page.locator('.task-row')).toHaveCount(7);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 const row=page.locator('#task-review');const title=await row.locator('.task-row-title').boundingBox(),action=await row.locator('.task-row-actions').boundingBox();expect(title&&action&&(title.x+title.width<=action.x||title.y+title.height<=action.y)).toBeTruthy();
 expect(errors).toEqual([]);
});
