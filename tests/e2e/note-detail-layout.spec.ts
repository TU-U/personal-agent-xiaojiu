import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {openNoteMore} from './note-detail-tools';

test.use({reducedMotion:'reduce'});

test('record detail keeps its footer visible and preserves text, attachments and editor layout',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:'进入演示空间',exact:true}).click();
 await expect(page.locator('.app-shell')).toBeVisible();
 const title='详情排版核对 '+Date.now();
 const content='# 一段值得留下的记录\n\n'+Array.from({length:45},(_,i)=>`第 ${i+1} 段：正文需要完整显示，较长的内容在弹窗内部滚动。`).join('\n\n')+'\n\n| 项目 | 状态 |\n| --- | --- |\n| 排版 | 待核对 |';
 const created=await page.request.post('/api/v1/notes',{data:{title,content,project:'资料与生活记录',tags:['灵感','一个较长的标签用于检查换行']}});expect(created.ok()).toBeTruthy();
 let note=await created.json();const image=await readFile('tests/fixtures/sample.png');
 for(const name of ['图片说明一.png','图片说明二.png']){const response=await page.request.post(`/api/v1/notes/${note.id}/images`,{multipart:{revision:String(note.revision),images:{name,mimeType:'image/png',buffer:image}}});expect(response.ok()).toBeTruthy();note=await response.json();}
 await page.reload();await page.getByRole('button',{name:`查看记录：${title}`,exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'记录详情',exact:true}),scroll=dialog.locator('.reader-scroll-area'),footer=dialog.locator('.reader-actions');
 await expect(dialog).toHaveClass(/note-editor-dialog/);await expect(dialog).toHaveClass(/note-reader-dialog/);
 await expect(dialog.locator('.attachment img')).toHaveCount(2);await expect(dialog.locator('.file-download')).toHaveCount(2);
 await dialog.locator('.attachment img').evaluateAll(images=>Promise.all(images.map(image=>(image as HTMLImageElement).decode())));
 const geometry=()=>dialog.evaluate(el=>({width:el.clientWidth,scrollWidth:el.scrollWidth,height:el.clientHeight,scrollHeight:el.scrollHeight}));
 const bounds=await geometry();expect(bounds.scrollWidth).toBe(bounds.width);expect(bounds.scrollHeight).toBe(bounds.height);
 const footerBefore=await footer.boundingBox();await scroll.evaluate(el=>{el.scrollTop=el.scrollHeight;});
 expect(await footer.boundingBox()).toEqual(footerBefore);await expect(footer.getByRole('button',{name:'编辑',exact:true})).toBeInViewport();
 await expect(dialog.locator('.attachment img').last()).toBeInViewport();
 await dialog.getByRole('button',{name:'原文排版',exact:true}).click();await expect(dialog.locator('.note-original')).toHaveText(content);
 expect(await dialog.locator('.note-original').evaluate(el=>el.textContent)).toBe(content);
 await openNoteMore(page);await expect(dialog.getByRole('button',{name:'AI 归纳',exact:true})).toBeVisible();
 await page.keyboard.press('Escape');await expect(dialog).toBeVisible();await expect(dialog.getByRole('button',{name:'更多记录操作',exact:true})).toBeFocused();
 await page.route(`**/notes/${note.id}/summarize`,route=>route.fulfill({status:503,json:{error:'归纳暂不可用，请稍后重试。'}}));
 await openNoteMore(page);await dialog.getByRole('button',{name:'AI 归纳',exact:true}).click();await expect(dialog.locator('.reader-feedback')).toContainText('归纳暂不可用');await expect(dialog.locator('.reader-feedback')).toBeInViewport();
 await openNoteMore(page);await dialog.getByRole('button',{name:'删除记录',exact:true}).click();await expect(dialog.locator('.confirm-inline')).toBeVisible();await dialog.getByRole('button',{name:'取消',exact:true}).click();
 const frame=await dialog.boundingBox();await footer.getByRole('button',{name:'编辑',exact:true}).click();await expect(dialog.getByLabel('记录内容',{exact:true})).toHaveValue(content);expect(await dialog.boundingBox()).toEqual(frame);
 await dialog.getByRole('button',{name:'关闭窗口',exact:true}).click();
});

test('narrow record detail keeps controls and long attachment names within the dialog',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:'进入演示空间',exact:true}).click();await expect(page.locator('.app-shell')).toBeVisible();
 const title=`${'长标题与附件排版检查'.repeat(12)} ${test.info().project.name}`;
 const response=await page.request.post('/api/v1/notes',{data:{title,content:'记录正文。\n\n'+('很长的连续内容'.repeat(50)),project:'较长的项目标签'.repeat(8),tags:['标签'.repeat(15)]}});expect(response.ok()).toBeTruthy();const note=await response.json();
 const attached=await page.request.post(`/api/v1/notes/${note.id}/images`,{multipart:{revision:String(note.revision),images:{name:'长附件文件名'.repeat(18)+'.png',mimeType:'image/png',buffer:await readFile('tests/fixtures/sample.png')}}});expect(attached.ok()).toBeTruthy();
 for(const width of [390,320]){
  await page.setViewportSize({width,height:780});await page.reload();await page.getByRole('button',{name:`查看记录：${title}`,exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'记录详情',exact:true});
  const dimensions=await dialog.evaluate(el=>[el,...el.querySelectorAll('.reader-scroll-area,.reader-actions,.attachment,.reader-text-surface')].map(node=>({client:node.clientWidth,scroll:node.scrollWidth})));
  for(const size of dimensions)expect(size.scroll).toBeLessThanOrEqual(size.client+1);
  await expect(dialog.getByRole('button',{name:'编辑',exact:true})).toBeInViewport();
  await openNoteMore(page);const menu=dialog.getByRole('group',{name:'记录更多操作',exact:true});await expect(menu).toBeInViewport();
  const menuBox=await menu.boundingBox(),dialogBox=await dialog.boundingBox();expect(menuBox!.x).toBeGreaterThanOrEqual(dialogBox!.x);expect(menuBox!.x+menuBox!.width).toBeLessThanOrEqual(dialogBox!.x+dialogBox!.width);
  await page.keyboard.press('Escape');await expect(dialog).toBeVisible();await dialog.getByRole('button',{name:'关闭窗口',exact:true}).click();
 }
});
