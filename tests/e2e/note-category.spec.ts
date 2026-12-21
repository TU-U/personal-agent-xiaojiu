import {test,expect} from '@playwright/test';
import {openNoteMore} from './note-detail-tools';

test.use({reducedMotion:'reduce'});

test('new and edited note categories survive a failed save and produce one correction per change',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:'进入演示空间'}).click();await page.getByRole('button',{name:/记一条/}).click();
 const dialog=page.getByRole('dialog');await dialog.getByLabel('记录标题').fill('手动归类记录');await dialog.getByLabel('记录内容').fill('失败时保留原文');await dialog.getByRole('button',{name:/^记录类别：/}).click();await dialog.getByRole('option',{name:'生活',exact:true}).click();
 let fail=true;await page.route('**/api/v1/notes',async route=>{if(fail&&route.request().method()==='POST'){fail=false;await route.fulfill({status:503,json:{error:'保存临时失败'}});}else await route.continue();});
 await dialog.getByRole('button',{name:'保存记录'}).click();await expect(dialog).toContainText('保存临时失败');await expect(dialog.getByRole('button',{name:'记录类别：生活',exact:true})).toBeVisible();await expect(dialog.getByLabel('记录内容')).toHaveValue('失败时保留原文');
 await dialog.getByRole('button',{name:'保存记录'}).click();await expect(dialog.getByRole('button',{name:'编辑',exact:true})).toBeVisible();
 await dialog.getByRole('button',{name:'编辑',exact:true}).click();await dialog.getByRole('button',{name:/^记录类别：/}).click();await dialog.getByRole('option',{name:'读书笔记',exact:true}).click();
 const beforeSave=await (await page.request.get('/api/v1/bootstrap')).json();expect(beforeSave.notes.find((n:{title:string})=>n.title==='手动归类记录').categoryId).toBe('category-life');
 await dialog.getByRole('button',{name:'保存记录'}).click();await expect(dialog.getByRole('button',{name:'编辑',exact:true})).toBeVisible();
 const data=await (await page.request.get('/api/v1/bootstrap')).json();const notes=data.notes.filter((n:{title:string})=>n.title==='手动归类记录');expect(notes).toHaveLength(1);expect(notes[0].categoryId).toBe('category-reading');expect(notes[0].classification.state).toBe('manual');expect(notes[0].content).toBe('失败时保留原文');
 const corrections=await (await page.request.get('/api/v1/classification-corrections?limit=100')).json();expect(corrections.items.filter((c:{sourceId:string})=>c.sourceId===notes[0].id)).toHaveLength(2);
});

