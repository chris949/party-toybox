// 画面の通しテスト（雪だるまの日かげ取り）：ブラウザ2つで、部屋を作る → 参加 → 始める → 広場が枠の中に開く →
// ホストは画面から計画を出し、3Dを出せない端末の参加者は自動で決まって、試合が止まらずに次のラウンドへ進む。
// 通しテストのブラウザには GPU がなく、3Dを描くと1コマに1秒以上かかる。参加者はそのまま（＝3Dを出せない端末）、
// ホストは「GPU がある」と答えて、実際に描く命令だけを空にする（操作・進行・文字の表示は、本物と同じに動く）
import { expect, test, type Page } from '@playwright/test';
import { enter, Q } from './helpers';

type Snow = { seq: number; phase: string; mySeat: number; waiting: number[]; myPlan: { cell: number; hours: number } | null; game: { round: number; men: { name: string }[] } };
type Dev = { __tlw: { store: { getState(): { pub: { snow: Snow | null } } } } };
type Inner = { __snow: { G: { mode: string }; clock: { skip: boolean } } };
const snow = (p: Page) => p.evaluate(() => (window as unknown as Dev).__tlw.store.getState().pub.snow);

test('雪だるまの日かげ取りを2人で始めて、計画を出すと次のラウンドへ進む', async ({ browser }) => {
  test.setTimeout(150_000);
  const host = await (await browser.newContext({ viewport: { width: 900, height: 700 } })).newPage();
  const guest = await (await browser.newContext()).newPage();
  await host.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype, get = gl.getParameter, UNMASKED_RENDERER = 0x9246;
    gl.getParameter = function (this: WebGL2RenderingContext, k: number) { return k === UNMASKED_RENDERER ? 'GPU' : get.call(this, k); };
    for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'] as const) gl[k] = () => {};
  });
  const errors: string[] = [];
  for (const p of [host, guest]) {
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  }

  await enter(host, 'はなこ', `/?${Q}`);
  await host.getByRole('button', { name: '部屋を作る（ホスト）' }).click();
  const code = (await host.locator('.code').textContent({ timeout: 20_000 }))!.trim();
  await enter(guest, 'た<b>ろう', `/?${Q}&room=${code}`);
  await guest.getByRole('button', { name: 'この部屋に参加する' }).click();
  await expect(host.getByText('参加者 2/10')).toBeVisible({ timeout: 20_000 });

  await host.getByRole('button', { name: '雪だるまの日かげ取り' }).click();
  await host.getByText('スキルとユニゾンの一覧').click();
  await expect(host.getByText('ギガツリー').first()).toBeVisible();
  await host.getByRole('button', { name: 'ゲーム開始' }).click();

  // 全員の用意ができると、計画に入る。5体に足りない3体は CPU。名前の記号は、広場では全角になる
  const yard = host.frameLocator('.snow-frame iframe');
  await expect(yard.locator('#panel .go')).toBeVisible({ timeout: 60_000 });
  await expect(yard.locator('#players .pl')).toHaveCount(5);
  await expect(yard.locator('#players .pl .who', { hasText: 'た＜b＞ろう' })).toBeVisible();
  // 3Dを出せない参加者には、わけを知らせて、自動で決める
  await expect(guest.frameLocator('.snow-frame iframe').getByText('この端末では、3Dの広場を出せません。')).toBeVisible();
  await expect.poll(async () => (await snow(guest))!.myPlan?.cell, { timeout: 20_000 }).toBe(-1);

  // ホスト：マスを押して選び、3時間にして決める
  const box = (await yard.locator('#c').boundingBox())!;
  await expect(yard.locator('#panel .go')).toBeDisabled();
  for (const [x, y] of [[0.62, 0.34], [0.6, 0.42], [0.66, 0.4], [0.56, 0.38]]) {
    await host.mouse.click(box.x + box.width * x, box.y + box.height * y);
    if (await yard.locator('#panel .go').isEnabled()) break;
  }
  await expect(yard.locator('#panel .go')).toBeEnabled();
  await yard.getByRole('button', { name: '3時間' }).click();
  await yard.locator('#panel .go').click();
  await expect.poll(async () => (await snow(host))!.phase, { timeout: 20_000 }).toBe('show');

  // 演出は飛ばす（飛ばしても、盤面は同じ所に着く）
  await host.frame({ url: /snow\/index\.html/ })!.evaluate(() => { (window as unknown as Inner).__snow.clock.skip = true; });
  await expect.poll(async () => { const s = (await snow(host))!; return [s.phase, s.game.round]; }, { timeout: 60_000 }).toEqual(['plan', 2]);
  await expect(yard.locator('#round')).toHaveText('ラウンド 2 / 8');
  await expect(yard.locator('#panel .go')).toBeVisible();
  expect(errors).toEqual([]);
  // 開いたままにすると、裏で動き続けて、次の試験が遅くなる
  await Promise.all([host, guest].map(p => p.context().close()));
});
