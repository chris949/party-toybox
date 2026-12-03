// ダイスレイドVS の画面（このフォルダの README.md の 19.10）。
// 全員が同時に計画を決めるので、ほかのモードと同じく、部屋の画面の中に React で描く（ダイスレイドの盤面のページは使わない）。
// 盤面は、マスを離した丸い台を、斜め上から見た形で描く（19.5）
import './styles.css';
import { useEffect, useMemo, useState } from 'react';
import { isHost, send, type Pub } from '../../app/store';
import {
  boardOf, bure, CARD_PRICE, CARDS, choosesNext, HALVES, halfTiles, HAND_MAX, heroPower, levelCost, LEVEL_MAX, LOOKS,
  MONSTERS, reachable, shopOffers, skillName, SKILLS, skillUsable, TILE_INFO, targetable, targetsFrom, VS_CLASSES,
  type ActPlan, type BossMove, type BossPlan, type CardId, type Hero, type HeroPlan, type SkillId, type Stance, type VsState,
} from './engine';
import type { RaidVsView, SeenTile } from './view';

const IMG = (p: string) => `${import.meta.env.BASE_URL}raid/${p}`;
// 斜め上から見たマスの位置（1マスの間隔）。台どうしの間に、台の半分ほどのすき間ができる
const GX = 74, GY = 37;
const iso = (x: number, y: number) => ({ x: (x - y) * GX, y: (x + y) * GY });
const TILE_COLORS: Record<SeenTile, string> = {
  start: '#f2c14e', coin: '#e0b84a', card: '#5aa0e0', chest: '#b36bf0', heal: '#4fcf8a', shop: '#f08a4b', trap: '#d9485b',
  thief: '#8a5a44', curse: '#5b3a70', fate: '#7b7fd8', warp: '#3cc3c9', ambush: '#b03040', scout: '#2f9e8f', unknown: '#4a4458',
};
const STATUS = (h: Hero) => [h.confused && '😵混乱', h.charmed && '💘魅了', h.cursed && '💀呪い', h.confuseNext && '😵次は混乱', h.charmNext && '💘次は魅了'].filter(Boolean).join(' ');

