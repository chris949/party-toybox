import type { Random } from './random';
import type { Topic } from '../modes/tier/topics';
import type { FiveTopic } from '../modes/five/topics';
import type { TierState } from '../modes/tier/rules';
import type { FiveState } from '../modes/five/rules';
import type { FateQuestion } from '../modes/fate/questions';
import type { FateState, Side } from '../modes/fate/rules';
import type { HaikuStyle } from '../modes/haiku/themes';
import type { HaikuState } from '../modes/haiku/rules';
import type { BluffState } from '../modes/bluff/rules';
import type { BouquetState } from '../modes/bouquet/rules';
import type { BlendState } from '../modes/blend/rules';
import type { BombState, BombStyle } from '../modes/bomb/rules';
import type { RelayState } from '../modes/relay/rules';
import type { RaidMode, RaidState } from '../modes/raid/rules';
import type { ClassId as RaidClass } from '../modes/raid/engine';
import type { Stamp } from '../modes/relay/stamps';
import type { RaidVsState } from '../modes/raidvs/rules';
import type { Look as VsLook } from '../modes/raidvs/engine';
import type { SnowState } from '../modes/snow/rules';
import type { Plan as SnowPlan } from '../modes/snow/engine';
import type { Ability as SnowAbility } from '../modes/snow/skills';

export interface Player {
  id: string;
  key: string;      // なりすまし防止の鍵（本人とホストだけが知る）
  name: string;
  online: boolean;
  score: number;
  version: string;  // 参加者が開いているアプリの版
  chara: number;    // 運命の二者択一で使うキャラクターの番号
  editing?: boolean; // ロビーでお題を編集中か
  bot?: boolean;     // CPU の参加者か（ホストが足す。動くモードは room.ts の BOT_MODES）
}

export const PICK_MODES = { random: '全部からランダム', each: '作成者ごとに1つずつ' } as const;
export type PickMode = keyof typeof PICK_MODES;

export const GAME_MODES = { tier: 'ティアリスト', five: 'セレクトファイブ', fate: '運命の二者択一', haiku: 'ハイカー575', bluff: 'ブラインドブラフ', bouquet: 'ワードブーケ', blend: 'まぎれろ！', bomb: '爆弾まわし', relay: 'スタンプ伝言', raid: 'ダイスレイド', raidvs: 'ダイスレイドVS', snow: '雪だるまの日かげ取り' } as const;
export type GameMode = keyof typeof GAME_MODES;
// まだ作っている途中のモード：ロビーの一覧・ホームのあそびかた・タイトル画面には出さない（動作確認の ?dev のときだけ、ロビーに出す）
export const HIDDEN_MODES: readonly GameMode[] = ['raidvs', 'snow'];
export const PUBLIC_MODES = (Object.keys(GAME_MODES) as GameMode[]).filter(k => !HIDDEN_MODES.includes(k));

// ホストだけが持つ部屋の状態
export interface RoomState {
  code: string;
  hostId: string;
  minPlayers: number;
  gameNo: number;
  gameMode: GameMode; // 次に遊ぶモード
  pickMode: PickMode;
  timeLimit: number; // 並び替えの制限時間（秒）
  fateTime: number;  // 運命の二者択一の1問の制限時間（秒）
  fateQuota: number; // 運命の二者択一で、1人がお立ち台に立つ回数
  fateLives: number; // 運命の二者択一のライフ（残機）
  haikuStyle: HaikuStyle; // ハイカー575 の遊び方（お題持ち寄り／17文字ぜんぶ）
  haikuTime: number;      // ハイカー575 の1文字の制限時間（秒）
  bluffTime: number;      // ブラインドブラフの、しゃべる時間（秒）
  bouquetTime: number;    // ワードブーケの、文を作る時間（秒）
  bouquetGoal: number;    // ワードブーケの終わり方（0 = 全員が親を1回。3・5 = 先取）
  bouquetsBy: Record<string, string[]>; // ワードブーケのお題
  bouquetWordsBy: Record<string, string[]>; // ワードブーケの、持ち寄りの言葉
  blendLinesBy: Record<string, string[]>;   // まぎれろ！の、持ち寄りのセリフ
  bouquetHand: number;    // ワードブーケの、手札の枚数
  bouquetMix: boolean;    // ワードブーケの言葉：true = プリセットと混ぜる／false = 持ち寄りだけ
  bouquetAll: boolean;    // ワードブーケの並べ方：true = 配られたカードをぜんぶ使う／false = 自由に並べる
  bouquetAllHand: number; // 「ぜんぶ使う」のときの、手札の枚数
  blendTime: number;      // まぎれろ！の、かくれる時間（秒）
  blendCrowd: number;     // まぎれろ！の、舞台にいるキャラクターの数
  blendAmmo: number;      // まぎれろ！の、さがす人1人あたりの弾の数
  bombRounds: number;     // 爆弾まわしの、爆発の回数
  bombFuse: number;       // 爆弾まわしの、導火線の長さ（BOMB_FUSES の番号）
  bombStyle: BombStyle;   // 爆弾まわしの答え方（選択式／入力式）
  relayTime: number;      // スタンプ伝言の、絵を作る時間（秒）
  raidMode: RaidMode;     // ダイスレイドの長さ（クイック／スタンダード）
  raidClassBy: Record<string, RaidClass>; // ダイスレイドで、各自が選んだ職業（選んでいない人は、空いている職業になる）
  vsBossBy: Record<string, VsLook>;      // ダイスレイドVS で、魔王に立候補した人と、選んだ見た目
  haikusBy: Record<string, string[]>; // ハイカー575 のお題（上の五文字）
  players: Player[];
  topicsBy: Record<string, Topic[]>;
  fivesBy: Record<string, FiveTopic[]>; // セレクトファイブのお題
  fatesBy: Record<string, FateQuestion[]>; // 運命の二者択一の問題
  game: TierState | FiveState | FateState | HaikuState | BluffState | BouquetState | BlendState | BombState | RelayState | RaidState | RaidVsState | SnowState | null; // null = ロビー
}

