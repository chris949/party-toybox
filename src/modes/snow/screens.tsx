// 雪だるまの日かげ取りの画面：広場のページ（snow/index.html）を、枠（iframe）の中に開く（このフォルダの README.md の 20.10）。
// 広場は、光と影の計算をページ全体で変えているので、ほかのモードの3Dと同じページには置かない。
// 広場とのやり取りは、snow/src/main.ts の先頭に書いてある
import './styles.css';
import { useEffect, useRef, useState } from 'react';
import { DEV, isHost, send, type Pub } from '../../app/store';
import { Sound } from '../../audio/sound';
import { sanitizeAbility, sanitizePlan } from './actions';
import { harmless, type SnowView } from './view';

export function SnowStage({ pub }: { pub: Pub }) {
  const view = pub.snow!;
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const latest = useRef<SnowView>(view);
  latest.current = view;
  const post = (m: unknown) => frame.current?.contentWindow?.postMessage(m, location.origin);

  // 広場のページからの連絡：用意ができた／計画／スキル／見終わった／ロビーに戻る
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== location.origin || ev.source !== frame.current?.contentWindow) return;
      const m = ev.data as { t?: string; seq?: unknown; plan?: unknown; ability?: unknown };
      const seq = Number.isInteger(m?.seq) ? m.seq as number : null;
      if (m?.t === 'ready') {
        post({ t: 'init', host: isHost(), volume: Sound.seLevel });
        setReady(true);
      } else if (m?.t === 'plan' && seq != null) {
        const plan = sanitizePlan(m.plan);
        if (plan) send({ t: 'snowPlan', seq, plan });
      } else if (m?.t === 'take' && seq != null) {
        const ability = sanitizeAbility(m.ability);
        if (ability) send({ t: 'snowTake', seq, ability });
      } else if (m?.t === 'seen' && seq != null) send({ t: 'snowSeen', seq });
      else if (m?.t === 'lobby' && isHost()) send({ t: 'lobby' });
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);
  // 状態が届くたびに、広場へ渡す（同じ場面で、誰かが決めただけのときも）
  useEffect(() => { if (ready) post({ t: 'state', view: harmless(latest.current) }); }, [ready, view]);
  // 広場のページが自分の音を鳴らすので、こちらの BGM は止めておく。音量と消音は、こちらの設定に合わせる
  useEffect(() => {
    Sound.setQuiet(true);
    const off = Sound.watch(() => post({ t: 'sound', volume: Sound.seLevel }));
    return () => { off(); Sound.setQuiet(false); };
  }, []);

  return (
    <div className="snow-frame">
      <iframe ref={frame} title="雪だるまの広場" src={`${import.meta.env.BASE_URL}snow/index.html${DEV ? '?dev' : ''}`} allow="autoplay" />
    </div>
  );
}
