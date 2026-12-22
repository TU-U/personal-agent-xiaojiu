import {expect, test} from '@playwright/test';

test('calendar keeps dated todos and reflections attached to their own day', async ({page}, info) => {
  const suffix = info.project.name;
  const monthKey = suffix === 'android' ? '2044-04' : '2044-03';
  const historical = `${monthKey}-14`;
  const current = `${monthKey}-15`;
  const future = `${monthKey}-16`;
  const historyTitle = `历史待办 ${suffix}`;
  const todoTitle = `准备周末采购 ${suffix}`;
  const reflection = `明天先整理手头材料 ${suffix}`;
  await page.clock.setFixedTime(new Date(`${current}T18:00:00+08:00`));
  await page.goto('/#calendar');
  await page.getByRole('button', {name: '进入演示空间'}).click();
  const month = page.getByRole('grid', {name: suffix === 'android' ? '2044年4月' : '2044年3月'});
  await expect(month).toBeVisible();
  await expect(month.locator(`[data-day="${current}"]`)).toHaveAttribute('aria-current', 'date');
  await expect(month.locator('[data-day]')).toHaveCount(42);
  const savedHistory = await page.request.post('/api/v1/todos', {data: {title: historyTitle, day: historical, done: true}});
  expect(savedHistory.status()).toBe(201);
  await page.reload();

  await month.locator(`[data-day="${historical}"]`).click();
  await expect(page.getByText(historyTitle)).toBeVisible();
  await expect(page.getByRole('textbox', {name: '新待办'})).toHaveCount(0);
  await page.getByRole('button', {name: `编辑待办：${historyTitle}`}).click();
  const editor = page.getByRole('textbox', {name: '编辑待办内容'});
  const corrected = historyTitle + '（已修正）';
  await editor.fill(corrected);
  await page.getByRole('button', {name: '保存待办修改'}).click();
  await page.getByRole('button', {name: `重新打开：${corrected}`}).click();
  await page.getByRole('button', {name: `完成：${corrected}`}).click();
  await expect(page.getByRole('button', {name: `重新打开：${corrected}`})).toBeVisible();
  await page.reload();
  await month.locator(`[data-day="${historical}"]`).click();
  await expect(page.getByRole('button', {name: `重新打开：${corrected}`})).toBeVisible();
  await page.getByRole('textbox', {name: '复盘内容'}).fill(reflection);
  await page.getByRole('button', {name: '保存复盘'}).click();
  await expect(month.locator(`[data-day="${historical}"]`)).toHaveAccessibleName(/1 条复盘/);

  await month.locator(`[data-day="${future}"]`).click();
  await page.getByRole('textbox', {name: '新待办'}).fill(todoTitle);
  await page.getByRole('textbox', {name: '新待办'}).press('Enter');
  await page.getByRole('button', {name: `完成：${todoTitle}`}).click();
  await expect(page.getByRole('button', {name: `重新打开：${todoTitle}`})).toHaveAttribute('aria-pressed', 'true');
  await expect(month.locator(`[data-day="${future}"]`)).toHaveAccessibleName(/1 项待办/);
  await expect(page.getByText(reflection)).toHaveCount(0);

  await page.reload();
  await month.locator(`[data-day="${future}"]`).click();
  await expect(page.getByRole('button', {name: `重新打开：${todoTitle}`})).toHaveAttribute('aria-pressed', 'true');
  await month.locator(`[data-day="${historical}"]`).click();
  await page.getByRole('button', {name: new RegExp(reflection)}).click();
  await expect(page.getByRole('dialog')).toContainText(reflection);
});

test('calendar month navigation and keyboard focus work on narrow screens', async ({page}) => {
  await page.clock.setFixedTime(new Date('2044-03-31T22:00:00+08:00'));
  await page.goto('/#calendar');
  await page.getByRole('button', {name: '进入演示空间'}).click();
  const month = page.getByRole('grid');
  await expect(month).toHaveAttribute('data-month', '2044-03');
  await month.locator('[data-day="2044-03-31"]').focus();
  await page.keyboard.press('ArrowRight');
  await expect(month).toHaveAttribute('data-month', '2044-04');
  const april = month.locator('[data-day="2044-04-01"]');
  await expect(april).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(april.locator('..')).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', {name: '下个月'}).click();
  await expect(month).toHaveAttribute('data-month', '2044-05');
  await page.getByRole('button', {name: '今天', exact: true}).click();
  await expect(month).toHaveAttribute('data-month', '2044-03');
  await expect(month.locator('[data-day="2044-03-31"]').locator('..')).toHaveAttribute('aria-selected', 'true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});
