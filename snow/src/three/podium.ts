// 表彰式の道具：お立ち台・王冠・光の柱・紙吹雪（流れは screens/result.ts）
import * as THREE from 'three';
import { outBack, outBounce, type Clock } from '../clock';
import { toyMat } from './snowman';

const FACE = Math.PI / 4; // 台の正面を、カメラのほうへ向ける
const DEEP = 1.1, METAL = ['#f5b82e', '#b9c6da', '#cf8f55'], TOPS = [1.3, 0.92, 0.62];
const PAPER = ['#ff6f6f', '#ffc83d', '#36c99a', '#4aa6f0', '#ff9f43', '#ffffff'];
export interface Stand { rank: number; /** 横の位置 */ x: number; /** 台の高さ */ top: number; wide: number }

/** 台の並べ方：1人目をまん中、2人目を左、3人目を右に。ranks は、順位の順に並んだもの（同点があれば同じ数字が続く） */
export function arrange(ranks: number[]): Stand[] {
  const wide = Math.min(1.42, 6.6 / ranks.length), slot = ranks.map((_, i) => (i % 2 ? -1 : 1) * Math.ceil(i / 2)),
    mid = (Math.min(...slot) + Math.max(...slot)) / 2;
  return ranks.map((rank, i) => ({ rank, x: (slot[i] - mid) * wide, top: TOPS[rank - 1], wide }));
}

const texture = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
/** 台の正面に付ける、順位の数字 */
const plate = (rank: number) => texture(128, 128, g => {
  g.fillStyle = '#fffaf0';
  g.beginPath();
  g.arc(64, 64, 62, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#232b4d';
  g.font = '900 92px "Hiragino Maru Gothic ProN", system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(rank), 64, 70);
});

export class Podium {
  root = new THREE.Group();
  private blocks: THREE.Group[] = [];
  private beams: THREE.Mesh[] = [];
  private paper: THREE.InstancedMesh;
  private seeds: number[][] = [];
  constructor(readonly stands: Stand[], private clock: Clock) {
    this.root.rotation.y = FACE;
    const box = new THREE.BoxGeometry(1, 1, 1), snow = toyMat('#f8fbff', true),
      ray = texture(4, 128, g => { const q = g.createLinearGradient(0, 0, 0, 128); q.addColorStop(0, '#000'); q.addColorStop(1, '#ffe9a8'); g.fillStyle = q; g.fillRect(0, 0, 4, 128); });
    for (const s of stands) {
      const g = new THREE.Group(), body = new THREE.Mesh(box, toyMat(METAL[s.rank - 1])), cap = new THREE.Mesh(box, snow),
        r = Math.min(0.3, s.top * 0.33), num = new THREE.Mesh(new THREE.CircleGeometry(r, 32), new THREE.MeshBasicMaterial({ map: plate(s.rank), toneMapped: false }));
      body.scale.set(s.wide - 0.06, s.top - 0.06, DEEP); // 上に載る雪の面と重ならないよう、少し低くする（重なると、しま模様になる）
      body.position.y = (s.top - 0.06) / 2;
      cap.scale.set(s.wide, 0.1, DEEP + 0.08);
      cap.position.y = s.top - 0.05;
      num.position.set(0, (s.top - 0.06) / 2, DEEP / 2 + 0.012);
      for (const m of [body, cap]) m.castShadow = m.receiveShadow = true;
      // 台のふちに積もった雪が、少し垂れている
      for (let i = 0; i < 5; i++) {
        const drip = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), snow), w = 0.07 + (i * 7 % 3) * 0.025;
        drip.scale.set(w, w * 1.25, 0.05);
        drip.position.set((i / 4 - 0.5) * (s.wide - 0.24), s.top - 0.1, DEEP / 2 + 0.03);
        g.add(drip);
      }
      g.add(body, cap, num);
      g.position.set(s.x, -s.top - 0.2, 0);
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.34, 0.78, 5, 28, 1, true),
        new THREE.MeshBasicMaterial({ map: ray, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })
      );
      beam.position.set(s.x, s.top + 2.5, 0);
      beam.visible = false;
      this.blocks.push(g);
      this.beams.push(beam);
      this.root.add(g, beam);
    }
    // 紙吹雪：1枚ずつの位置を、時間だけから計算する（途中の状態を持たない）
    this.paper = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.11, 0.16), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), 170);
    this.paper.frustumCulled = false;
    this.paper.visible = false;
    for (let i = 0; i < this.paper.count; i++) {
      this.seeds.push(Array.from({ length: 6 }, Math.random));
      this.paper.setColorAt(i, new THREE.Color(PAPER[i % PAPER.length]));
    }
    this.root.add(this.paper);
  }
  /** 台の上・広場の上の点（x は横、z は手前）を、世界の座標にする */
  spot(x: number, y: number, z: number) { return new THREE.Vector3(x, y, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), FACE); }
  /** 雪の下から、台がせり上がる */
  async rise() {
    await Promise.all(this.blocks.map(async (g, i) => {
      const from = g.position.y;
      await this.clock.wait(Math.abs(this.stands[i].x) * 90);
      await this.clock.tween(620, v => { g.position.y = from * (1 - v); }, outBack);
    }));
  }
  /** 光の柱を当てる（on = false で消す） */
  async light(rank: number, on = true) {
    const list = this.beams.filter((_, i) => this.stands[i].rank === rank);
    await this.clock.tween(260, v => { for (const b of list) { const k = on ? v : 1 - v; b.visible = k > 0.01; (b.material as THREE.MeshBasicMaterial).opacity = 0.24 * k; } });
  }
  confetti(ms = 9000) {
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3();
    return this.clock.tween(ms, v => {
      const t = v * ms / 1000;
      this.paper.visible = v < 1;
      this.seeds.forEach(([a, b, c, d, f, h], i) => {
        // 少しずつ遅れて降り始める。横に揺れながら落ち、雪に着くと消える
        const age = t - d * ms / 1000 * 0.55, y = 5.6 - age * (1.25 + f * 0.7), k = age < 0 || y < 0.05 ? 0 : 1;
        p.set((a - 0.5) * 7.4 + Math.sin(age * 2 + h * 9) * 0.28, y, (b - 0.5) * 4.6 + Math.cos(age * 1.7 + c * 9) * 0.22);
        this.paper.setMatrixAt(i, m.compose(p, q.setFromEuler(e.set(age * (2 + c * 4), age * (3 + h * 3), f * 6)), s.setScalar(k)));
      });
      this.paper.instanceMatrix.needsUpdate = true;
    });
  }
}

/** 1位の頭の上に浮かぶ王冠 */
export function makeCrown() {
  const g = new THREE.Group(), gold = toyMat('#ffc62e'), red = toyMat('#e2574c'),
    ring = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.18, 0.13, 24, 1, true), gold);
  gold.side = THREE.DoubleSide;
  g.add(ring);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2, tip = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.17, 4), gold), gem = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), red);
    tip.position.set(Math.cos(a) * 0.195, 0.14, Math.sin(a) * 0.195);
    gem.position.set(Math.cos(a) * 0.2, 0.24, Math.sin(a) * 0.2);
    g.add(tip, gem);
  }
  g.traverse(o => { o.castShadow = true; });
  return g;
}
export const drop = (clock: Clock, crown: THREE.Object3D, to: THREE.Vector3) =>
  clock.tween(720, v => { crown.position.set(to.x, to.y + 2.6 * (1 - v), to.z); crown.rotation.y = v * Math.PI * 3; }, outBounce);
