import {test,expect} from '@playwright/test';
test('pet overdue summary expands the source task history without mixing task cards',async({page})=>{
 const base={revision:1,goal:'阅读',status:'running',supervisionStatus:'active',repeat:'daily',minutes:30,time:'20:00',requirement:'心得',plan:{goal:'阅读',conditions:'资料',steps:[],deliverable:'心得'},logs:[],outputs:[]};
 const tasks=[{...base,id:'history-task',title:'历史阅读任务'},{...base,id:'other-task',title:'另一个任务'}];
 const runs=[{id:'old-one',taskId:'history-task',day:'2026-01-01',status:'open',seconds:0,evidence:'',artifactId:'',timerAt:null,snapshotNotice:'服务恢复后补建'},{id:'old-two',taskId:'history-task',day:'2026-01-02',status:'open',seconds:0,evidence:'',artifactId:'',timerAt:null},{id:'other-run',taskId:'other-task',day:'2026-01-01',status:'open',seconds:0,evidence:'',artifactId:'',timerAt:null}];
 await page.route('**/api/v1/work-tasks',route=>route.fulfill({json:{tasks,runs}}));
 await page.route('**/api/v1/pet/reminders',route=>route.fulfill({json:{snapshot:'history',cursor:1,total:1,items:[{id:'workTask:history-task:overdue',sourceKind:'workTask',sourceId:'history-task',sourceRevision:1,occurrenceKey:'overdue',title:'历史阅读任务',message:'之前有 2 次任务记录还待处理',count:2,actionTarget:{page:'workTasks',id:'history-task',history:true}}]}}));
 await page.goto('/');await page.getByRole('button',{name:'进入演示空间'}).click();await expect(page.locator('.app-shell')).toBeVisible();await page.getByRole('button',{name:/小九现在/}).hover();await page.getByLabel('小九提示表').getByRole('button',{name:'查看：历史阅读任务',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'任务详情'});
 await expect(dialog).toBeVisible();await expect(dialog.getByRole('button',{name:/^执行历史/})).toHaveAttribute('aria-pressed','true');
 await expect(dialog.locator('.task-history-entry')).toHaveCount(2);
 await expect(dialog).not.toContainText('另一个任务');
 await dialog.locator('.task-history-entry').filter({has:page.locator('#run-old-one')}).locator('summary').first().click();
 await dialog.locator('#run-old-one').getByText('计时、证据与调整记录',{exact:true}).click();await expect(dialog.getByText('服务恢复后补建',{exact:true})).toBeVisible();
 await dialog.getByRole('button',{name:'关闭窗口'}).click();await expect(page.locator('.task-row')).toHaveCount(2);await expect(page.locator('.task-row .task-run-card')).toHaveCount(0);
});