export function RaidVsStage({ pub }: { pub: Pub }) {
  const v = pub.raidvs!;
  const s = v.game as unknown as VsState;
  const amBoss = v.mySeat === s.boss.seat;
  const me = s.heroes.find(h => h.seat === v.mySeat);
  const seatName = (seat: number) => (seat === s.boss.seat ? s.boss.name : s.heroes.find(h => h.seat === seat)?.name ?? '');
  // 残り時間：届いたときの残りから、手元の時計で数える
  const [endAt, setEndAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { setEndAt(Date.now() + v.left); }, [v.seq, v.phase]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);
  const secLeft = Math.max(0, Math.ceil((endAt - now) / 1000));

  // 盤面で選んでいるもの（計画を作る途中の状態）
  const [sel, setSel] = useState<{ tile: number | null; from: number | null }>({ tile: null, from: null });
  const [heroDraft, setHeroDraft] = useState<HeroPlan | null>(null);
  const [bossDraft, setBossDraft] = useState<BossPlan>({ moves: [] });
  const [bossTool, setBossTool] = useState<'shift' | 'swap' | null>(null);
  // ラウンドが変わったら、計画を作り直す
  useEffect(() => {
    setSel({ tile: null, from: null });
    setBossTool(null);
    setBossDraft({ moves: [] });
    setHeroDraft(me && me.alive && s.dice[me.seat] ? {
      moveDie: 0, dest: me.tile, act: me.charmed ? { k: 'charm', ally: s.heroes.find(h => h.alive && h.seat !== me.seat)?.seat ?? me.seat } : { k: 'rest' }, stance: 'guard',
    } : null);
  }, [v.seq, s.round]);

  const b = boardOf(s.length);
  const planning = v.phase === 'plan';
  const submitted = !!v.myPlan;
  const reach = useMemo(() => (me && heroDraft ? new Set(reachable(b, me.tile, (s.dice[me.seat]?.[heroDraft.moveDie] ?? 0) + (heroDraft.card != null && me.hand[heroDraft.card] === 'dash' ? 2 : 0))) : new Set<number>()), [me?.tile, heroDraft?.moveDie, heroDraft?.card, v.seq]);
  const intent = s.boss.intent;
  const dangerSides = intent?.skill === 'sweep' && intent.sides ? intent.sides : [];
  const peekBoss = v.peeks.find(p => p.seat === s.boss.seat);

  const onTile = (t: number) => {
    if (!planning || submitted) return;
    if (me && heroDraft) {
      if (!reach.has(t)) return;
      const act: ActPlan = heroDraft.act.k === 'charm' ? heroDraft.act : bestDefaultAct(s, me, t, heroDraft.moveDie);
      setHeroDraft({ ...heroDraft, dest: t, act });
      return;
    }
    if (amBoss && s.phase === 'prep' && bossTool && bossDraft.moves.length < 2) {
      if (sel.from == null) { setSel({ tile: null, from: t }); return; }
      const m: BossMove = bossTool === 'shift' ? { k: 'shift', from: sel.from, to: t } : { k: 'swap', a: sel.from, b: t };
      setBossDraft({ ...bossDraft, moves: [...bossDraft.moves, m] });
      setSel({ tile: null, from: null });
      setBossTool(null);
    }
  };

  if (v.phase === 'result') return <Result v={v} s={s} />;

  return (
    <div className="vs-stage">
      <div className="vs-top">
        <b>{s.phase === 'battle' ? '⚔️ 決戦' : '🧭 準備'} ラウンド{Math.min(s.round, s.prepRounds + s.battleRounds)}/{s.prepRounds + s.battleRounds}</b>
        <span className="vs-timer">{planning ? `のこり ${secLeft}秒` : '結果を見ています…'}</span>
      </div>
      <BossBar s={s} amBoss={amBoss} player={pub.players.find(p => p.id === v.seats[s.boss.seat])?.name ?? 'CPU'} />
      {intent && <p className="vs-intent">予告：<b>{skillName(s.boss.look, intent.skill)}</b> {SKILLS[intent.skill].desc}{intent.sides ? `（${HALVES[intent.sides[0]]}側か${HALVES[intent.sides[1]]}側）` : ''}
        {peekBoss && <span className="vs-peek">🔭 見破り：{peekBoss.submitted ? (peekBoss.side != null && intent.sides ? `${HALVES[intent.sides[peekBoss.side]]}側` : peekBoss.target != null ? `${seatName(peekBoss.target)}を狙っている` : 'まだ決めていない') : 'まだ決めていない'}</span>}
      </p>}
      <Board v={v} s={s} reach={planning && !submitted && heroDraft ? reach : null} dest={heroDraft?.dest ?? null} pick={sel.from} danger={dangerSides} onTile={onTile} />
      <Party v={v} s={s} />
      {v.events.length > 0 && <Events v={v} instant={v.phase !== 'show'} />}
      {planning && me && !me.alive && <p className="vs-note">脱落しました。残りの仲間を応援しましょう</p>}
      {planning && submitted && <p className="vs-note">計画を出しました。ほかの人を待っています（{v.waiting.map(seatName).join('、') || 'まもなく解決'}）</p>}
      {planning && !submitted && me && heroDraft && <HeroPanel s={s} me={me} plan={heroDraft} setPlan={setHeroDraft} v={v} />}
      {planning && !submitted && amBoss && <BossPanel s={s} v={v} plan={bossDraft} setPlan={setBossDraft} tool={bossTool} setTool={t => { setBossTool(t); setSel({ tile: null, from: null }); }} pick={sel.from} />}
      {v.mySeat < 0 && <p className="vs-note">見ています</p>}
    </div>
  );
}

function bestDefaultAct(s: VsState, me: Hero, dest: number, moveDie: 0 | 1): ActPlan {
  const ts = targetsFrom(s, me, dest);
  const boss = ts.find(t => t.kind === 'boss');
  if (boss) return { k: 'attack', target: boss };
  const mon = ts.find(t => t.kind === 'monster' && s.monsters.find(m => m.id === t.id)?.tile !== dest);
  void moveDie;
  return mon ? { k: 'attack', target: mon } : { k: 'rest' };
}

function BossBar({ s, amBoss, player }: { s: VsState; amBoss: boolean; player: string }) {
  const pct = Math.max(0, s.boss.hp) / s.boss.maxHp * 100;
  return <div className="vs-boss">
    <img src={IMG('sd/boss_idle1.png')} alt="" />
    <div className="vs-boss-main">
      <b>😈 {s.boss.name}（{player}）</b>
      <div className="vs-hpbar"><i style={{ width: `${pct}%` }} /><span>{s.boss.hp}/{s.boss.maxHp}</span></div>
      <small>魔力 {s.boss.mana}・千里眼 {s.boss.eyes}{amBoss ? '（あなたが魔王）' : ''}{s.phase === 'prep' ? '・決戦で玉座に現れる' : ''}</small>
    </div>
  </div>;
}

