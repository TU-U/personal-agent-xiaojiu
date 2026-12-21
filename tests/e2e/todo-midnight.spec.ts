import {test,expect} from '@playwright/test';
import {selectTodoDay} from './todo-calendar';
test.use({timezoneId:'America/Los_Angeles'});
test('midnight in Shanghai advances the daily view even in a different browser timezone',async({page})=>{
 await page.clock.install({time:new Date('2030-01-02T15:59:50Z')});
 await page.goto('/');await page.getByRole('button',{name:'进入演示空间'}).click();await expect(page.locator('.app-shell')).toBeVisible();
 const response=await page.request.post('/api/v1/todos',{data:{title:'跨日保留事项',day:'2030-01-02',done:true}});expect(response.ok()).toBe(true);const todo=await response.json();
 try{
  await page.reload();await expect(page.getByLabel('查看日期')).toHaveAttribute('title','当前日期：2030年1月2日');await expect(page.locator('#todo-'+todo.id)).toBeVisible();
  await page.clock.fastForward(31_000);await expect(page.getByLabel('查看日期')).toHaveAttribute('title','当前日期：2030年1月3日');await expect(page.locator('#todo-'+todo.id)).toHaveCount(0);
  await selectTodoDay(page,'2030-01-02');await expect(page.locator('#todo-'+todo.id)).toContainText('跨日保留事项');await expect(page.locator('#todo-'+todo.id).getByLabel('已完成',{exact:true})).toBeVisible();
 }finally{await page.request.delete('/api/v1/todos/'+todo.id,{data:{revision:todo.revision}});}
});
