// 演出用の時計。すべての動きをここに集め、「一瞬止める」「早送り」を1か所で扱う
export type Ease = (t: number) => number;
export const linear: Ease = t => t;
export const outCubic: Ease = t => 1 - (1 - t) ** 3;
export const inCubic: Ease = t => t ** 3;
export const inOut: Ease = t => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
export const outBack: Ease = t => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;
export const outBounce: Ease = t => {
  const n = 7.5625, d = 2.75;
  return t < 1 / d ? n * t * t : t < 2 / d ? n * (t -= 1.5 / d) * t + 0.75 : t < 2.5 / d ? n * (t -= 2.25 / d) * t + 0.9375
    : n * (t -= 2.625 / d) * t + 0.984375;
};

interface Job { t: number; ms: number; fn(v: number): void; ease: Ease; done(): void }
export class Clock {
  speed = 1;
  now = 0;
  private jobs = new Set<Job>();
  private freeze = 0;
  private hurry = false;
  /** 演出を飛ばす（画面が裏に回っているとき・ほかの人から遅れたとき）。動いている途中のものも、終わりの形にする */
  set skip(on: boolean) {
    this.hurry = on;
    if (on) for (const j of [...this.jobs]) { this.jobs.delete(j); j.fn(j.ease(1)); j.done(); }
  }
  /** 動いているものがあるか（影を描き直すかの判断に使う） */
  get busy() { return this.jobs.size > 0; }
  tween(ms: number, fn: (v: number) => void, ease: Ease = linear): Promise<void> {
    if (this.hurry) { fn(ease(1)); return Promise.resolve(); }
    return new Promise(done => { fn(ease(0)); this.jobs.add({ t: 0, ms, fn, ease, done }); });
  }
  wait(ms: number) { return this.tween(ms, () => {}); }
  /** 当たった瞬間に、ほんの一瞬だけ止める（重ねて呼ばれても、長いほうに合わせる） */
  hitStop(ms: number) { this.freeze = Math.max(this.freeze, ms); }
  tick(real: number) {
    const cut = Math.min(this.freeze, real);
    this.freeze -= cut;
    const dt = (real - cut) * this.speed;
    this.now += dt;
    for (const j of [...this.jobs]) {
      j.t += dt;
      let v = Math.min(1, j.t / j.ms);
      try { j.fn(j.ease(v)); } catch (e) { console.warn('動きの途中でつまずきました', e); v = 1; } // 1つの動きのエラーで、画面全体を止めない
      if (v >= 1) { this.jobs.delete(j); j.done(); }
    }
  }
}
