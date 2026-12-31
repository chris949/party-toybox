// 雪だるまの日かげ取りの広場の入口。ゲームは、ここでは進めない（進めるのは、ホストの src/modes/snow/rules.ts）。
// 親のページ（部屋の画面）から「いまの盤面」と「直前に起きたこと」を受け取って演出し、自分の操作を親へ渡す。
// 親とのやり取り：
//   親 → ここ  { t: 'init', host, volume }    最初に1回
//               { t: 'sound', volume }          音の設定が変わった（0 = 消音）
//               { t: 'state', view }            場面か盤面が変わった・誰かが決めた
//   ここ → 親  { t: 'ready' }                  画面の用意ができた
//               { t: 'plan', seq, plan }        計画を決めた
//               { t: 'take', seq, ability }     スキルを1枚取った
//               { t: 'seen', seq }              演出を見終わった
//               { t: 'lobby' }                  結果の画面で、ホストが「ロビーに戻る」を押した
import { places } from '../../src/modes/snow/engine';
import './style.css';
import { autoAnswer } from './auto';
import { toParent, type FromParent } from './link';

/** 広場を出す側（game.ts）か、出せない端末の代わり（standIn）が、受け取り役になる */
interface Hand { init(host: boolean): void; volume(v: number): void; push(v: Extract<FromParent, { t: 'state' }>['view']): void }

/** 3Dを出せない端末：広場は出せないが、試合は止めない（計画とスキルはくじで決め、演出は見たことにする） */
function standIn(why: string): Hand {
  const box = document.getElementById('load')!, text = document.createElement('p'), more = document.createElement('p');
  let host = false, done = -1;
  text.textContent = why;
  more.textContent = 'あなたの番は、自動で決まります。';
  box.replaceChildren(text, more);
  return {
    init(h) { host = h; },
    volume() { /* 音は鳴らさない */ },
    push(v) {
      if (v.seq === done) return;
      done = v.seq;
      const answer = autoAnswer(v, Math.random);
      if (answer) toParent(answer);
      if (v.phase === 'result') {
        more.textContent = `試合が終わりました。${places(v.game).map(p => `${p.rank}位 ${p.man.name}（${p.man.size ? `ライフ${p.man.size}` : '太陽'}）`).join('／')}`;
        if (host) { const b = document.createElement('button'); b.type = 'button'; b.className = 'go'; b.textContent = 'ロビーに戻る'; b.onclick = () => toParent({ t: 'lobby' }); box.append(b); }
      }
    },
  };
}

/** 3Dを、GPU（画像処理の部品）で描けるか。計算だけで描く環境では1コマに1秒以上かかり、部屋の画面ごと固まって、接続まで切れてしまう */
function can3D() {
  const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
  if (!gl) return false;
  const info = gl.getExtension('WEBGL_debug_renderer_info'), name = `${gl.getParameter(gl.RENDERER)} ${info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : ''}`;
  gl.getExtension('WEBGL_lose_context')?.loseContext(); // 調べるために作った分は、すぐ片づける
  return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
}

async function open(): Promise<Hand> {
  if (!can3D()) return standIn('この端末では、3Dの広場を出せません。');
  try {
    const game = await import('./game');
    await game.load();
    return game;
  } catch (e) {
    console.warn('広場を出せませんでした', e);
    return standIn('広場を読み込めませんでした。');
  }
}

const hand = await open();
window.addEventListener('message', ev => {
  // 同じ場所から開かれた、親のページからの連絡だけを受け取る
  if (ev.origin !== location.origin || ev.source !== window.parent) return;
  const m = ev.data as FromParent;
  if (m?.t === 'init') { hand.init(m.host); hand.volume(m.volume); }
  else if (m?.t === 'sound') hand.volume(m.volume);
  else if (m?.t === 'state' && m.view) hand.push(m.view);
});
toParent({ t: 'ready' });