function Board({ v, s, reach, dest, pick, danger, onTile }: {
  v: RaidVsView; s: VsState; reach: Set<number> | null; dest: number | null; pick: number | null; danger: number[]; onTile: (t: number) => void;
}) {
  const b = boardOf(s.length);
  const r = b.tiles.reduce((m, t) => Math.max(m, t.ring), 0);
  // 斜めに見るので、横は ±2r マス分、縦は ±2r マス分（＋コマの頭の分）広がる
  const w = 4 * r * GX + 90, h = 4 * r * GY + 110;
  const dangerSet = new Set(danger.flatMap(side => halfTiles(s, side)));
  const types = (v.game.types as SeenTile[]);
  // 同じマスのコマは、人数に合わせて横に並べる
  const pieces: { key: string; tile: number; img: string; label: string; tone: string; big?: boolean }[] = [];
  for (const hero of s.heroes) if (hero.alive) pieces.push({ key: `h${hero.seat}`, tile: hero.tile, img: IMG(`sd/${hero.classId}_idle1.png`), label: hero.name, tone: hero.seat === v.mySeat ? 'me' : 'hero' });
  for (const m of s.monsters) pieces.push({ key: `m${m.id}`, tile: m.tile, img: IMG(`sd/${m.kind}_idle1.png`), label: `${MONSTERS[m.kind].name} ${m.hp}`, tone: 'mon' });
  const byTile = new Map<number, typeof pieces>();
  for (const p of pieces) byTile.set(p.tile, [...(byTile.get(p.tile) ?? []), p]);
  return <div className="vs-board">
    <svg viewBox={`${-w / 2} ${-h / 2 - 20} ${w} ${h}`} role="img" aria-label="盤面">
      {/* 道 */}
      {b.tiles.flatMap(t => t.adj.filter(n => n > t.id).map(n => {
        const a = iso(t.x, t.y), c = iso(b.tiles[n].x, b.tiles[n].y);
        return <line key={`${t.id}-${n}`} x1={a.x} y1={a.y} x2={c.x} y2={c.y} className="vs-road" />;
      }))}
      {/* 玉座 */}
      <ellipse cx={0} cy={6} rx={GX * 0.8} ry={GY * 0.8} className="vs-throne" />
      {s.phase !== 'prep' && <image href={IMG('sd/boss_idle1.png')} x={-48} y={-92} width={96} height={96} />}
      {b.tiles.map(t => {
        const p = iso(t.x, t.y);
        const type = types[t.id];
        const can = reach?.has(t.id);
        const cls = ['vs-tile', can && 'can', dest === t.id && 'dest', pick === t.id && 'pick', dangerSet.has(t.id) && 'danger'].filter(Boolean).join(' ');
        return <g key={t.id} className={cls} transform={`translate(${p.x},${p.y})`} onClick={() => onTile(t.id)}>
          <ellipse cy={7} rx={30} ry={15} className="vs-tile-side" />
          <ellipse rx={30} ry={15} fill={TILE_COLORS[type]} className="vs-tile-top" />
          {type === 'unknown'
            ? <text y={6} textAnchor="middle" className="vs-tile-unknown">？</text>
            : <text y={5} textAnchor="middle" className="vs-tile-icon">{TILE_INFO[type].icon}</text>}
          {s.tampered[t.id] && type !== 'unknown' && <text x={22} y={-8} className="vs-foot">👣</text>}
        </g>;
      })}
      {[...byTile.entries()].flatMap(([tile, list]) => {
        const t = b.tiles[tile];
        const p = iso(t.x, t.y);
        return list.map((pc, i) => {
          const off = (i - (list.length - 1) / 2) * 24;
          return <g key={pc.key} transform={`translate(${p.x + off},${p.y - 4 - (i % 2) * 4})`} className={`vs-piece ${pc.tone}`}>
            <image href={pc.img} x={-20} y={-44} width={40} height={44} />
            <text y={-46} textAnchor="middle" className="vs-piece-label">{pc.label}</text>
          </g>;
        });
      })}
    </svg>
  </div>;
}

