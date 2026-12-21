import type {Page} from '@playwright/test';

export async function selectTodoDay(page:Page,day:string){
 await page.getByRole('button',{name:/^查看日期(?:，|$)/}).click();
 const calendar=page.getByRole('dialog',{name:'选择待办日期'});
 for(let i=0;i<240;i++){
  const target=calendar.locator(`[data-day="${day}"]`);
  if(await target.count()){await target.click();return;}
  const month=await calendar.getByRole('grid').getAttribute('data-month');
  await calendar.getByRole('button',{name:day.slice(0,7)<month!?'上个月':'下个月',exact:true}).click();
 }
 throw new Error('无法在日历中找到日期：'+day);
}

export async function returnToToday(page:Page){
 await page.getByRole('button',{name:/^查看日期(?:，|$)/}).click();
 await page.getByRole('dialog',{name:'选择待办日期'}).getByRole('button',{name:'返回今天',exact:true}).click();
}
