import type {Page} from '@playwright/test';

export async function openNoteMore(page:Page){
 const button=page.getByRole('button',{name:'更多记录操作',exact:true});
 if(await button.getAttribute('aria-expanded')!=='true')await button.click();
}