function Party({ v, s }: { v: RaidVsView; s: VsState }) {
  return <div className="vs-party">{s.heroes.map(h => {
    const c = VS_CLASSES[h.classId];
    const waiting = v.waiting.includes(h.seat);
    const handCount = (h as Hero & { handCount?: number }).handCount ?? h.hand.length;
    return <div key={h.seat} className={`vs-hero ${h.alive ? '' : 'out'} ${h.seat === v.mySeat ? 'me' : ''}`}>
      <img src={IMG(`chars/${h.classId}_bust.png`)} alt="" />
      <div>
        <b>{c.icon} {h.name}</b> <small>Lv{h.level}</small>
        <div className="vs-hpbar small"><i style={{ width: `${Math.max(0, h.hp) / h.maxHp * 100}%` }} /><span>{Math.max(0, h.hp)}/{h.maxHp}</span></div>
        <small>{s.dice[h.seat] ? `🎲${s.dice[h.seat].join('・')} ` : ''}🪙{h.coins} 🃏{handCount} 🔭{h.scouts} {STATUS(h)} {h.alive ? '' : '脱落'}</small>
      </div>
      {v.phase === 'plan' && <span className="vs-ready">{waiting ? '…' : '✓'}</span>}
    </div>;
  })}</div>;
}

function Events({ v, instant }: { v: RaidVsView; instant: boolean }) {
  // 解決の直後は、起きたことを1つずつ順に出す。計画を決めている間は、前のラウンドの分をまとめて出す
  const [n, setN] = useState(instant ? v.events.length : 0);
  useEffect(() => {
    setN(0);
    const t = setInterval(() => setN(x => (x >= v.events.length ? x : x + 1)), 600);
    return () => clearInterval(t);
  }, [v.seq]);
  return <ol className={`vs-events ${instant ? 'past' : ''}`}>{instant && <p className="vs-hint">前のラウンドに起きたこと</p>}{v.events.slice(0, instant ? v.events.length : n).map((e, i) => <li key={i} className={e.tone}>{e.text}</li>)}</ol>;
}

