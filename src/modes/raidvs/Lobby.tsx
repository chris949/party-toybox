// ダイスレイドVS のロビーの設定：長さ・魔王への立候補と見た目・勇者の職業（このフォルダの README.md の 19.1）
import './styles.css';
import { RAID_MODES } from '../../core/constants';
import { send, type Pub } from '../../app/store';
import { CLASS_IDS, CLASSES } from '../raid/engine';
import { LOOK_IDS, LOOKS, VS_CLASSES, VS_LENGTHS } from './engine';

export function RaidVsLobby({ pub, host }: { pub: Pub; host: boolean }) {
  const meP = pub.players.find(p => p.id === pub.me);
  const myLook = meP?.vsBoss ?? null;
  const myClass = meP?.raidClass ?? null;
  const cands = pub.players.filter(p => p.vsBoss).map(p => p.name);
  return <>
    <h2 style={{ marginTop: 16 }}>長さ</h2>
    {host
      ? <div className="seg">{RAID_MODES.map(m => (
          <button key={m} className={pub.raidMode === m ? 'on' : ''} onClick={() => send({ t: 'raidMode', mode: m })}>{VS_LENGTHS[m].label}</button>
        ))}</div>
      : <p style={{ margin: 0, fontWeight: 800 }}>{VS_LENGTHS[pub.raidMode].label}</p>}
    <p className="muted small" style={{ margin: '6px 0 0' }}>魔王1人と勇者3人。人が座らない席は CPU が埋めます。全員が同時に行動を決めます（1ラウンド20秒）</p>
    <h2 style={{ marginTop: 16 }}>魔王に立候補する</h2>
    <div className="vs-looks">
      {LOOK_IDS.map(l => <button key={l} className={myLook === l ? 'on' : ''} aria-pressed={myLook === l} onClick={() => send({ t: 'vsBoss', look: myLook === l ? null : l })}>
        😈 {LOOKS[l].name}<small>{LOOKS[l].boss}</small>
      </button>)}
    </div>
    <p className="muted small" style={{ margin: '6px 0 0' }}>
      {cands.length ? `立候補：${cands.join('、')}（始めるときに、この中からランダムで1人）` : '立候補がいなければ、CPU の席が魔王になります（全員が人のときは、ランダムで1人）'}
    </p>
    <h2 style={{ marginTop: 16 }}>勇者になったときの職業</h2>
    <div className="raid-classes">{CLASS_IDS.map(id => {
      const c = VS_CLASSES[id];
      const who = pub.players.filter(p => p.raidClass === id).map(p => p.name);
      return (
        <button key={id} className={`raid-class ${myClass === id ? 'on' : ''}`} aria-pressed={myClass === id} onClick={() => send({ t: 'raidClass', classId: id })}>
          <img src={`${import.meta.env.BASE_URL}raid/chars/${id}_bust.png`} alt="" loading="lazy" />
          <b>{CLASSES[id].icon} {c.name}</b>
          <small>HP{c.hp}・攻{c.atk}・射程{c.range}</small>
          <small>{c.passive}</small>
          {who.length > 0 && <span className="raid-who">{who.join('、')}</span>}
        </button>
      );
    })}</div>
  </>;
}