// 状態を進める操作。from は操作した人（タイマーはホスト）
export type Action =
  | { t: 'join'; name: string; key: string; topics: Topic[]; fives?: FiveTopic[]; fates?: FateQuestion[]; haikus?: string[]; bouquets?: string[]; bouquetWords?: string[]; blendLines?: string[]; chara?: number; version: string; bot?: boolean }
  | { t: 'leave' }
  | { t: 'mode'; mode: PickMode }
  | { t: 'time'; sec: number }
  | { t: 'game'; mode: GameMode }
  | { t: 'fateTime'; sec: number }
  | { t: 'fateQuota'; n: number }
  | { t: 'fateLives'; n: number }
  | { t: 'haikuStyle'; style: HaikuStyle }
  | { t: 'haikuTime'; sec: number }
  | { t: 'bluffTime'; sec: number }
  | { t: 'bouquetTime'; sec: number }
  | { t: 'bouquetGoal'; n: number }
  | { t: 'bouquetHand'; n: number }
  | { t: 'bouquetMix'; on: boolean }
  | { t: 'bouquetAll'; on: boolean }
  | { t: 'bouquetAllHand'; n: number }
  | { t: 'blendTime'; sec: number }
  | { t: 'blendCrowd'; n: number }
  | { t: 'blendAmmo'; n: number }
  | { t: 'bombRounds'; n: number }
  | { t: 'bombFuse'; n: number }
  | { t: 'bombStyle'; style: BombStyle }
  | { t: 'bombPick'; round: number; i: number }   // 爆弾まわし：自分のお題の選択肢を1つ選ぶ
  | { t: 'relayTime'; sec: number }
  | { t: 'raidMode'; mode: RaidMode }
  | { t: 'raidClass'; classId: RaidClass }       // ダイスレイド：ロビーで、自分の職業を選ぶ
  | { t: 'raidAct'; seq: number; action: unknown } // ダイスレイド：自分の番の操作（中身は、ルールの側で検査する）
  | { t: 'vsBoss'; look: VsLook | null }         // ダイスレイドVS：ロビーで、魔王に立候補する（null で取り下げ）
  | { t: 'vsPlan'; plan: unknown }               // ダイスレイドVS：このラウンドの計画（中身は、ルールの側で直す）
  | { t: 'vsPeek'; target: number }              // ダイスレイドVS：見破り・千里眼を使う
  | { t: 'snowPlan'; seq: number; plan: SnowPlan }        // 雪だるまの日かげ取り：このラウンドの計画
  | { t: 'snowTake'; seq: number; ability: SnowAbility }  // 雪だるまの日かげ取り：スキルを1枚取る
  | { t: 'snowSeen'; seq: number }                       // 雪だるまの日かげ取り：演出を見終わった
  | { t: 'relayDraw'; step: number; stamps: Stamp[] } // スタンプ伝言：絵を出す
  | { t: 'relayGuess'; step: number; text: string }   // スタンプ伝言：言葉で答える
  | { t: 'toss'; round: number; to: string }      // 爆弾まわし：正解を当てたあと、爆弾を渡す
  | { t: 'tick' }                                  // まぎれろ！：位置を進める／爆弾まわし：導火線を進める など（ホストのタイマーが出す）
  | { t: 'go'; round: number; x: number; z: number } // まぎれろ！：かくれる人の行き先
  | { t: 'grab'; round: number }                   // まぎれろ！：ほしを取る
  | { t: 'shoot'; round: number; i: number }       // まぎれろ！：「これが人だ」と撃つ
  | { t: 'aim'; round: number; x: number; z: number; on: boolean } // まぎれろ！：狙っている場所（on = false で、狙うのをやめた）
  | { t: 'phrase'; round: number; tokens: number[] } // ワードブーケ：並べた文を提出する（0以上 = 手札の番号、負の数 = 助詞）
  | { t: 'redraw'; round: number }                    // ワードブーケ：手札を引き直す
  | { t: 'choose'; round: number; id: string }        // ワードブーケ：親が、いちばん刺さったものを選ぶ
  | { t: 'bet'; round: number; go: boolean }  // ブラインドブラフ：勝負（true）か、降りる（false）か
  | { t: 'kana'; step: number; ch: string }   // ハイカー575：1文字書く
  | { t: 'rate'; round: number; n: number }   // ハイカー575：作品に★を付ける
  | { t: 'chara'; n: number }
  | { t: 'topics'; topics: Topic[]; fives?: FiveTopic[]; fates?: FateQuestion[]; haikus?: string[]; bouquets?: string[]; bouquetWords?: string[]; blendLines?: string[] } // ロビーで持っていくお題を送り直す
  | { t: 'editing'; on: boolean }
  | { t: 'retract'; round: number } // 決定した予想・回答を取り消す
  | { t: 'move'; side: Side }
  | { t: 'pause' }
  | { t: 'five'; round: number; picks: number[]; partial?: boolean }
  | { t: 'start' }
  | { t: 'kick'; id: string }
  | { t: 'lobby' }
  | { t: 'rank'; order: (number | null)[]; partial?: boolean }
  | { t: 'guess'; round: number; order: number[] }
  | { t: 'force' }
  | { t: 'reveal-all' }
  | { t: 'next' }
  | { t: 'timeUp' }
  | { t: 'revealStep' };

export type ActionFrom = Action & { from: string };

export interface Ctx {
  now: number;
  random: Random;
}

export interface Timer {
  at: number;
  action: Action;
}