function HeroPanel({ s, me, plan, setPlan, v }: { s: VsState; me: Hero; plan: HeroPlan; setPlan: (p: HeroPlan) => void; v: RaidVsView }) {
  const d = s.dice[me.seat]!;
  const b = boardOf(s.length);
  const av = d[plan.moveDie === 0 ? 1 : 0];
  const targets = targetsFrom(s, me, plan.dest);
  const offers = me.canShop ? shopOffers(s, me) : [];
  const allies = s.heroes.filter(h => h.alive && h.seat !== me.seat);
  const set = (p: Partial<HeroPlan>) => setPlan({ ...plan, ...p });
  const label = (t: (typeof targets)[number]) => (t.kind === 'boss' ? s.boss.name : MONSTERS[s.monsters.find(m => m.id === t.id)!.kind].name);
  const dist = (t: (typeof targets)[number]) => (t.kind === 'boss' ? b.bossDist[plan.dest] : b.dist[plan.dest][s.monsters.find(m => m.id === t.id)!.tile]);
  const isAtk = (t: (typeof targets)[number]) => plan.act.k === 'attack' && plan.act.target.kind === t.kind && (t.kind === 'boss' || (plan.act.target as { id: number }).id === t.id);
  return <div className="vs-panel">
    <h3>あなたの計画 {me.confused && <span className="bad">😵混乱中（行動はルーレットで決まります）</span>}</h3>
    <div className="vs-row">
      <span>サイコロ：</span>
      {[0, 1].map(i => <button key={i} className={`vs-die ${plan.moveDie === i ? 'on' : ''}`} onClick={() => set({ moveDie: i as 0 | 1, dest: me.tile })}>{d[i]}</button>)}
      <small>押した方が「移動」。もう1つが「行動」（ブレ+{bure(av)}）</small>
    </div>
    <p className="vs-hint">盤面の明るいマスを押して、行き先を決めます（いまは {TILE_INFO_NAME(s, plan.dest)}）</p>
    <div className="vs-row wrap">
      <span>行動：</span>
      {me.charmed
        ? allies.map(a => <button key={a.seat} className={plan.act.k === 'charm' && plan.act.ally === a.seat ? 'on' : ''} onClick={() => set({ act: { k: 'charm', ally: a.seat } })}>💘 {a.name}を殴る</button>)
        : <>
          {targets.map(t => <button key={t.kind === 'boss' ? 'boss' : t.id} className={isAtk(t) ? 'on' : ''} onClick={() => set({ act: { k: 'attack', target: t } })}>⚔️ {label(t)}（{heroPower(s, me, av, dist(t), plan.card != null && me.hand[plan.card] === 'power')}）</button>)}
          <button className={plan.act.k === 'rest' ? 'on' : ''} onClick={() => set({ act: { k: 'rest' } })}>{me.classId === 'priest' ? '🙏 祈る（近くの仲間+2）' : '💤 休む（HP+1）'}</button>
        </>}
    </div>
    <div className="vs-row">
      <span>構え：</span>
      {(['guard', 'evade'] as Stance[]).map(st => <button key={st} className={plan.stance === st ? 'on' : ''} onClick={() => set({ stance: st })}>{st === 'guard' ? '🛡 防御（必ず-1）' : '💨 回避（4以上で0）'}</button>)}
    </div>
    {me.hand.length > 0 && <div className="vs-row wrap">
      <span>カード：</span>
      {me.hand.map((c, i) => <button key={i} className={plan.card === i ? 'on' : ''} disabled={c === 'holy'} title={CARDS[c].desc} onClick={() => set({ card: plan.card === i ? undefined : i, cardAlly: CARDS[c].ally ? (plan.cardAlly ?? me.seat) : undefined })}>{CARDS[c].icon} {CARDS[c].name}</button>)}
      {plan.card != null && CARDS[me.hand[plan.card] as CardId]?.ally && s.heroes.filter(h => h.alive).map(a => <button key={a.seat} className={plan.cardAlly === a.seat ? 'on' : ''} onClick={() => set({ cardAlly: a.seat })}>→ {a.name}</button>)}
    </div>}
    {(offers.length > 0 || (me.canLevel && me.level < LEVEL_MAX)) && <div className="vs-row wrap">
      <span>買い物：</span>
      {offers.map((c, i) => <button key={i} disabled={me.coins < CARD_PRICE || me.hand.length >= HAND_MAX} className={plan.buy?.k === 'card' && plan.buy.idx === i ? 'on' : ''} title={CARDS[c].desc} onClick={() => set({ buy: plan.buy?.k === 'card' && plan.buy.idx === i ? undefined : { k: 'card', idx: i } })}>{CARDS[c].icon}{CARDS[c].name} 🪙{CARD_PRICE}</button>)}
      {me.canLevel && me.level < LEVEL_MAX && (['atk', 'hp'] as const).map(ch => <button key={ch} disabled={me.coins < levelCost(me)} className={plan.buy?.k === 'level' && plan.buy.choice === ch ? 'on' : ''} onClick={() => set({ buy: plan.buy?.k === 'level' && plan.buy.choice === ch ? undefined : { k: 'level', choice: ch } })}>⬆️ Lv{me.level + 1}（{ch === 'atk' ? '攻撃+1' : '最大HP+2'}）🪙{levelCost(me)}</button>)}
    </div>}
    {s.phase === 'battle' && me.scouts > 0 && !v.peeks.length && <button className="vs-peekbtn" onClick={() => send({ t: 'vsPeek', target: s.boss.seat })}>🔭 見破りを使う（魔王の伏せた狙いを見る）</button>}
    <button className="primary wide" onClick={() => send({ t: 'vsPlan', plan })}>この計画で決定</button>
  </div>;
}
const TILE_INFO_NAME = (s: VsState, t: number) => {
  const type = (s.types as SeenTile[])[t];
  return type === 'unknown' ? '？（魔王が触ったマス）' : `${TILE_INFO[type].icon}${TILE_INFO[type].name}`;
};

