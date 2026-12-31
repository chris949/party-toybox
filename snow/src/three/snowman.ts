// 雪だるまの形と、溶けるときの崩れ方（8種類）
import * as THREE from 'three';
import { inCubic, inOut, outBack, outBounce, outCubic, type Clock } from '../clock';
import type { Fall, Man } from '../../../src/modes/snow/engine';
import { sfx } from '../sfx';

export const COLORS = ['#e2574c', '#3e8ede', '#f2b632', '#35a97c', '#9a63d6', '#f28bb1', '#4bc3d8', '#8a5a3a'];
const TAU = Math.PI * 2;

/** 動く物の材質：広場の焼き込みと同じ「上は青・下は桃」の空の光を、式で当てる */
export function toyMat(color: string, snow = false) {
  const m = new THREE.MeshLambertMaterial({ color });
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN; varying vec3 vWP;').replace(
      '#include <project_vertex>',
      '#include <project_vertex>\nvWN = normalize(mat3(modelMatrix) * objectNormal); vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;'
    );
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN; varying vec3 vWP;').replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      vec3 wn = normalize(vWN);
      vec3 sky = mix(vec3(0.62, 0.46, 0.55), vec3(0.42, 0.60, 0.98), wn.y * 0.5 + 0.5);
      float ground = smoothstep(-0.02, 0.32, vWP.y);
      reflectedLight.indirectDiffuse += diffuseColor.rgb * sky * mix(0.55, 1.0, ground) * ${snow ? '0.82' : '0.74'};
      ${snow ? 'float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 3.0); reflectedLight.indirectDiffuse += vec3(0.30, 0.42, 0.62) * rim * 0.45;' : ''}`);
  };
  m.customProgramCacheKey = () => (snow ? 'toy-snow' : 'toy');
  return m;
}

const G = {
  ball: new THREE.SphereGeometry(1, 14, 10), cone: new THREE.ConeGeometry(1, 1, 12), cyl: new THREE.CylinderGeometry(1, 1, 1, 18), torus: new THREE.TorusGeometry(1, 0.3, 7, 20),
  bucket: new THREE.CylinderGeometry(1.0, 0.78, 1, 24), box: new THREE.BoxGeometry(1, 1, 1), disc: new THREE.CircleGeometry(1, 36),
};
// 手で丸めたような、少しでこぼこした玉
const lumpy = (() => { const g = new THREE.SphereGeometry(1, 24, 16), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i), k = 1 + 0.022 * (Math.sin(v.x * 5 + 1) + Math.sin(v.y * 6 + 2) + Math.sin(v.z * 5.5 + 4)); p.setXYZ(i, v.x * k, v.y * k * 0.95, v.z * k); } g.computeVertexNormals(); return g; })();
const SNOW = toyMat('#f8fbff', true), COAL = toyMat('#20242c'), CARROT = toyMat('#f0803a'), TWIG = toyMat('#6b4a30'), IRON = toyMat('#8b93a3'),
  CREAM = toyMat('#fff4e4'), ICE = toyMat('#7cc4f2', true), GLASS = toyMat('#e6f7ff', true), FLAME = toyMat('#ff5a2e'), FLAME2 = toyMat('#ffb02e'), STRAW = toyMat('#e8c27a'), NAVY = toyMat('#2a2f5e'), SPIKE = toyMat('#4d8fd6');
/** 凍った体を包む、すきとおった氷 */
const FROST = new THREE.MeshLambertMaterial({ color: '#a8dcff', emissive: '#3f7fb8', emissiveIntensity: 0.35, transparent: true, opacity: 0.42, depthWrite: false });
/** 火の粉と煙の材質 */
export const EMBER = new THREE.MeshBasicMaterial({ color: '#ff8a1e', toneMapped: false }),
  SMOKE = new THREE.MeshBasicMaterial({ color: '#4a4152', transparent: true, opacity: 0.5, depthWrite: false });
const mesh = (g: THREE.BufferGeometry, m: THREE.Material, s: [number, number, number], p: [number, number, number] = [0, 0, 0]) => {
  const o = new THREE.Mesh(g, m); o.scale.set(...s); o.position.set(...p); o.castShadow = o.receiveShadow = true; return o;
};

export { G as SHAPES, mesh, SNOW, COAL, CARROT, CREAM };
/** 帽子は人ごとに違う形（色だけでなく、形でも見分けられるように） */
export function makeHat(kind: number, color: string) {
  const g = new THREE.Group(), c = toyMat(color);
  switch (kind % 5) {
    case 0: g.add(
      mesh(G.cyl, COAL, [0.24, 0.03, 0.24]), mesh(G.cyl, COAL, [0.155, 0.24, 0.155], [0, 0.13, 0]), mesh(G.cyl, c, [0.16, 0.055, 0.16], [0, 0.055, 0])
    );
    break;
    case 1: {
      const b = mesh(G.bucket, c, [0.2, 0.24, 0.2], [0, 0.1, 0]);
      b.rotation.z = Math.PI;
      g.add(b, mesh(G.torus, IRON, [0.2, 0.2, 0.035], [0, -0.01, 0]));
      g.children[1].rotation.x = Math.PI / 2;
      g.rotation.z = -0.16;
      break;
    }
    case 2: g.add(
      mesh(G.ball, c, [0.215, 0.2, 0.215], [0, 0.02, 0]), mesh(G.torus, CREAM, [0.19, 0.19, 0.19], [0, -0.01, 0]),
      mesh(G.ball, CREAM, [0.075, 0.075, 0.075], [0, 0.25, 0])
    );
    g.children[1].rotation.x = Math.PI / 2;
    g.children[1].scale.set(0.185, 0.185, 0.16);
    break;
    case 3: g.add(mesh(G.cone, c, [0.17, 0.42, 0.17], [0, 0.19, 0]), mesh(G.ball, CREAM, [0.05, 0.05, 0.05], [0, 0.41, 0]));
    for (let i = 0; i < 6; i++) {
      const a = i * 2.2, y = 0.05 + i * 0.045;
      g.add(mesh(G.ball, CREAM, [0.024, 0.024, 0.024], [Math.cos(a) * (0.165 - y * 0.38), y, Math.sin(a) * (0.165 - y * 0.38)]));
    }
    break;
    default: {
      const pot = mesh(G.cyl, c, [0.2, 0.17, 0.2], [0, 0.07, 0]);
      g.add(pot, mesh(G.cyl, IRON, [0.215, 0.025, 0.215], [0, -0.005, 0]), mesh(G.box, COAL, [0.26, 0.035, 0.05], [0.31, 0.08, 0]));
      g.rotation.z = 0.1;
    }
  }
  return g;
}

export type Mood = 'normal' | 'panic' | 'calm' | 'dizzy';
export class Snowman {
  root = new THREE.Group();      // マスの位置と向き
  body = new THREE.Group();      // 大きさ（1段ごとに小さくなる）
  low: THREE.Mesh;
  ball: THREE.Mesh;
  buttons = new THREE.Group();
  head = new THREE.Group();
  hat: THREE.Group;
  scarf = new THREE.Group();
  arms: THREE.Group[] = [];
  puddle: THREE.Mesh;
  k = 1;
  /** ライフが0になった瞬間：帽子の下から目だけ見える水たまり。このあと太陽になって昇る */
  flat = false;
  /** 頭の上に雲があるか（名札を、その上に出す） */
  get cloudy() { return this.gear.cloud.visible; }
  private gear: Record<'hat' | 'parasol' | 'sumo' | 'igloo' | 'armor' | 'mirror' | 'phoenix' | 'frost' | 'cloud' | 'bound', THREE.Group>;
  private eyes: THREE.Mesh[] = []; private mouth: THREE.Mesh; private seed = Math.random() * 9; private hatTilt: number;
  constructor(public id: number, public color: string, private clock: Clock, private fx: Particles) {
    this.low = mesh(lumpy, SNOW, [0.31, 0.29, 0.31], [0, 0.265, 0]);
    this.head.position.y = 0.69; this.ball = mesh(lumpy, SNOW, [0.215, 0.205, 0.215]); this.head.add(this.ball);
    for (const s of [-1, 1]) {
      const e = mesh(G.ball, COAL, [0.027, 0.032, 0.02], [s * 0.078, 0.045, 0.188]); e.castShadow = false; this.eyes.push(e); this.head.add(e);
    }
    this.mouth = mesh(G.ball, COAL, [0.05, 0.012, 0.016], [0, -0.085, 0.186]); this.mouth.castShadow = false;
    const nose = mesh(G.cone, CARROT, [0.034, 0.2, 0.034], [0, -0.01, 0.28]); nose.rotation.x = Math.PI / 2; this.head.add(this.mouth, nose);
    this.hat = makeHat(id, color); this.hat.position.y = 0.175; this.head.add(this.hat); this.hatTilt = this.hat.rotation.z;
    const c = toyMat(color), ring = mesh(G.torus, c, [0.165, 0.165, 0.2], [0, 0.515, 0]);
    ring.rotation.x = Math.PI / 2;
    const tail = mesh(G.box, c, [0.075, 0.22, 0.035], [0.11, 0.4, 0.235]);
    tail.rotation.set(-0.35, 0, 0.12);
    this.scarf.add(ring, tail);
    for (const s of [-1, 1]) {
      const a = new THREE.Group();
      a.position.set(s * 0.26, 0.42, 0.02);
      const t = mesh(G.cyl, TWIG, [0.014, 0.3, 0.014], [s * 0.14, 0.05, 0]);
      t.rotation.z = -s * 1.2;
      const f = mesh(G.cyl, TWIG, [0.01, 0.1, 0.01], [s * 0.25, 0.13, 0]);
      f.rotation.z = -s * 0.3;
      a.add(t, f);
      this.arms.push(a);
    }
    for (const y of [0.24, 0.36]) {
      const b = mesh(G.ball, COAL, [0.022, 0.022, 0.016], [0, y, 0.305 - (y - 0.24) * 0.22]); b.castShadow = false; this.buttons.add(b);
    }
    this.body.add(this.low, this.buttons, this.head, this.scarf, ...this.arms);
    const pm = new THREE.MeshBasicMaterial({ color: '#a9d3f5', transparent: true, opacity: 0.72, depthWrite: false });
    this.puddle = new THREE.Mesh(G.disc, pm);
    this.puddle.rotation.x = -Math.PI / 2;
    this.puddle.position.y = 0.006;
    this.puddle.scale.setScalar(0.001);
    this.puddle.renderOrder = 1;
    // スキルの持ち物：デコイハット（重ねた麦わら帽子）・サンシェード・まわし・アイスドーム・氷のよろい・鏡・火の鳥の羽・凍った体・雲・とげ
    const G4 = () => { const g = new THREE.Group(); g.visible = false; return g; }, hat = G4(), parasol = G4(), sumo = G4(), igloo = G4(), armor = G4(), mirror = G4(), phoenix = G4(), frost = G4(), cloud = G4(), bound = G4();
    this.gear = { hat, parasol, sumo, igloo, armor, mirror, phoenix, frost, cloud, bound };
    hat.add(
      mesh(G.cyl, STRAW, [0.27, 0.022, 0.27]), mesh(G.ball, STRAW, [0.16, 0.13, 0.16], [0, 0.03, 0]),
      mesh(G.cyl, toyMat('#d8434e'), [0.163, 0.035, 0.163], [0, 0.03, 0])
    );
    hat.position.y = 0.47;
    hat.rotation.z = 0.14;
    this.head.add(hat);
    parasol.add(
      mesh(G.cyl, TWIG, [0.014, 0.86, 0.014], [0, 0.43, 0]), mesh(G.cone, c, [0.4, 0.2, 0.4], [0, 0.88, 0]),
      mesh(G.torus, CREAM, [0.385, 0.385, 0.06], [0, 0.785, 0]), mesh(G.ball, CREAM, [0.03, 0.03, 0.03], [0, 0.99, 0])
    );
    parasol.children[2].rotation.x = Math.PI / 2;
    parasol.position.set(0.36, 0.34, 0.02);
    parasol.rotation.z = 0.2;
    parasol.traverse(o => { o.castShadow = false; });
    sumo.add(mesh(G.torus, NAVY, [0.27, 0.27, 0.32], [0, 0.17, 0]), mesh(G.box, NAVY, [0.13, 0.2, 0.05], [0, 0.12, 0.31]));
    sumo.children[0].rotation.x = Math.PI / 2;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(1, 22, 12, Math.PI * 0.86, Math.PI * 1.28, 0, Math.PI / 2),
      (() => { const q = toyMat('#eaf4ff', true); q.side = THREE.DoubleSide; return q; })()
    );
    dome.scale.set(0.47, 0.98, 0.47);
    dome.position.z = -0.06;
    igloo.add(dome);
    armor.add(mesh(G.torus, ICE, [0.29, 0.29, 0.4], [0, 0.33, 0]), ...[-1, 1].map(s => mesh(G.ball, ICE, [0.115, 0.085, 0.13], [s * 0.225, 0.49, 0])));
    armor.children[0].rotation.x = Math.PI / 2;
    mirror.add(mesh(G.cyl, GLASS, [0.13, 0.02, 0.13]), mesh(G.torus, STRAW, [0.135, 0.135, 0.07]), mesh(G.cyl, STRAW, [0.018, 0.16, 0.018], [0, 0, 0.21]));
    mirror.children[1].rotation.x = mirror.children[2].rotation.x = Math.PI / 2;
    mirror.position.set(-0.4, 0.52, 0.16);
    mirror.rotation.x = Math.PI / 2;
    phoenix.add(...[-0.55, 0, 0.55].map((r, i) => { const f = mesh(G.cone, i === 1 ? FLAME : FLAME2, [0.05, i === 1 ? 0.4 : 0.3, 0.025], [Math.sin(-r) * 0.16, 0.2 + Math.cos(r) * 0.13, -0.17]); f.rotation.z = r; return f; }));
    this.head.add(phoenix);
    const cube = new THREE.Mesh(G.box, FROST); cube.scale.set(0.74, 1.02, 0.74); cube.position.y = 0.5; cube.renderOrder = 2; frost.add(cube);
    // 雲は、頭の上にうかべ、守られる範囲（まわり8マス）を、足もとのうすい影で見せる
    cloud.add(...([[0, 0, 0.27], [0.28, -0.04, 0.2], [-0.28, -0.04, 0.2], [0.12, 0.13, 0.21], [-0.14, 0.11, 0.18]] as const).map(([x, y, r]) => { const b = mesh(G.ball, SNOW, [r, r * 0.72, r], [x, 1.72 + y, 0]); b.castShadow = b.receiveShadow = false; return b; }));
    const under = new THREE.Mesh(G.disc, new THREE.MeshBasicMaterial({ color: '#2b3f86', transparent: true, opacity: 0.2, depthWrite: false }));
    under.rotation.x = -Math.PI / 2; under.position.y = 0.01; under.scale.setScalar(1.42); under.renderOrder = 1; under.name = 'under';
    cloud.add(under);
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4, y = 0.13 + (i % 3) * 0.12, r = 0.36 - (i % 3) * 0.03, c4 = mesh(G.cone, SPIKE, [0.055, 0.26, 0.055], [Math.sin(a) * r, y, Math.cos(a) * r]);
      c4.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.sin(a), 0.15, Math.cos(a)).normalize()); bound.add(c4);
    }
    this.body.add(parasol, sumo, igloo, armor, mirror, frost, bound);
    this.root.add(this.puddle, this.body, cloud);
  }
  wear(m: Man) {
    const f = m.fused as string[], g = m.got as string[];
    this.gear.hat.visible = m.hat;
    this.gear.parasol.visible = g.includes('parasol') && !f.includes('igloo');
    this.gear.sumo.visible = g.includes('sumo');
    this.gear.igloo.visible = f.includes('igloo');
    this.gear.armor.visible = g.includes('armor');
    this.gear.mirror.visible = m.mirror > 0;
    this.gear.phoenix.visible = m.phoenix > 0;
    this.gear.frost.visible = m.frost;
    this.gear.cloud.visible = m.cloud > 0;
    this.gear.bound.visible = g.includes('bound');
    this.flat = false;
    this.root.visible = m.size > 0;
    this.rest();
  }
  mood(m: Mood) {
    const e = m === 'panic' ? [1.7, 1.75] : m === 'calm' ? [1.35, 0.22] : m === 'dizzy' ? [1.25, 0.5] : [1, 1];
    this.eyes.forEach((o, i) => { o.scale.set(0.027 * e[0], 0.032 * e[1], 0.02); o.rotation.z = m === 'dizzy' ? (i ? -0.7 : 0.7) : 0; });
    this.mouth.scale.set(m === 'panic' ? 0.036 : m === 'calm' ? 0.06 : 0.05, m === 'panic' ? 0.05 : 0.012, 0.016);
  }
  /** 全部の部品を元の場所に戻す（演出のたびに少しずつずれていかないように） */
  rest() {
    this.body.position.set(0, 0, 0); this.body.rotation.set(0, 0, 0); this.body.scale.setScalar(this.k); this.body.visible = true;
    this.low.position.set(0, 0.265, 0);
    this.low.rotation.set(0, 0, 0);
    this.low.scale.set(0.31, 0.29, 0.31);
    this.low.visible = true;
    this.ball.scale.set(0.215, 0.205, 0.215);
    this.buttons.position.set(0, 0, 0);
    this.buttons.visible = true;
    this.head.position.set(0, 0.69, 0); this.head.rotation.set(0, 0, 0); this.head.scale.setScalar(1); this.head.visible = true;
    this.hat.position.set(0, 0.175, 0); this.hat.rotation.set(0, 0, this.hatTilt); this.hat.scale.setScalar(1);
    this.scarf.position.set(0, 0, 0);
    this.scarf.scale.setScalar(1);
    this.scarf.visible = true;
    this.arms.forEach(a => { a.position.y = 0.42; a.rotation.set(0, 0, 0); a.visible = true; });
    this.ball.visible = true;
    this.puddle.scale.setScalar(0.001);
    const h = this.gear.hat;
    h.position.set(0, 0.47, 0);
    h.rotation.set(0, 0, 0.14);
    h.scale.setScalar(1);
    for (const g of Object.values(this.gear)) if (g !== h) g.scale.setScalar(this.flat ? 0.001 : 1);
    if (this.flat) {
      this.low.visible = this.ball.visible = this.buttons.visible = this.scarf.visible = false;
      this.arms.forEach(a => { a.visible = false; });
      this.head.position.y = 0.05;
      this.hat.position.y = 0.1;
      h.position.y = 0.4;
      this.puddle.scale.setScalar(0.36);
    }
  }
  /** 何もしていないときの、小さな息づかい */
  idle(t: number) {
    const b = Math.sin(t * 0.0026 + this.seed);
    this.body.scale.set(this.k * (1 - b * 0.012), this.k * (1 + b * 0.018), this.k * (1 - b * 0.012));
    this.head.rotation.z = Math.sin(t * 0.0013 + this.seed * 2) * 0.05;
    this.gear.cloud.position.y = Math.sin(t * 0.002 + this.seed) * 0.03; this.gear.cloud.getObjectByName('under')!.position.y = 0.01 - this.gear.cloud.position.y;
    this.arms.forEach((a, i) => { a.rotation.z = Math.sin(t * 0.0031 + this.seed + i) * 0.12; });
  }
  at(v = new THREE.Vector3(0, 0.5, 0)) { return this.body.localToWorld(v.clone()); }

  async hop(to: THREE.Vector3, high = 0.9, ms = 460, spin = 0) {
    const from = this.root.position.clone(), r0 = this.root.rotation.y; this.rest();
    await this.clock.tween(90, v => { this.body.scale.set(this.k * (1 + 0.16 * v), this.k * (1 - 0.24 * v), this.k * (1 + 0.16 * v)); }, outCubic);
    sfx.hop();
    await this.clock.tween(
      ms,
      v => {
        this.root.position.lerpVectors(from, to, v);
        this.root.position.y = to.y + Math.sin(v * Math.PI) * high;
        this.root.rotation.y = r0 + spin * v;
        const s = Math.sin(v * Math.PI);
        this.body.scale.set(this.k * (1 - 0.1 * s), this.k * (1 + 0.16 * s), this.k * (1 - 0.1 * s));
      }
    );
    this.root.position.copy(to); this.root.rotation.y = r0; if (this.flat) sfx.drip(); sfx.land(); this.fx.burst(to, 7, 1.1, 0.045);
    await this.clock.tween(
      260, v => { this.body.scale.set(this.k * (1.26 - 0.26 * v), this.k * (0.68 + 0.32 * v), this.k * (1.26 - 0.26 * v)); }, outBack
    );
    this.rest();
  }
  /** 氷の上を、つーっとすべる */
  async glide(to: THREE.Vector3, ms = 620) {
    const from = this.root.position.clone(), d = to.clone().sub(from), r0 = this.root.rotation.y;
    sfx.slip();
    this.mood('panic');
    await this.clock.tween(
      ms,
      v => {
        this.root.position.lerpVectors(from, to, v);
        this.root.rotation.y = r0 + v * TAU;
        this.body.rotation.z = Math.sin(v * Math.PI) * 0.28;
        this.arms.forEach((a, i) => { a.rotation.z = (i ? 1 : -1) * (0.9 + Math.sin(v * 40) * 0.5); });
        if (Math.random() < 0.5) this.fx.burst(this.root.position, 1, 0.9, 0.035);
      },
      outCubic
    );
    this.root.position.copy(to);
    this.root.rotation.y = r0;
    if (d.length() > 1.6) sfx.thud();
    this.mood('normal');
    this.rest();
  }
  /** 体当たり（押し出す側） */
  async shove(toward: THREE.Vector3) {
    const p = this.root.position.clone(), d = toward.clone().sub(p).setY(0).normalize().multiplyScalar(0.34);
    await this.clock.tween(
      150,
      v => {
        this.root.position.copy(p).addScaledVector(d, v);
        this.body.scale.set(this.k * (1 + 0.15 * v), this.k * (1 - 0.12 * v), this.k * (1 + 0.15 * v));
      },
      inCubic
    );
    sfx.thud();
    this.clock.hitStop(50);
    void this.clock.tween(
      220, v => { this.root.position.copy(p).addScaledVector(d, 1 - v); }, outCubic
    ).then(() => { this.root.position.copy(p); this.rest(); });
  }
  /** ライフが増えた：ぷくっと大きくなる */
  async grow(next: number) {
    const a = this.k;
    sfx.up();
    this.mood('calm');
    this.fx.burst(this.root.position, 14, 2.4, 0.05);
    await this.clock.tween(
      520,
      v => {
        const s = a + (next - a) * v, b = Math.sin(v * Math.PI * 2) * 0.1 * (1 - v);
        this.body.scale.set(s * (1 - b), s * (1 + b), s * (1 - b));
        this.body.position.y = Math.max(0, Math.sin(v * Math.PI)) * 0.25;
      },
      outBack
    );
    this.k = next;
    this.rest();
    this.mood('normal');
  }
  /** 水たまりから、凍り直す */
  async refreeze(next: number) {
    sfx.freeze();
    await this.clock.tween(420, v => { this.head.position.y = 0.05 + Math.sin(v * 30) * 0.02; this.puddle.scale.setScalar(0.36 * (1 - 0.5 * v)); });
    this.fx.burst(this.root.position, 20, 2.6, 0.05);
    this.flat = false;
    this.k = next;
    this.rest();
    sfx.born();
    await this.clock.tween(480, v => { this.body.scale.set(next * v, next * v * (1.7 - 0.7 * Math.min(1, v)), next * v); }, outBack);
    this.rest();
    this.mood('normal');
  }
  /** びくともしない（押されたのに動かない・凍っていて溶けない） */
  async firm() {
    sfx.freeze();
    this.mood('calm');
    this.fx.burst(this.root.position, 12, 1.8, 0.045);
    await this.clock.tween(460, v => { this.body.rotation.z = Math.sin(v * 26) * 0.09 * (1 - v); });
    this.mood('normal');
    this.rest();
  }
  /** デコイハットが、代わりに燃える */
  async hatSave(ember: Particles) {
    const h = this.gear.hat;
    sfx.sizzle();
    this.mood('panic');
    await this.clock.tween(
      900,
      v => {
        h.position.y = 0.47 + Math.sin(v * Math.PI * 0.62) * 1.5;
        h.rotation.set(v * 5, v * 9, 0.14);
        h.scale.setScalar(Math.max(0.001, 1 - v * v));
        if (Math.random() < 0.6) ember.burst(h.getWorldPosition(new THREE.Vector3()), 2, 1.2, 0.04);
      }
    );
    h.visible = false;
    this.mood('calm');
    this.rest();
  }
  /** 助かった：目を閉じて、ふぅ */
  async phew() {
    this.mood('calm');
    sfx.phew();
    await this.clock.tween(
      620,
      v => {
        const b = Math.sin(v * Math.PI);
        this.body.scale.set(this.k * (1 + 0.1 * b), this.k * (1 - 0.13 * b), this.k * (1 + 0.1 * b));
        this.head.rotation.x = 0.28 * b;
      }
    );
    this.rest();
  }
  /** 日なたにいる！：ふるえて汗をかく */
  async sweat(ms = 520) {
    this.mood('panic');
    await this.clock.tween(
      ms,
      v => {
        this.body.position.x = Math.sin(v * 60) * 0.025;
        this.head.rotation.y = Math.sin(v * 26) * 0.35;
        this.arms.forEach((a, i) => { a.rotation.z = (i ? 1 : -1) * (0.7 + Math.sin(v * 40) * 0.4); });
      }
    );
    this.body.position.x = 0;
  }

  /** 崩れて、1段小さく生まれ変わる。最後は必ず、k = next の普通の姿に戻る */
  async collapse(fall: Fall, next: number, flat = false) {
    this.rest(); this.mood('panic'); const c = this.clock, K = this.k, P = this.root.position;
    switch (fall) {
      case 'melt': // とろける：ソフトクリームのように広がって、帽子だけ乗る
        // 体と頭の玉だけをつぶす（帽子や鼻は、形を保ったまま沈む）
        sfx.drip();
        await c.tween(
          1150,
          v => {
            this.low.scale.set(0.31 * (1 + 0.85 * v), 0.29 * (1 - 0.8 * v), 0.31 * (1 + 0.85 * v));
            this.low.position.y = 0.265 * (1 - 0.8 * v);
            this.ball.scale.set(0.215 * (1 + 0.5 * v), 0.205 * (1 - 0.5 * v), 0.215 * (1 + 0.5 * v));
            this.head.position.y = 0.69 - 0.55 * v;
            this.head.rotation.x = -0.3 * v;
            this.head.rotation.z = Math.sin(v * 8) * 0.12 * (1 - v);
            this.hat.position.y = 0.175 - 0.075 * v;
            this.hat.rotation.z = this.hatTilt + 0.45 * v;
            this.scarf.position.y = -0.41 * v;
            this.scarf.scale.set(1 + 0.6 * v, 1, 1 + 0.6 * v);
            this.buttons.position.set(0, -0.2 * v, 0.2 * v);
            this.arms.forEach((a, k) => { a.position.y = 0.42 - 0.34 * v; a.rotation.z = (k ? -1 : 1) * 0.75 * v; });
            this.puddle.scale.setScalar(0.001 + 0.7 * K * v);
          },
          inOut
        );
        await c.wait(380);
        break;
      case 'headroll': { // 頭ぽろり：頭が落ちて、体のまわりを1周転がる
        sfx.uhoh(); await c.tween(260, v => { this.head.position.x = 0.2 * v; this.head.rotation.z = -0.5 * v; }, inCubic);
        await c.tween(330, v => { this.head.position.set(0.2 + 0.32 * v, 0.69 - 0.49 * v * v, 0); this.head.rotation.z = -0.5 - 1.5 * v; });
        sfx.thud();
        this.fx.burst(this.at(new THREE.Vector3(0.52, 0.1, 0)), 8, 1.2, 0.05);
        this.mood('dizzy');
        sfx.roll();
        await c.tween(
          1050,
          v => {
            const a = -v * TAU;
            this.head.position.set(Math.cos(a) * 0.52, 0.2 + Math.abs(Math.sin(v * 12)) * 0.05 * (1 - v), Math.sin(a) * 0.52);
            this.head.rotation.set(0, -a, -2 - v * 11);
            this.arms.forEach((o, i) => { o.rotation.z = (i ? 1 : -1) * (0.9 + Math.sin(v * 45) * 0.5); });
          },
          inOut
        );
        await c.wait(140);
        break;
      }
      case 'plank': { // ばたん：ふらふらして、棒のように倒れる
        await c.tween(560, v => { this.body.rotation.x = Math.sin(v * Math.PI * 2.5) * 0.24 * v; }); sfx.uhoh(); const r = this.body.rotation.x;
        await c.tween(330, v => { this.body.rotation.x = r + (-Math.PI / 2 - r) * v; }, inCubic);
        sfx.thud();
        c.hitStop(70);
        this.fx.burst(P, 26, 2.2, 0.06);
        await c.tween(330, v => { this.body.position.y = 0.2 * K + Math.sin(v * Math.PI) * 0.09; }, outCubic);
        this.mood('dizzy');
        await c.wait(300);
        await c.tween(300, v => { this.body.position.y = 0.2 * K - 0.55 * K * v; }, inCubic);
        break;
      }
      case 'burst': // 破裂：ぶるぶる膨らんで、パンッ
        await c.tween(
          900,
          v => {
            const j = v * 0.045;
            this.body.position.set(Math.sin(v * 90) * j, 0, Math.cos(v * 77) * j);
            const s = K * (1 + 0.42 * v * v);
            this.body.scale.set(s, s * (1 + 0.03 * Math.sin(v * 70)), s);
          }
        );
        sfx.pop();
        c.hitStop(60);
        this.fx.burst(this.at(), 54, 4.2, 0.085);
        this.low.visible = this.scarf.visible = this.buttons.visible = false;
        this.arms.forEach(a => { a.visible = false; });
        this.body.scale.setScalar(K);
        this.head.scale.setScalar(0.001);
        this.hat.scale.setScalar(1000);
        await c.tween(
          980,
          v => {
            this.hat.position.y = (0.2 + Math.sin(Math.min(1, v * 1.02) * Math.PI) * 2.1) * 1000 - 600 * v;
            this.hat.rotation.z = this.hatTilt + v * TAU * 3;
          }
        );
        break;
      case 'balloon': { // 風船：空気が抜けたように、ぶーんと飛び回る
        sfx.deflate();
        const a0 = Math.random() * TAU;
        await c.tween(
          1650,
          v => {
            const r = 1.15 * Math.sin(v * Math.PI), a = a0 + v * TAU * 2.4;
            this.body.position.set(Math.cos(a) * r, 0.25 + Math.sin(v * Math.PI) * 1.5 + Math.sin(v * 40) * 0.09, Math.sin(a) * r);
            this.body.rotation.set(Math.sin(v * 31) * 1.1, a * 2, Math.cos(v * 27) * 1.1);
            this.body.scale.setScalar(K + (next * 0.8 - K) * v);
            if (Math.random() < 0.35) this.fx.burst(this.at(), 1, 0.5, 0.04);
          }
        );
        sfx.thud();
        this.fx.burst(P, 10, 1.4, 0.05);
        break;
      }
      case 'slide': // ずるっ：上半分が斜めにずり落ちて、横に着地
        sfx.uhoh();
        await c.tween(
          420, v => { this.head.position.set(0.1 * v, 0.69 - 0.02 * v, 0); this.head.rotation.z = -0.22 * v; this.scarf.position.x = 0.05 * v; },
          inOut
        );
        await c.wait(170);
        await c.tween(
          460,
          v => {
            this.head.position.set(0.1 + 0.44 * v, 0.67 - 0.46 * v, 0.06 * v);
            this.scarf.position.set(0.05 + 0.4 * v, -0.36 * v, 0);
            this.head.rotation.z = -0.22 + 0.22 * v;
          },
          inCubic
        );
        sfx.thud();
        this.fx.burst(this.at(new THREE.Vector3(0.5, 0.05, 0)), 12, 1.4, 0.05);
        await c.tween(
          620,
          v => {
            this.head.rotation.y = -1.35 * Math.min(1, v * 2.4);
            this.head.rotation.x = 0.1 * Math.sin(v * 18);
            this.low.scale.y = 0.29 * (1 - 0.18 * v);
          }
        );
        await c.wait(120);
        break;
      case 'hatonly': { // 帽子だけ：すとんと沈んで、帽子が左右を見る
        sfx.drip();
        await c.tween(
          700,
          v => {
            this.low.scale.set(0.31 * (1 + 0.35 * v), 0.29 * (1 - 0.95 * v), 0.31 * (1 + 0.35 * v));
            this.low.position.y = 0.265 * (1 - 0.95 * v);
            this.head.position.y = 0.69 - 0.9 * v;
            this.scarf.position.y = -0.62 * v;
            this.buttons.position.y = -0.5 * v;
            this.arms.forEach(a => { a.rotation.z = 0; a.visible = v < 0.6; });
            this.puddle.scale.setScalar(0.001 + 0.36 * K * v);
            this.hat.position.y = 0.175 + (v > 0.7 ? (v - 0.7) * 0.2 : 0);
          },
          inCubic
        );
        await c.wait(330);
        await c.tween(
          900,
          v => { this.hat.rotation.y = Math.sin(v * Math.PI * 2) * 0.9; this.hat.position.y = 0.235 + Math.abs(Math.sin(v * Math.PI * 2)) * 0.05; }
        );
        break;
      }
      case 'spin': // くるくる：スケート選手のように回って、雪を飛ばしながら細くなる
        sfx.whirl();
        await c.tween(
          1250,
          v => {
            this.body.rotation.y = v * v * TAU * 7;
            const s = 1 - 0.48 * v;
            this.body.scale.set(K * s, K * (1 + 0.24 * v), K * s);
            this.arms.forEach((a, i) => { a.rotation.z = (i ? 1 : -1) * 1.1 * v; });
            if (v > 0.25 && Math.random() < 0.6) this.fx.burst(this.at(), 2, 2.6, 0.045);
          }
        );
        this.mood('dizzy');
        await c.tween(420, v => { this.body.rotation.z = Math.sin(v * 9) * 0.22; this.body.scale.y = K * (1.24 - 0.5 * v); }, outCubic);
        break;
    }
    await this.reborn(next, fall, flat);
  }
  private async reborn(next: number, fall: Fall, flat: boolean) {
    if (flat) {
      this.k = next;
      this.flat = true;
      this.rest();
      this.mood('dizzy');
      sfx.drip();
      await this.clock.tween(420, v => { this.puddle.scale.setScalar(0.36 * v); this.head.position.y = 0.05 + 0.3 * (1 - v); }, outBounce);
      this.rest();
      return;
    }
    const c = this.clock;
    this.fx.burst(this.root.position, 9, 1.3, 0.05);
    this.k = next;
    this.rest();
    this.mood(fall === 'headroll' || fall === 'spin' || fall === 'balloon' ? 'dizzy' : 'normal');
    sfx.born();
    const pud = this.puddle.scale.x;
    await c.tween(
      430,
      v => {
        const s = Math.max(0.001, v);
        this.body.scale.set(next * s, next * s * (2 - Math.min(1, v)), next * s);
        this.puddle.scale.setScalar(Math.max(0.001, pud * (1 - Math.min(1, v))));
      },
      outBack
    );
    await c.tween(200, v => { this.body.position.y = Math.sin(v * Math.PI) * 0.08; }, outBounce); this.puddle.scale.setScalar(0.001); this.rest();
  }
}

/** 飛び散る雪。まとめて1回で描く */
export class Particles {
  mesh: THREE.InstancedMesh;
  private p: { x: number; y: number; z: number; vx: number; vy: number; vz: number; s: number; life: number }[] = [];
  private next = 0;
  private m = new THREE.Matrix4();
  constructor(readonly max = 260, mat: THREE.Material = SNOW, private gravity = 9.5) {
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), mat, max);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = mat === SNOW;
    for (let i = 0; i < max; i++) {
      this.p.push({ x: 0, y: -9, z: 0, vx: 0, vy: 0, vz: 0, s: 0, life: 0 }); this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
    }
  }
  get alive() { return this.p.some(q => q.life > 0); }
  burst(at: THREE.Vector3, n: number, power: number, size: number) {
    for (let i = 0; i < n; i++) {
      const q = this.p[this.next = (this.next + 1) % this.max], a = Math.random() * TAU, u = 0.35 + Math.random() * 0.65;
      q.x = at.x + Math.cos(a) * 0.1;
      q.y = at.y + 0.08;
      q.z = at.z + Math.sin(a) * 0.1;
      q.vx = Math.cos(a) * power * u * 0.62;
      q.vz = Math.sin(a) * power * u * 0.62;
      q.vy = power * (0.45 + Math.random() * 0.55);
      q.s = size * (0.5 + Math.random() * 0.8);
      q.life = 1;
    }
  }
  step(dt: number) {
    let any = false;
    this.p.forEach((q, i) => { if (q.life <= 0) return; any = true; q.vy -= this.gravity * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.y < 0.05 && q.vy < 0) { q.y = 0.05; q.vy *= -0.25; q.vx *= 0.5; q.vz *= 0.5; q.life -= 0.18; } q.life -= dt * 0.62; const s = q.life <= 0 ? 0 : q.s * Math.min(1, q.life * 2.5); this.mesh.setMatrixAt(i, this.m.makeScale(s, s, s).setPosition(q.x, q.y, q.z)); });
    this.mesh.visible = any;
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
