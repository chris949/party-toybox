// 雪だるまの日かげ取りのロビー：人数の説明と、スキル・ユニゾンの一覧（このフォルダの README.md の 20.1）
import './styles.css';
import { SNOW_MAX_PLAYERS, SNOW_SEATS } from '../../core/constants';
import { ABILITIES, ABILITY_IDS, FUSIONS, FUSION_IDS } from './skills';

export function SnowLobby() {
  return <>
    <p className="muted small" style={{ margin: '16px 0 0' }}>2〜{SNOW_MAX_PLAYERS}人。雪だるまが{SNOW_SEATS}体に足りない分は、CPU が入ります（8ラウンド・約10分）</p>
    <details className="snow-book">
      <summary>スキルとユニゾンの一覧</summary>
      <h3>スキル</h3>
      <ul>{ABILITY_IDS.map(a => <li key={a}><i>{ABILITIES[a].icon}</i><b>{ABILITIES[a].name}</b><span>{ABILITIES[a].text}</span></li>)}</ul>
      <h3>ユニゾン（2つのスキルがそろうと、好きなときに1回だけ発動できる）</h3>
      <ul>{FUSION_IDS.map(f => <li key={f}><i>{FUSIONS[f].icon}</i>
        <b>{FUSIONS[f].name}<small>{ABILITIES[FUSIONS[f].a].name}＋{ABILITIES[FUSIONS[f].b].name}</small></b><span>{FUSIONS[f].text}</span></li>)}</ul>
    </details>
  </>;
}