function BossPanel({ s, v, plan, setPlan, tool, setTool, pick }: {
  s: VsState; v: RaidVsView; plan: BossPlan; setPlan: (p: BossPlan) => void; tool: 'shift' | 'swap' | null; setTool: (t: 'shift' | 'swap' | null) => void; pick: number | null;
}) {
  const intent = s.boss.intent;
  const ts = targetable(s);
  const name = (seat: number) => s.heroes.find(h => h.seat === seat)?.name ?? '';
  const icon = (t: number) => TILE_INFO[s.types[t]]?.icon ?? '？';
  const moveText = (m: BossMove) => (m.k === 'save' ? '💠 魔力を貯める' : m.k === 'shift' ? `↔️ ずらす（${icon(m.from)}→${icon(m.to)}）` : `🔁 すり替える（${icon(m.a)}⇄${icon(m.b)}）`);
  const nexts: SkillId[] = choosesNext(s) ? [...s.boss.candidates, 'normal'] : [];
  return <div className="vs-panel boss">
    <h3>魔王の計画</h3>
    {s.phase === 'prep' && <>
      <p className="vs-hint">2手まで。勇者の出目は見えています。どこへ来そうかを読んで、罠やザコを寄せましょう</p>
      <div className="vs-row wrap">
        {plan.moves.map((m, i) => <button key={i} onClick={() => setPlan({ ...plan, moves: plan.moves.filter((_, j) => j !== i) })}>{moveText(m)} ✕</button>)}
      </div>
      {plan.moves.length < 2 && <div className="vs-row wrap">
        <button className={tool === 'shift' ? 'on' : ''} onClick={() => setTool(tool === 'shift' ? null : 'shift')}>↔️ ずらす</button>
        <button className={tool === 'swap' ? 'on' : ''} onClick={() => setTool(tool === 'swap' ? null : 'swap')}>🔁 すり替える</button>
        <button onClick={() => setPlan({ ...plan, moves: [...plan.moves, { k: 'save' }] })}>💠 貯める</button>
      </div>}
      {tool && <p className="vs-hint">{tool === 'shift' ? (pick == null ? '罠かザコのいるマスを押す' : 'となりの行き先のマスを押す') : (pick == null ? '宝箱か罠のマスを押す' : '入れ替える相手（罠か宝箱）のマスを押す')}</p>}
    </>}
    {intent && SKILLS[intent.skill].target === 'hero' && <div className="vs-row wrap">
      <span>{skillName(s.boss.look, intent.skill)}の相手：</span>
      {ts.map(seat => <button key={seat} className={plan.target === seat ? 'on' : ''} onClick={() => setPlan({ ...plan, target: seat })}>{name(seat)}</button>)}
    </div>}
    {intent?.skill === 'sweep' && intent.sides && <div className="vs-row">
      <span>薙ぎ払う側：</span>
      {[0, 1].map(i => <button key={i} className={(plan.side ?? 0) === i ? 'on' : ''} onClick={() => setPlan({ ...plan, side: i as 0 | 1 })}>{HALVES[intent.sides![i]]}側</button>)}
    </div>}
    {nexts.length > 0 && <div className="vs-row wrap">
      <span>次の技（予告）：</span>
      {nexts.map(k => <button key={k} disabled={!skillUsable(s, k)} className={(plan.next ?? 'normal') === k ? 'on' : ''} title={SKILLS[k].desc} onClick={() => setPlan({ ...plan, next: k })}>{skillName(s.boss.look, k)}{SKILLS[k].mana ? ` 💠${SKILLS[k].mana}` : ''}</button>)}
    </div>}
    {s.phase === 'battle' && s.boss.eyes > 0 && <div className="vs-row wrap">
      <span>👁 千里眼：</span>
      {s.heroes.filter(h => h.alive).map(h => <button key={h.seat} disabled={v.peeks.some(p => p.seat === h.seat)} onClick={() => send({ t: 'vsPeek', target: h.seat })}>{h.name}の構えを見る</button>)}
    </div>}
    {v.peeks.map(p => <p key={p.seat} className="vs-peek">👁 {name(p.seat)}：{p.submitted ? (p.stance === 'evade' ? '回避の構え' : '防御の構え') : 'まだ決めていない'}</p>)}
    <button className="primary wide" onClick={() => send({ t: 'vsPlan', plan })}>この計画で決定</button>
  </div>;
}

function Result({ v, s }: { v: RaidVsView; s: VsState }) {
  const name = (seat: number) => s.heroes.find(h => h.seat === seat)?.name ?? '';
  return <div className="vs-stage">
    <section className="card vs-result">
      <h2>{s.winner === 'heroes' ? '🎉 勇者たちの勝ち！' : `😈 ${s.boss.name}の勝ち！`}</h2>
      <p className="muted">魔王：{s.boss.name}（{LOOKS[s.boss.look].name}）・残りHP {s.boss.hp}/{s.boss.maxHp}</p>
      <ul className="vs-titles">{v.titles.map(t => <li key={t.title}><b>{t.title}</b> {name(t.seat)}（{t.value}）</li>)}</ul>
      {isHost() ? <button className="primary wide" onClick={() => send({ t: 'lobby' })}>ロビーに戻る</button> : <p className="muted">ホストがロビーに戻すのを待っています</p>}
    </section>
  </div>;
}
