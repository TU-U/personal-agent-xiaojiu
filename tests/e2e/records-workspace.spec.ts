import {test,expect} from '@playwright/test';

test('organizing an idea creates a linked project and keeps its source',async({page})=>{
 await page.goto('/#library');
 await page.getByRole('button',{name:'进入演示空间'}).click();
 const title='声音地图 '+Date.now();
 await page.getByRole('button',{name:'整理记录',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'整理记录'});
 await dialog.getByRole('button',{name:'项目方案'}).click();
 const source=dialog.locator('.organization-source').first();
 const original=await source.locator('strong').innerText();
 await source.getByRole('checkbox').check();
 await dialog.getByRole('button',{name:'继续'}).click();
 await dialog.getByLabel('项目方案标题').fill(title);
 await dialog.getByLabel('下一步行动').fill('采访三位听众');
 await dialog.getByLabel('归入项目').selectOption('new');
 await dialog.getByLabel('新项目名称').fill(title);
 await dialog.getByRole('button',{name:'保存项目方案'}).click();
 await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();
 const {notes}=await (await page.request.get('/api/v1/bootstrap')).json();
 const plan=notes.find(note=>note.title===title);
 expect(plan.projectId).toBeTruthy();
 expect(plan.content).toContain(notes.find(note=>note.title===original).id);
});

test('records open with one capture action and recover a failed search',async({page})=>{
 await page.goto('/#library');
 await page.getByRole('button',{name:'进入演示空间',exact:true}).click();
 const records=page.getByRole('region',{name:'记录',exact:true});
 await expect(records.getByRole('heading',{name:'记录',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'记一条',exact:true})).toHaveCount(1);
 await expect(records.getByLabel('记录类型',{exact:true})).toBeHidden();
 await records.getByText('筛选与显示',{exact:true}).click();
 await expect(records.getByLabel('记录类型',{exact:true})).toBeVisible();

 await page.keyboard.press('Control+k');
 const search=records.getByRole('searchbox',{name:'搜索记录'}).or(records.getByRole('textbox',{name:'搜索记录'}));
 await expect(search).toBeFocused();
 let searches=0;
 await page.route('**/api/v1/search?*',route=>++searches===1
  ?route.fulfill({status:503,json:{error:'搜索暂不可用'}})
  :route.fulfill({json:{notes:[]}}));
 await search.fill('找不到的测试条目');
 await expect(records.getByRole('alert')).toContainText('搜索暂不可用');
 await records.getByRole('button',{name:'重试搜索'}).click();
 await expect(records.getByText('没有匹配的记录',{exact:true})).toBeVisible();
 expect(searches).toBe(2);
 await records.getByRole('button',{name:'清除筛选',exact:true}).click();
 await expect(search).toHaveValue('');

 const more=records.locator('summary[aria-label="更多记录方式"]');
 await expect(records.getByRole('button',{name:'导入文件',exact:true})).toBeVisible();
 await expect(records.getByRole('button',{name:'语音记录',exact:true})).toBeVisible();
 await more.focus();
 await page.keyboard.press('Enter');
 await expect(records.getByRole('button',{name:'资料库',exact:true})).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(records.getByRole('button',{name:'资料库',exact:true})).toBeHidden();
 await expect(more).toBeFocused();
 await records.getByRole('button',{name:'记一条',exact:true}).click();
 const dialog=page.getByRole('dialog');
 await expect(dialog.getByLabel('记录内容',{exact:true})).toBeFocused();
 await expect(dialog.getByLabel('旧项目标签')).toBeHidden();
 await dialog.getByLabel('记录内容',{exact:true}).fill('测试用速记 '+Date.now());
 await dialog.getByLabel('记录标题',{exact:true}).fill('键盘保存检查');
 await page.keyboard.press('Control+Enter');
 await expect(dialog.getByRole('heading',{name:'键盘保存检查'})).toBeVisible();
});

