// 画面の通しテスト（ダイスレイドVS）：ブラウザ2つ（ホストと参加者）で、部屋を作る → 参加 → 魔王に立候補 → 始める →
// 2人が計画を出すと、一斉に解決して次のラウンドへ進む。魔王には、魔王の操作が出る
import { expect, test, type Page } from '@playwright/test';
import { enter, Q } from './helpers';

type Dev = { __tlw: { store: { getState(): { pub: { raidvs: { seq: number; mySeat: number; phase: string; game: { round: number; boss: { seat: number } } } | null } } } } };
const vs = (p: Page) => p.evaluate(() => (window as unknown as Dev).__tlw.store.getState().pub.raidvs);

test('ダイスレイドVS を2人で始めて、同時に計画を出すと進む', async ({ browser }) => {
  test.setTimeout(120_000);
  const host = await (await browser.newContext()).newPage();
  const guest = await (await browser.newContext()).newPage();
  const errors: string[] = [];
  for (const p of [host, guest]) {
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  }

  await enter(host, 'はなこ', `/?${Q}`);
  await host.getByRole('button', { name: '部屋を作る（ホスト）' }).click();
  const code = (await host.locator('.code').textContent({ timeout: 20_000 }))!.trim();
  await enter(guest, 'たろう', `/?${Q}&room=${code}`);
  await guest.getByRole('button', { name: 'この部屋に参加する' }).click();
  await expect(host.getByText('参加者 2/10')).toBeVisible({ timeout: 20_000 });

  await host.getByRole('button', { name: 'ダイスレイドVS' }).click();
  // 参加者が魔王に立候補すると、ホストの一覧にも出る
  await guest.locator('.vs-looks button', { hasText: '骸骨王' }).click();
  await expect(host.getByText('立候補：たろう')).toBeVisible();
  await host.getByRole('button', { name: 'ゲーム開始' }).click();

  for (const p of [host, guest]) await expect(p.locator('.vs-board svg')).toBeVisible({ timeout: 20_000 });
  const g = (await vs(guest))!;
  expect(g.mySeat).toBe(g.game.boss.seat);
  await expect(guest.locator('.vs-panel.boss')).toBeVisible();
  await expect(host.locator('.vs-panel h3', { hasText: 'あなたの計画' })).toBeVisible();

  // 2人が計画を出す（CPU の席は、決めてある）→ 一斉に解決する
  await host.getByRole('button', { name: 'この計画で決定' }).click();
  await expect(host.getByText('計画を出しました')).toBeVisible();
  await guest.getByRole('button', { name: '貯める' }).click();
  await guest.getByRole('button', { name: 'この計画で決定' }).click();
  await expect.poll(async () => (await vs(host))!.seq, { timeout: 20_000 }).toBe(1);
  await expect(host.locator('.vs-events li').first()).toBeVisible();
  await expect.poll(async () => (await vs(guest))!.game.round, { timeout: 30_000 }).toBe(2);
  expect(errors).toEqual([]);
});
