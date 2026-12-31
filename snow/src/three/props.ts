// スキルで広場に出てくる物：ペンギン・雪の壁・爆弾・そり・引き寄せる輪。どれも、ラウンドが終わると片づける（爆弾だけは残る）
import * as THREE from 'three';
import type { Clock } from '../clock';
import { inCubic, outBack, outCubic } from '../clock';
import { sfx } from '../sfx';
import { CARROT, COAL, COLORS, CREAM, mesh, SHAPES as S, SNOW, toyMat } from './snowman';
import type { World } from './world';

const TAU = Math.PI * 2, UP = new THREE.Vector3(0, 1, 0);
const SPARK = new THREE.MeshBasicMaterial({ color: '#ffd35a', toneMapped: false }), ROPE = toyMat('#c9a26a'), WOOD = toyMat('#c0713c');
/** ペンギン。胸のリボンは、持ち主の色 */
function penguin(color: string) {
  const g = new THREE.Group();
  g.add(
    mesh(S.ball, COAL, [0.15, 0.2, 0.14], [0, 0.21, 0]), mesh(S.ball, CREAM, [0.115, 0.165, 0.09], [0, 0.19, 0.065]),
    mesh(S.ball, COAL, [0.115, 0.11, 0.11], [0, 0.44, 0]), mesh(S.ball, CREAM, [0.085, 0.075, 0.06], [0, 0.425, 0.065]),
    mesh(S.box, toyMat(color), [0.12, 0.05, 0.03], [0, 0.335, 0.125])
  );
  const beak = mesh(S.cone, CARROT, [0.026, 0.09, 0.026], [0, 0.425, 0.155]); beak.rotation.x = Math.PI / 2; g.add(beak);
  for (const s of [-1, 1]) {
    g.add(mesh(S.ball, COAL, [0.014, 0.017, 0.01], [s * 0.04, 0.45, 0.122]), mesh(S.ball, CARROT, [0.055, 0.02, 0.08], [s * 0.065, 0.02, 0.05]));
    const wing = mesh(S.ball, COAL, [0.03, 0.12, 0.06], [s * 0.155, 0.23, 0]); wing.rotation.z = s * 0.35; g.add(wing);
  }
  // ほかの人を隠す影にはならないので、影を落とさない（光と影は受ける）
  g.traverse(o => { o.castShadow = false; });
  return g;
}
/** 爆弾と、巻きこむ範囲（まわり8マス）の赤い四角 */
function bomb(color: string) {
  const g = new THREE.Group(), body = new THREE.Group(), fuse = mesh(S.cyl, ROPE, [0.012, 0.09, 0.012], [0.03, 0.27, 0]);
  fuse.rotation.z = -0.4;
  body.add(mesh(S.ball, COAL, [0.13, 0.13, 0.13], [0, 0.13, 0]), mesh(S.cyl, toyMat(color), [0.05, 0.05, 0.05], [0, 0.255, 0]), fuse);
  const spark = new THREE.Mesh(S.ball, SPARK); spark.scale.setScalar(0.026); spark.position.set(0.05, 0.315, 0); spark.name = 'spark';
  body.add(spark);
  body.position.set(0.36, 0, 0.36);
  const area = new THREE.Mesh(new THREE.PlaneGeometry(2.92, 2.92), new THREE.MeshBasicMaterial({ color: '#ff4a3a', transparent: true, opacity: 0.17, depthWrite: false, toneMapped: false }));
  area.rotation.x = -Math.PI / 2; area.position.y = 0.012; area.renderOrder = 1;
  g.add(body, area);
  return g;
}
function wall() {
  const g = new THREE.Group();
  for (let row = 0; row < 3; row++) for (let i = 0; i < 5 - (row % 2); i++) {
    const a = (i - (4 - (row % 2)) / 2) * 0.6, b = mesh(S.box, SNOW, [0.36, 0.29, 0.2], [Math.sin(a) * 0.6, 0.15 + row * 0.3, Math.cos(a) * 0.6]);
    b.rotation.y = a; g.add(b);
  }
  return g;
}
function sled() {
  const g = new THREE.Group();
  for (const s of [-1, 1]) g.add(mesh(S.box, WOOD, [0.035, 0.04, 0.72], [s * 0.2, 0.02, 0]), mesh(S.box, WOOD, [0.035, 0.12, 0.035], [s * 0.2, 0.07, 0.34]));
  for (const z of [-0.2, 0, 0.2]) g.add(mesh(S.box, ROPE, [0.46, 0.03, 0.12], [0, 0.07, z]));
  return g;
}

export class Props {
  private birds: THREE.Group[] = [];
  private walls: THREE.Group[] = [];
  private bombs = new Map<number, THREE.Group>();
  constructor(private w: World, private clock: Clock) {}
  /** 新しい盤面を置くときに、全部を片づける */
  reset() {
    for (const g of [...this.birds, ...this.walls, ...this.bombs.values()]) this.w.scene.remove(g);
    this.birds = []; this.walls = []; this.bombs.clear();
  }
  /** 毎コマ：ペンギンがゆれ、導火線の火がちらつく */
  idle(t: number) {
    this.birds.forEach((g, i) => { g.rotation.z = Math.sin(t * 0.006 + i * 2) * 0.09; });
    for (const g of this.bombs.values()) g.getObjectByName('spark')!.scale.setScalar(0.022 + 0.012 * Math.abs(Math.sin(t * 0.017)));
  }