test('daily destinations remain primary and the companion is available in auxiliary navigation',async({page},info)=>{
 await page.goto('/#library');
 await page.getByRole('button',{name:'进入演示空间',exact:true}).click();
 const mobile=info.project.name==='android';
 const primary=page.getByRole('navigation',{name:mobile?'手机导航':'主导航',exact:true});
 for(const label of ['记录','日历','记账','任务'])await expect(primary.getByRole('button',{name:label,exact:true})).toBeVisible();
 await expect(primary.getByRole('button',{name:'搭子',exact:true})).toHaveCount(0);
 await primary.getByRole('button',{name:'日历',exact:true}).click();
 await expect(page).toHaveURL(/#calendar$/);
 if(mobile)await page.getByRole('button',{name:'打开导航'}).click();
 await page.getByRole('navigation',{name:'辅助工具',exact:true}).getByRole('button',{name:'搭子',exact:true}).click();
 await expect(page.getByRole('heading',{name:'搭子',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'发送问题',exact:true})).toBeVisible();
});

test('a note whose save response was lost can be revised after reload without a duplicate',async({page})=>{
 await page.goto('/#library');
 await page.getByRole('button',{name:'进入演示空间',exact:true}).click();
 const create=page.getByRole('button',{name:'记一条',exact:true});
 await create.click();
 const dialog=page.getByRole('dialog');
 const title='断线恢复 '+Date.now();
 await dialog.getByLabel('记录标题').fill(title);
 await dialog.getByLabel('记录内容').fill('初稿');
 await page.route('**/api/v1/notes',async route=>{
  expect((await route.fetch()).ok()).toBe(true);
  await route.abort('failed');
 },{times:1});
 await dialog.getByRole('button',{name:'保存记录'}).click();
 await expect(dialog.getByRole('alert')).toBeVisible();
 await page.reload();
 await create.click();
 await expect(dialog.getByLabel('记录内容')).toHaveValue('初稿');
 await dialog.getByLabel('记录内容').fill('恢复后的正文');
 await dialog.getByRole('button',{name:'保存记录'}).click();
 await expect(dialog.getByRole('region',{name:'记录正文'})).toContainText('恢复后的正文');
 const response=await page.request.get('/api/v1/bootstrap');
 const notes=(await response.json()).notes.filter(note=>note.title===title);
 expect(notes).toHaveLength(1);
 expect(notes[0].content).toBe('恢复后的正文');
});

test('a note whose response was lost protects a newer revision on replay',async({page})=>{
 await page.goto('/#library');
 await page.getByRole('button',{name:'进入演示空间',exact:true}).click();
 const create=page.getByRole('button',{name:'记一条',exact:true});
 await create.click();
 const dialog=page.getByRole('dialog');
 const title='跨端恢复 '+Date.now();
 await dialog.getByLabel('记录标题').fill(title);
 await dialog.getByLabel('记录内容').fill('初稿');
 await page.route('**/api/v1/notes',async route=>{
  const response=await route.fetch();
  const note=await response.json();
  expect(response.ok()).toBe(true);
  const newer=await page.request.patch('/api/v1/notes/'+note.id,{data:{revision:note.revision,content:'另一端已更新'}});
  expect(newer.ok()).toBe(true);
  await route.abort('failed');
 },{times:1});
 await dialog.getByRole('button',{name:'保存记录'}).click();
 await expect(dialog.getByRole('alert')).toBeVisible();
 await page.reload();
 await create.click();
 await dialog.getByLabel('记录内容').fill('本地等待核对的正文');
 await dialog.getByRole('button',{name:'保存记录'}).click();
 await expect(dialog.getByText('另一端已更新',{exact:true})).toBeVisible();
 await expect(dialog.getByLabel('记录内容')).toHaveValue('本地等待核对的正文');
 const response=await page.request.get('/api/v1/bootstrap');
 const notes=(await response.json()).notes.filter(note=>note.title===title);
 expect(notes.map(note=>note.content)).toEqual(['另一端已更新']);
});
