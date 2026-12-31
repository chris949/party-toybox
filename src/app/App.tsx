import { useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { ConfirmDialog, ErrorBanner } from '../ui/common';
import { Home, HowToScreen } from './Home';
import { shouldShowTitle, Title } from './Title';
import { Backdrop } from './backdrop/Backdrop';
import { Room } from './Room';
import { useStore } from './store';
import { Topics } from './Topics';
import { Edit } from '../modes/tier/TopicsEditor';
import { EditFive } from '../modes/five/TopicsEditor';
import { EditFate } from '../modes/fate/TopicsEditor';
import { SoundSettings } from './SoundSettings';
import { Sound, type Scene } from '../audio/sound';

// 端末で「動きを減らす」設定をしている人には、3Dの背景を出さない
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

export function App() {
  const screen = useStore(s => s.screen);
  const pub = useStore(s => s.pub);
  const inRoom = screen === 'room' && pub;
  // タイトル画面は、開いたときに一度だけ判断する（ホームの上に重ねて出し、消えるとホームが見える）
  const [title, setTitle] = useState(shouldShowTitle);
  const [backdropReady, setBackdropReady] = useState(REDUCED); // 3Dの背景が出た（出さない場合も true）
  // 画面（フェーズ）が変わったときだけ入場の動きを付ける。同じ画面の更新では動かさない
  // 運命の二者択一は、出題から発表までキャラクターが同じ場所に居続けるので、1ゲームを通して同じ画面として扱う
  // ダイスレイドと雪だるまの日かげ取りは、盤面のページを枠の中に開いたままにするので、1ゲームを通して同じ画面として扱う（作り直すと、盤面を読み込み直してしまう）
  const key = !inRoom ? screen : pub.game === 'raid' || pub.game === 'snow' ? `room-${pub.game}-${pub.gameNo}` : pub.game === 'raidvs' && pub.phase !== 'result' ? `room-raidvs-${pub.gameNo}` : pub.game === 'fate' && pub.phase !== 'result' ? `room-fate-${pub.gameNo}` : `room-${pub.phase}-${pub.round}`;
  useEffect(() => { window.scrollTo(0, 0); }, [key]);
  // 場面ごとにBGMを切り替える（音の設定の画面では、試聴のために切り替えない）
  const scene: Scene | null = screen === 'sound' ? null : !inRoom || pub.phase === 'lobby' ? 'lobby'
    : pub.phase === 'recite' || pub.phase === 'show' || pub.phase === 'choose' || pub.phase === 'bloom' || pub.phase === 'found' || pub.phase === 'boom' || pub.phase === 'unfold' ? 'reveal' : pub.phase === 'reveal' || pub.phase === 'result' ? pub.phase : 'pick'; // 運命の二者択一は、出題も発表も同じ曲のまま（数秒ごとに曲が変わると落ち着かない）
  useEffect(() => { if (scene) Sound.setScene(scene); }, [scene]);
  // 部屋の中と、お題の設定の一覧は、PC 幅のときに横に広げる（ホームやお題の作成画面は、読みやすい幅のまま）
  useEffect(() => { document.getElementById('app')?.classList.toggle('wide', !!inRoom || screen === 'topics'); }, [inRoom, screen]);
  // 端末で「動きを減らす」設定をしている人には、揺れや回転を出さない
  return <MotionConfig reducedMotion="user">
    {/* PC 幅のタイトルとホームの後ろに、3Dの背景（スマホ幅では、何も読み込まない） */}
    {!inRoom && (screen === 'home' || title) && !REDUCED && <Backdrop sharp={title} onReady={() => setBackdropReady(true)} />}
    <motion.div key={key} className={title && !inRoom ? 'screen under-title' : 'screen'} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
      {inRoom ? <Room /> : screen === 'topics' ? <Topics /> : screen === 'edit' ? <Edit /> : screen === 'editFive' ? <EditFive /> : screen === 'editFate' ? <EditFate /> : screen === 'sound' ? <SoundSettings /> : screen === 'howto' ? <HowToScreen /> : <Home />}
    </motion.div>
    <AnimatePresence>{title && !inRoom && <Title key="title" hold={!backdropReady} onDone={() => setTitle(false)} />}</AnimatePresence>
    <ConfirmDialog />
    <ErrorBanner />
  </MotionConfig>;
}