  /** 空から落ちてきて、ぺたっと立つ */
  async land(id: number, to: THREE.Vector3[]) {
    await Promise.all(to.map(async (p, i) => {
      const g = penguin(COLORS[id]);
      g.position.copy(p); g.rotation.y = Math.PI / 4 + this.w.yaw; g.visible = false;
      this.birds.push(g); this.w.scene.add(g);
      await this.clock.wait(i * 130);
      g.visible = true; sfx.hop();
      await this.clock.tween(420, v => { g.position.y = p.y + 3.2 * (1 - v); }, inCubic);
      sfx.land(); this.w.fx.burst(p, 7, 1.6, 0.045);
      await this.clock.tween(260, v => { g.scale.set(1.25 - 0.25 * v, 0.7 + 0.3 * v, 1.25 - 0.25 * v); }, outBack);
      g.scale.setScalar(1);
    }));
  }
  /** 雪の壁が、太陽の側にせり上がる */
  async raise(at: THREE.Vector3, sun: THREE.Vector3) {
    const g = wall(); g.position.copy(at); g.rotation.y = Math.atan2(sun.x - at.x, sun.z - at.z);
    this.walls.push(g); this.w.scene.add(g); sfx.stomp();
    await Promise.all(g.children.map(async (b, i) => {
      const y = b.position.y; b.visible = false;
      await this.clock.wait(i * 32);
      b.visible = true;
      await this.clock.tween(230, v => { b.position.y = y - 0.5 * (1 - v); }, outBack);
    }));
    this.w.fx.burst(at, 14, 2.2, 0.06);
  }
  /** ペンギンは飛びはねて帰り、壁はくずれる */
  async leave() {
    const birds = this.birds, walls = this.walls;
    if (!birds.length && !walls.length) return;
    this.birds = []; this.walls = [];
    for (const g of walls) this.w.fx.burst(g.position, 20, 2.4, 0.08);
    if (birds.length) sfx.hop();
    await this.clock.tween(380, v => {
      for (const g of birds) { g.position.y = 0.037 + 2.6 * v; g.rotation.y += 0.3; g.scale.setScalar(Math.max(0.01, 1 - v)); }
      for (const g of walls) g.scale.set(1 + 0.15 * v, Math.max(0.01, 1 - v), 1 + 0.15 * v);
    }, inCubic);
    for (const g of [...birds, ...walls]) this.w.scene.remove(g);
  }
  /** 爆弾を、いまの持ち主の足もとに置き直す（bombs は、持ち主 → 立っている所） */
  plant(bombs: Map<number, THREE.Vector3>) {
    for (const [id, g] of this.bombs) if (!bombs.has(id)) { this.w.scene.remove(g); this.bombs.delete(id); }
    for (const [id, p] of bombs) {
      let g = this.bombs.get(id);
      if (!g) { g = bomb(COLORS[id]); this.bombs.set(id, g); this.w.scene.add(g); }
      g.visible = true; g.position.copy(p);
    }
  }
  /** 爆発する。爆弾がある人の分は、爆弾が消える */
  async boom(id: number, at: THREE.Vector3) {
    const g = this.bombs.get(id);
    if (g && g.position.distanceTo(at) < 0.1) {
      sfx.charge();
      await this.clock.tween(360, v => { g.children[0].scale.setScalar(1 + 0.5 * v + 0.12 * Math.sin(v * 40)); });
      g.visible = false; g.children[0].scale.setScalar(1);
    }
    const flash = new THREE.Mesh(S.ball, new THREE.MeshBasicMaterial({ color: '#fff3c8', transparent: true, depthWrite: false, toneMapped: false }));
    flash.position.copy(at).setY(0.3); this.w.scene.add(flash);
    sfx.pop(); sfx.stomp();
    this.w.trauma = Math.min(1, this.w.trauma + 0.7);
    this.w.fx.burst(at, 34, 4.4, 0.09); this.w.smoke.burst(at.clone().setY(0.3), 14, 2, 0.16);
    await this.clock.tween(300, v => { flash.scale.setScalar(0.2 + 1.3 * v); flash.material.opacity = 0.85 * (1 - v); }, outCubic);
    this.w.scene.remove(flash); flash.material.dispose();
  }
  /** 磁石：輪が相手まで飛んで、引っぱって戻る */
  async magnet(from: THREE.Vector3, to: THREE.Vector3) {
    const mat = new THREE.MeshBasicMaterial({ color: '#ff5d6c', transparent: true, depthWrite: false, toneMapped: false }), d = to.clone().sub(from).normalize(),
      rings = [0, 1, 2].map(() => { const r = new THREE.Mesh(S.torus, mat); r.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d); r.scale.set(0.2, 0.2, 0.08); this.w.scene.add(r); return r; });
    sfx.whirl();
    await this.clock.tween(420, v => { rings.forEach((r, i) => { r.position.lerpVectors(from, to, Math.max(0, Math.min(1, v * 1.5 - i * 0.22))).addScaledVector(UP, 0.4); }); });
    void this.clock.tween(340, v => { rings.forEach(r => { r.position.lerpVectors(to, from, v).addScaledVector(UP, 0.4); }); mat.opacity = 1 - v; }).then(() => { rings.forEach(r => this.w.scene.remove(r)); mat.dispose(); });
  }
  /** そりを、root の足もとに付ける（すべり終わったら、返した関数で外す） */
  ride(root: THREE.Object3D) { const g = sled(); root.add(g); return () => { root.remove(g); }; }
  /** 建物が、ひとを飲みこんで（または吐き出して）、ぷるんとふくらむ */
  async gulp(block: THREE.Object3D) {
    sfx.boing();
    await this.clock.tween(420, v => { const b = Math.sin(v * TAU) * 0.1 * (1 - v); block.scale.set(1 + b, 1 - b, 1 + b); });
    block.scale.setScalar(1);
  }
}
