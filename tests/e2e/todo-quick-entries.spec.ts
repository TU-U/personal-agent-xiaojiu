import {test,expect} from '@playwright/test';

test.beforeEach(async({page},info)=>{
  const day=10+(info.project.name==='desktop'?0:5)+(info.title.includes('failed')?1:info.title.includes('edited')?2:0);
  await page.clock.install({time:new Date(`2040-02-${day}T04:00:00Z`)});
});

test('five total slots stay five when filled, completed, reloaded and deleted',async({page})=>{
  await page.goto('/');await page.getByRole('button',{name:'进入演示空间'}).click();
  const slots=page.getByRole('textbox',{name:/待办空位/});
  await expect(slots).toHaveCount(5);
  const panel=page.locator('.todo-panel');
  const initialCount=Number(await panel.locator('.todo-count').textContent());
  const sent:Array<{title:string}>=[];
  let releaseSave!:()=>void;
  const saveGate=new Promise<void>(resolve=>{releaseSave=resolve;});
  await page.route('**/api/v1/todos',async route=>{
    if(route.request().method()==='POST'){
      sent.push(route.request().postDataJSON());
      if(sent.length===1)await saveGate;
    }
    await route.continue();
  });
  await slots.nth(0).fill('   ');await slots.nth(0).press('Enter');await slots.nth(1).focus();
  expect(sent).toHaveLength(0);await expect(panel.locator('.todo-count')).toHaveText(String(initialCount));
  await slots.nth(0).fill('');
  await panel.screenshot({path:test.info().outputPath('five-todo-slots.png')});

  const title='空位回车保存 '+Date.now();
  await slots.nth(0).fill(title);
  await slots.nth(0).dispatchEvent('keydown',{key:'Enter',code:'Enter',isComposing:true});
  expect(sent).toHaveLength(0);await expect(slots.nth(0)).toHaveValue(title);
  await slots.nth(0).press('Enter');
  await expect(slots.nth(0)).toHaveAttribute('readonly','');
  await slots.nth(1).click();
  await expect.poll(()=>sent.length).toBe(1);
  releaseSave();
  await expect(panel.locator('.todo-list')).toContainText(title);
  await expect(slots).toHaveCount(4);
  await expect(slots.nth(0)).toBeFocused();
  await expect(slots.nth(0)).toHaveValue('');
  await expect(panel.locator('.todo-list > li, .todo-entry-slots > li')).toHaveCount(5);
  expect(sent.filter(item=>item.title===title)).toHaveLength(1);

  const other='移开光标保存 '+Date.now();
  await slots.nth(0).fill(other);await slots.nth(1).click();
  await expect(panel.locator('.todo-list')).toContainText(other);
  await expect(slots).toHaveCount(3);
  await expect(slots.nth(0)).toHaveValue('');
  await expect(panel.locator('.todo-count')).toHaveText(String(initialCount+2));
  expect(sent.filter(item=>item.title===other)).toHaveLength(1);
  await page.reload();await expect(panel.locator('.todo-list')).toContainText(title);await expect(panel.locator('.todo-list')).toContainText(other);
  await expect(slots).toHaveCount(3);
  for(let i=0;i<3;i++)await expect(slots.nth(i)).toHaveValue('');
  const bounds=await slots.evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom};}));
  expect(bounds.every((r,i)=>r.left>=0&&r.right<=page.viewportSize()!.width&&(!i||r.top>=bounds[i-1].bottom))).toBe(true);
  const before=await panel.boundingBox();
  for(let i=3;i<=5;i++){
    await slots.first().fill(`第 ${i} 条待办`);await slots.first().press('Enter');
    await expect(panel.locator('.todo-list > li')).toHaveCount(i);
    await expect(slots).toHaveCount(5-i);
    await expect(panel.locator('.todo-list > li, .todo-entry-slots > li')).toHaveCount(5);
  }
  await expect(panel.locator('.todo-count')).toHaveText('5');
  await panel.getByRole('button',{name:'完成：第 5 条待办',exact:true}).click();
  await expect(panel.locator('.todo-count')).toHaveText('4');await expect(slots).toHaveCount(0);
  await page.reload();await expect(panel.locator('.todo-list > li')).toHaveCount(5);await expect(slots).toHaveCount(0);
  const after=await panel.boundingBox();expect(Math.abs(after!.height-before!.height)).toBeLessThan(3);
  await panel.screenshot({path:test.info().outputPath('five-filled-todos.png')});
  await panel.getByRole('button',{name:'删除：第 5 条待办',exact:true}).click();
  await expect(slots).toHaveCount(1);await expect(panel.locator('.todo-list > li, .todo-entry-slots > li')).toHaveCount(5);
});