test('footer category dropdown highlights selection, retries failed changes and keeps pin in the ellipsis menu',async({page})=>{
 await page.goto('/#library');await page.getByRole('button',{name:'进入演示空间',exact:true}).click();await expect(page.locator('.app-shell')).toBeVisible();
 const title='底栏类别交互 '+Date.now();const response=await page.request.post('/api/v1/notes',{data:{title,content:'分类切换不影响记录正文。',categoryId:'category-work'}});expect(response.ok()).toBeTruthy();const note=await response.json();
 await page.reload();await page.getByRole('button',{name:`查看记录：${title}`,exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'记录详情',exact:true}),category=dialog.getByRole('button',{name:/^记录类别：/}),more=dialog.getByRole('button',{name:'更多记录操作',exact:true});
 await expect(dialog.locator('.reader-scroll-area .record-category-picker')).toHaveCount(0);
 await expect(dialog.getByRole('button',{name:'置顶记录',exact:true})).toHaveCount(0);await expect(more).toHaveText('');
 await category.hover();const frame=await dialog.boundingBox(),footer=dialog.locator('.reader-actions'),footerBefore=await footer.boundingBox(),buttonBefore=await category.boundingBox();await category.click();
 const selected=dialog.getByRole('option',{name:'个人工作',exact:true}),other=dialog.getByRole('option',{name:'读书笔记',exact:true}),list=dialog.getByRole('listbox',{name:'选择记录类别'});
 await expect(selected).toHaveAttribute('aria-selected','true');await expect(selected).toBeFocused();
 expect(await selected.evaluate(el=>getComputedStyle(el).backgroundColor)).not.toBe(await other.evaluate(el=>getComputedStyle(el).backgroundColor));
 const buttonBox=await category.boundingBox(),listBox=await list.boundingBox();expect(listBox!.y+listBox!.height).toBeLessThan(buttonBox!.y);expect(listBox!.y).toBeGreaterThan(frame!.y);expect(await dialog.boundingBox()).toEqual(frame);expect(buttonBox).toEqual(buttonBefore);expect(await footer.boundingBox()).toEqual(footerBefore);
 await page.keyboard.press('ArrowDown');await expect(selected).not.toBeFocused();await page.keyboard.press('Escape');await expect(dialog).toBeVisible();await expect(category).toBeFocused();await expect(list).toHaveCount(0);
 let fail=true;const operations:string[]=[];await page.route('**/api/v1/notes/categories',async route=>{operations.push(route.request().postDataJSON().opId);if(fail){fail=false;await route.fulfill({status:503,json:{error:'类别保存暂时失败，请重试'}});}else await route.continue();});
 await category.click();await other.click();await expect(dialog.getByRole('alert')).toContainText('类别保存暂时失败');await expect(category).toHaveText('个人工作');await expect(selected).toHaveAttribute('aria-selected','true');
 await other.click();await expect(category).toHaveText('读书笔记');await expect(list).toHaveCount(0);expect(operations).toHaveLength(2);expect(operations[0]).toBe(operations[1]);
 await openNoteMore(page);await dialog.getByRole('button',{name:'置顶记录',exact:true}).click();await openNoteMore(page);await expect(dialog.getByRole('button',{name:'取消置顶',exact:true})).toHaveAttribute('aria-pressed','true');
 await dialog.getByRole('button',{name:'取消置顶',exact:true}).click();await expect.poll(async()=>{const current=await (await page.request.get(`/api/v1/notes/${note.id}/classification`)).json();return current.note.pinned;}).toBe(false);
 await category.click();await more.click();await expect(list).toHaveCount(0);await expect(dialog.getByRole('group',{name:'记录更多操作'})).toBeVisible();
 const saved=await (await page.request.get(`/api/v1/notes/${note.id}/classification`)).json();expect(saved.note.categoryId).toBe('category-reading');expect(saved.note.content).toBe('分类切换不影响记录正文。');
});

test('category options float above the footer without moving content in narrow and short web dialogs',async({page})=>{
 await page.goto('/#library');await page.getByRole('button',{name:'进入演示空间',exact:true}).click();await expect(page.locator('.app-shell')).toBeVisible();
 const title='小窗口类别下拉 '+Date.now();const response=await page.request.post('/api/v1/notes',{data:{title,content:'检查小窗口中的下拉选项。',categoryId:'category-work'}});expect(response.ok()).toBeTruthy();
 for(const viewport of [{width:390,height:780},{width:320,height:680},{width:1100,height:550}]){
  await page.setViewportSize(viewport);await page.reload();await page.getByRole('button',{name:`查看记录：${title}`,exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'记录详情',exact:true});
  for(const mode of ['read','edit']){
   if(mode==='edit')await dialog.getByRole('button',{name:'编辑',exact:true}).click();
   const trigger=dialog.getByRole('button',{name:/^记录类别：/}),footer=dialog.locator(mode==='edit'?'.editor-footer':'.reader-actions'),content=dialog.locator(mode==='edit'?'.editor-scroll-area':'.reader-scroll-area');
   await trigger.hover();const before={trigger:await trigger.boundingBox(),footer:await footer.boundingBox(),content:await content.boundingBox()};
   await trigger.click();const list=dialog.getByRole('listbox',{name:'选择记录类别'});
   const bounds=await dialog.boundingBox(),options=await list.boundingBox(),button=await trigger.boundingBox();
   expect(options!.y+options!.height).toBeLessThan(button!.y);expect(options!.y).toBeGreaterThan(bounds!.y);expect(options!.x).toBeGreaterThanOrEqual(bounds!.x);expect(options!.x+options!.width).toBeLessThanOrEqual(bounds!.x+bounds!.width);
   expect(button).toEqual(before.trigger);expect(await footer.boundingBox()).toEqual(before.footer);expect(await content.boundingBox()).toEqual(before.content);
   expect(await dialog.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);await page.keyboard.press('End');await expect(list.getByRole('option').last()).toBeFocused();await expect(list.getByRole('option').last()).toBeInViewport();
   await page.keyboard.press('Escape');await expect(trigger).toBeFocused();expect(await footer.boundingBox()).toEqual(before.footer);expect(await content.boundingBox()).toEqual(before.content);
  }
  await dialog.getByRole('button',{name:'关闭窗口',exact:true}).click();
 }
});
