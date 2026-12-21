import type {Page} from '@playwright/test';

export async function openAssistantTools(page:Page){
 const trigger=page.getByRole('button',{name:'输入工具',exact:true});
 if(await trigger.getAttribute('aria-expanded')!=='true')await trigger.click();
 return page.getByRole('region',{name:'输入工具面板',exact:true});
}

export async function openAssistantResearch(page:Page){
 await openAssistantTools(page);
 await page.getByRole('button',{name:'快速学习与调研',exact:true}).click();
 return page.getByRole('dialog',{name:'快速学习与调研',exact:true});
}