test('failed inline save keeps its draft and retry saves it once',async({page})=>{
  await page.goto('/');await page.getByRole('button',{name:'进入演示空间'}).click();
  const slot=page.getByRole('textbox',{name:'待办空位 1',exact:true});
  let requests=0;
  await page.route('**/api/v1/todos',async route=>{
    if(route.request().method()!=='POST'){await route.continue();return;}
    requests++;
    if(requests===1){await route.fulfill({status:503,json:{error:'暂时无法保存，请重试。'}});return;}
    await route.continue();
  });
  const title='保留失败的草稿 '+Date.now();
  await slot.fill(title);await slot.press('Enter');
  await expect(page.getByRole('alert')).toContainText('暂时无法保存');await expect(slot).toHaveValue(title);
  // Clicking retry blurs the input too; the request lock must prevent double creation.
  await page.getByRole('button',{name:'重试',exact:true}).click();
  await expect(page.locator('.todo-list')).toContainText(title);await expect(slot).toHaveValue('');
  expect(requests).toBe(2);await expect(page.getByRole('textbox',{name:/待办空位/})).toHaveCount(4);
});

test('saved todos can be edited without adding rows or resetting completion',async({page})=>{
  await page.goto('/');await page.getByRole('button',{name:'进入演示空间'}).click();
  const panel=page.locator('.todo-panel'),slots=page.getByRole('textbox',{name:/待办空位/});
  await slots.first().fill('需要调整的待办');
  const created=page.waitForResponse(response=>response.url().endsWith('/api/v1/todos')&&response.request().method()==='POST');
  await slots.first().press('Enter');const todo=await (await created).json();const row=page.locator('#todo-'+todo.id);
  await row.getByRole('button',{name:'编辑待办：需要调整的待办',exact:true}).click();
  const editor=page.getByRole('textbox',{name:'编辑待办内容',exact:true});
  await editor.fill('改成新的待办内容');await editor.press('Enter');
  await expect(editor).toHaveCount(0);await expect(row).toContainText('改成新的待办内容');
  await expect(panel.locator('.todo-list > li')).toHaveCount(1);await expect(slots).toHaveCount(4);
  await row.getByRole('button',{name:'完成：改成新的待办内容',exact:true}).click();
  await expect(panel.locator('.todo-count')).toHaveText('0');
  await row.getByRole('button',{name:'编辑待办：改成新的待办内容',exact:true}).click();
  await editor.fill('已完成后修正文字');await page.getByRole('heading',{name:'今日待办',exact:true}).click();
  await expect(editor).toHaveCount(0);await expect(row.getByRole('button',{name:'重新打开：已完成后修正文字',exact:true})).toBeVisible();
  await page.reload();await expect(row).toContainText('已完成后修正文字');await expect(panel.locator('.todo-count')).toHaveText('0');
  await expect(panel.locator('.todo-list > li, .todo-entry-slots > li')).toHaveCount(5);
  await row.getByRole('button',{name:'编辑待办：已完成后修正文字',exact:true}).click();
  await editor.fill('取消的修改');await editor.press('Escape');await expect(row).not.toContainText('取消的修改');
  await row.getByRole('button',{name:'编辑待办：已完成后修正文字',exact:true}).click();
  await editor.fill('   ');await editor.press('Enter');await expect(row.getByRole('alert')).toContainText('不能为空');
  await page.getByRole('button',{name:'取消编辑待办',exact:true}).click();await expect(row).toContainText('已完成后修正文字');
  await panel.screenshot({path:test.info().outputPath('editable-todo.png')});
});
