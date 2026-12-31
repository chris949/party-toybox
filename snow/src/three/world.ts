// 広場・動く町・太陽・カメラ。建物の形と空の光は Blender で作ったもの（public/）。太陽の光と影、建物の動きはブラウザで付ける
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Clock, inCubic, inOut, outBack, outCubic } from '../clock';
import { DIRS, type Block, type Shade } from '../../../src/modes/snow/engine';
import { sfx } from '../sfx';
import { TUNE } from '../../../src/modes/snow/tune';
import { COLORS, EMBER, Particles, SMOKE, toyMat } from './snowman';
import { Sun } from './sun';

const TAU = Math.PI * 2, RING = 5.3;
/** 盤面の座標（Blender と同じ向き）を、three.js の座標に直す */
export const toWorld = ([x, y]: number[], h = 0.037) => new THREE.Vector3(x, h, -y);
const canvasTex = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

// リベンジサンの光は、まん中を通る帯だけに当てる。平行な光はふつう全体を照らすので、光の計算に「帯の外は消す」を足す
// （three.js の部品を1か所書き換える。帯の光かどうかは、影の地図の幅が600より小さいことで見分ける）
{
  const at = 'directionalLightShadow = directionalLightShadows[ i ];', chunk = THREE.ShaderChunk.lights_fragment_begin;
  if (!chunk.includes(at)) throw new Error('three.js の光の計算が変わった：world.ts の「帯の光」を直すこと');
  THREE.ShaderChunk.lights_fragment_begin = chunk.replace(at, at + `
		if ( directionalLightShadow.shadowMapSize.x < 600.0 ) { vec3 beamSide = normalize( cross( directLight.direction, ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ) ); vec3 beamAt = geometryPosition - ( viewMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz; float beamOff = abs( dot( beamAt, beamSide ) ), beamBack = dot( beamAt, cross( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz, beamSide ) ); directLight.color *= 1.0 - smoothstep( ${(TUNE.ghostWide - 0.04).toFixed(3)}, ${(TUNE.ghostWide + 0.04).toFixed(3)}, beamOff ); directLight.color *= 1.0 - smoothstep( ${(RING - 0.1).toFixed(2)}, ${(RING + 0.25).toFixed(2)}, beamBack ); if ( directLight.color.r + directLight.color.g < 0.001 ) directLight.visible = false; /* 帯の外は、影を調べるまでもない */ }`);
}

export class World {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(30, 1, 0.5, 60);
  renderer: THREE.WebGLRenderer;
  clock = new Clock();
  fx = new Particles();
  ember = new Particles(160, EMBER, -1.5);
  smoke = new Particles(90, SMOKE, -0.7);
  dir = 0;                              // 太陽の向き（小数でよい。1 = 1時間 = 15度）
  yaw = 0; yawTo = 0; zoom = 1; zoomTo = 1; look = new THREE.Vector3(0, 0.55, 0); lookTo = new THREE.Vector3(0, 0.55, 0);
  /** 太陽（長男・次男・末っ子）。bros は、弟たちの向き。broGain は弟の光の強さ（どこへ動くか分からない間は弱める） */
  suns: Sun[] = [];
  bros: number[] = [];
  broGain = 1;
  private flag = new THREE.Group();
  private hands: { of: THREE.Group; h: THREE.Object3D; m: THREE.Object3D }[] = [];
  private blocks = new Map<number, THREE.Group>();
  private parts = new Map<string, THREE.Object3D[]>();
  private uHeat = { value: 0 };
  private uIce = { value: 0 };
  private stageMat!: (burn?: { value: number }) => THREE.Material;
  private target: THREE.Mesh;
  /** 熱さ（0〜1）。日なたの色と、画面のふちの赤みに効く */
  heatTo = 0; iceTo = 0; private heat = 0;
  private arc: THREE.Mesh;
  private rings: THREE.InstancedMesh;
  private snow: THREE.Points;
  private dist = 20;
  private dirty = true;
  private pad = 0;
  private px = 0;
  private slow = 0;
  private q = 1;
  private avg = 16;
  private trial: { q: number; avg: number; left: number } | null = null;
  private stop = false;
  /** カメラの見下ろす角度（表彰式では、正面に近づける） */
  tilt = 0.84; tiltTo = 0.84;
  /** 名札を、ふだんより上げる高さ（王冠をかぶった人） */
  tall = new Map<number, number>();
  /** 下のパネルが隠す高さ（画素）。その分だけ、広場を上にずらす */
  padTo = 0;
  /** 左の一覧・上の一覧が隠す幅と高さ（画素） */
  left = 0; top = 0; private pl = 0; private pt = 0;
  trauma = 0; shakeScale = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1;

  /** リベンジサン（人ごとに1つ）。ふだんは隠れている */
  ghosts: Sun[] = [];
  constructor(private canvas: HTMLCanvasElement, readonly shade: Shade) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1.04;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    const phone = Math.min(innerWidth, innerHeight) < 600;
    for (let i = 0; i < 3; i++) {
      const q = new Sun(i, i ? 1024 : phone ? 1536 : 2048); this.suns.push(q); this.scene.add(q.light, q.light.target, q.root);
    }
    this.suns[0].show = 1;
    this.suns[0].light.visible = true;
    // 台を置いた机：広場の外にも、町の長い影が落ちる
    const tex = canvasTex(
      512, 512,
      g => {
        const q = g.createRadialGradient(256, 256, 60, 256, 256, 256);
        q.addColorStop(0, '#8d9ccb');
        q.addColorStop(0.45, '#7f8fc4');
        q.addColorStop(1, '#5a689f');
        g.fillStyle = q;
        g.fillRect(0, 0, 512, 512);
      }
    );
    const table = new THREE.Mesh(
      new THREE.CircleGeometry(26, 64), new THREE.MeshLambertMaterial({ map: tex, emissive: '#6272ad', emissiveIntensity: 0.55 })
    );
    table.rotation.x = -Math.PI / 2;
    table.position.y = -0.87;
    table.receiveShadow = true;
    this.scene.add(table);
    this.scene.background = new THREE.Color('#5a689f');
    this.scene.fog = new THREE.Fog('#5a689f', 26, 44);
    // 台の下の、柔らかい影
    const blob = canvasTex(
      256, 256,
      g => {
        const q = g.createRadialGradient(128, 128, 70, 128, 128, 128);
        q.addColorStop(0, 'rgba(20,24,60,.62)');
        q.addColorStop(0.35, 'rgba(20,24,60,.34)');
        q.addColorStop(1, 'rgba(20,24,60,0)');
        g.fillStyle = q;
        g.fillRect(0, 0, 256, 256);
      }
    );
    const bm = new THREE.Mesh(new THREE.PlaneGeometry(13.6, 13.6), new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false }));
    bm.rotation.x = -Math.PI / 2;
    bm.position.y = -0.86;
    this.scene.add(bm);
    // 「このあたりまで進みそう」を示す弧
    this.arc = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })
    );
    this.arc.position.y = -0.1;
    this.scene.add(this.arc);
    {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.03, 1.25, 8), new THREE.MeshBasicMaterial({ color: '#fff4e4', toneMapped: false })
      );
      pole.position.y = 0.62;
      const cloth = new THREE.Shape();
      cloth.moveTo(0, 0);
      cloth.lineTo(0.62, -0.2);
      cloth.lineTo(0, -0.42);
      const f = new THREE.Mesh(
        new THREE.ShapeGeometry(cloth), new THREE.MeshBasicMaterial({ color: '#ff3a14', side: THREE.DoubleSide, toneMapped: false })
      );
      f.position.y = 1.24;
      this.flag.add(pole, f);
      this.flag.visible = false;
      this.scene.add(this.flag);
    }
    // マスの印（影に入れる所・選んだ所）
    const rg = new THREE.RingGeometry(0.43, 0.5, 4, 1); rg.rotateZ(Math.PI / 4); rg.scale(0.93, 0.93, 1); rg.rotateX(-Math.PI / 2);
    this.rings = new THREE.InstancedMesh(
      rg, new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, opacity: 0.95, depthWrite: false }), shade.cells.length
    );
    this.rings.renderOrder = 2;
    this.rings.frustumCulled = false;
    this.scene.add(this.rings, this.fx.mesh, this.ember.mesh, this.smoke.mesh);
    // 太陽ににらまれている人の、照準
    const aim = canvasTex(
      256, 256,
      g => {
        g.strokeStyle = '#ff2a12';
        g.lineWidth = 16;
        g.beginPath();
        g.arc(128, 128, 84, 0, TAU);
        g.stroke();
        g.lineWidth = 14;
        for (let i = 0; i < 4; i++) {
          const a = i * TAU / 4;
          g.beginPath();
          g.moveTo(128 + Math.cos(a) * 58, 128 + Math.sin(a) * 58);
          g.lineTo(128 + Math.cos(a) * 118, 128 + Math.sin(a) * 118);
          g.stroke();
        }
      }
    );
    this.target = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: aim, transparent: true, depthWrite: false, toneMapped: false })
    );
    this.target.rotation.x = -Math.PI / 2;
    this.target.renderOrder = 2;
    this.target.visible = false;
    this.scene.add(this.target);
    this.marks(null);
    const pts = new Float32Array(150 * 3);
    for (let i = 0; i < 150; i++) {
      const a = Math.random() * TAU, q = Math.sqrt(Math.random()) * 5.4; pts.set([Math.cos(a) * q, Math.random() * 6, Math.sin(a) * q], i * 3);
    }
    this.snow = new THREE.Points(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pts, 3)),
      new THREE.PointsMaterial({ color: '#ffffff', size: 0.045, transparent: true, opacity: 0.8, depthWrite: false })
    );
    this.scene.add(this.snow);
    new ResizeObserver(() => this.resize()).observe(canvas); this.resize();
  }

  async load() {
    const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
    const [gltf, light] = await Promise.all([loader.loadAsync('./stage.glb'), new THREE.TextureLoader().loadAsync('./light.jpg')]);
    performance.mark('files');
    light.flipY = false;
    light.colorSpace = THREE.SRGBColorSpace;
    light.channel = 0;
    light.generateMipmaps = false;
    light.minFilter = THREE.LinearFilter;
    const uHeat = this.uHeat, uIce = this.uIce;
    // 雪の粒のきらめき：白い所に太陽が当たっているときだけ
    this.stageMat = (burn = { value: 0 }) => {
      const m = new THREE.MeshLambertMaterial({ vertexColors: true, lightMap: light, lightMapIntensity: Math.PI * 0.8 });
      m.customProgramCacheKey = () => 'stage';
      m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uHeat, uIce, uBurn: burn });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace(
        '#include <project_vertex>', '#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;'
      );
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform float uHeat, uIce, uBurn;\nfloat h31(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }').replace('#include <map_fragment>', `#include <map_fragment>
        // 焼けた建物：上から順に崩れて消え、残った所は黒く焦げる
        float ash = 0.0; if (uBurn > 0.0) { ash = h31(floor(vWP * 15.0)); if (ash * 0.3 + 0.7 * (1.0 - clamp(vWP.y / 4.2, 0.0, 1.0)) < uBurn * 1.06 - 0.06) discard; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.035, 0.04), smoothstep(0.0, 0.25, uBurn) * 0.9); }
        // アイスリンク：床のマスを、青く光る氷にする
        float ice = uIce * (1.0 - smoothstep(0.05, 0.09, vWP.y)) * step(0.0, vWP.y); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.86, 1.0), ice * 0.62);`).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float white = smoothstep(0.72, 0.9, min(diffuseColor.r, diffuseColor.g)); if (white > 0.0) { vec3 cell = floor(vWP * 34.0); float h = h31(cell), tw = pow(max(0.0, sin(h * 600.0 + dot(normalize(cameraPosition - vWP), vec3(9.0, 14.0, 11.0)) * 5.0)), 24.0);
        reflectedLight.directDiffuse += reflectedLight.directDiffuse * white * step(0.955, h) * tw * 2.6; }
        reflectedLight.indirectDiffuse = max(reflectedLight.indirectDiffuse, diffuseColor.rgb * vec3(0.17, 0.21, 0.34)); // 焼き込みの細い黒線が出ないよう、暗さに下限を付ける
        reflectedLight.directDiffuse *= mix(vec3(1.0), vec3(1.34, 0.86, 0.5), uHeat); reflectedLight.indirectDiffuse += vec3(1.6, 0.42, 0.06) * smoothstep(0.0, 0.18, uBurn) * smoothstep(0.35, 0.95, ash);
        if (ice > 0.01) { float streak = smoothstep(0.93, 1.0, sin((vWP.x - vWP.z) * 2.3 + dot(normalize(cameraPosition - vWP), vec3(4.0, 0.0, -4.0)) * 3.0)); reflectedLight.indirectDiffuse += vec3(0.5, 0.72, 0.9) * streak * ice * 0.55; }`);
    }; return m; }; const m = this.stageMat();
    // 部品を名前ごとに分けておき、町を並べるときに複製して使う
    gltf.scene.updateMatrixWorld(true);
    const all: THREE.Mesh[] = [];
    gltf.scene.traverse(o => { if ((o as THREE.Mesh).isMesh) all.push(o as THREE.Mesh); });
    for (const q of all) {
      const name = (q.name || q.parent!.name).replace(/_\d+$/, ''), lamp = name.startsWith('lamp_'), key = name.replace('lamp_', '');
      const c = new THREE.Mesh(q.geometry, lamp ? new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }) : m);
      c.name = lamp ? 'lamp' : 'body';
      q.matrixWorld.decompose(c.position, c.quaternion, c.scale);
      c.castShadow = c.receiveShadow = !lamp;
      this.parts.set(key, [...(this.parts.get(key) ?? []), c]);
    }
    for (const c of this.parts.get('base')!) this.scene.add(c);
    this.setDir(this.dir); await this.renderer.compileAsync(this.scene, this.camera);
  }
  /** 太陽が2つ・3つのときの描き方を、先に用意しておく（出てきた瞬間に固まらないように） */
  async warm() {
    const all = [...this.suns, ...this.ghosts].map(s => s.light);
    for (const n of [2, 3, 4, 5]) {
      const was = all.map(l => l.visible);
      all.forEach((l, i) => { l.visible = i < n; });
      const p = this.renderer.compileAsync(this.scene, this.camera);
      all.forEach((l, i) => { l.visible = was[i]; });
      await p;
    }
  }

  // ───────────── 町 ─────────────
  private dress(g: THREE.Group, type: string, owner?: number) {
    g.clear(); for (const p of this.parts.get(type) ?? []) g.add(p.clone()); g.userData.type = type; g.userData.owner = owner;
    if (type === 'tower') {
      const ink = new THREE.MeshBasicMaterial({ color: '#3a2630' });
      this.hands = this.hands.filter(q => q.of !== g);
      for (let k = 0; k < 4; k++) {
        const f = new THREE.Group();
        f.position.set(0, 3.42, 0);
        f.rotation.y = k * Math.PI / 2;
        const make = (w: number, l: number, z: number) => {
          const h = new THREE.Group(), b = new THREE.Mesh(new THREE.BoxGeometry(w, l, 0.012), ink);
          b.position.y = l * 0.42;
          h.add(b);
          h.position.z = z;
          f.add(h);
          return h;
        };
        this.hands.push({ of: g, h: make(0.032, 0.12, 0.435), m: make(0.02, 0.175, 0.445) });
        g.add(f);
      }
    }
    // ビルドアップの塔には、建てた人の色の帯（屋根の上だと、画面の外に切れる）
    if (owner != null) for (const y of [0.98, 2.02]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.2, 0.8), toyMat(COLORS[owner])); band.position.y = y; band.receiveShadow = true; g.add(band);
    }
  }
  /** 町を、ルールの状態どおりに置き直す（演出なし） */
  town(list: readonly Block[]) {
    // 前の試合で建った塔が、次の試合に残らないように
    for (const [id, g] of this.blocks) if (!list.some(b => b.id === id)) { this.scene.remove(g); this.blocks.delete(id); this.hands = this.hands.filter(q => q.of !== g); }
    for (const b of list) {
      let g = this.blocks.get(b.id);
      if (!g) { g = new THREE.Group(); this.blocks.set(b.id, g); this.scene.add(g); } if (g.userData.type !== b.type || g.userData.owner !== b.owner) this.dress(g, b.type, b.owner);
      g.position.copy(toWorld(this.shade.cells[b.cell], 0));
      g.scale.setScalar(1);
      g.rotation.set(0, 0, 0);
      g.visible = !b.down;
    }
    this.setDir(this.dir);
  }
  /** 表彰式の前に、町が雪の下へ沈む */
  async sinkTown() {
    const all = [...this.blocks.values()].filter(g => g.visible);
    await Promise.all(all.map(async (g, i) => {
      await this.clock.wait(i * 60);
      await this.clock.tween(620, v => { g.position.y = -4.4 * v; g.scale.setScalar(1 - 0.25 * v); }, inCubic);
      g.visible = false;
    }));
    this.dirty = true;
  }
  /** 太陽が、空の上へ帰る（光は残す）。表彰式で、手前の台や人に重ならないように */
  async leaveSun() {
    const s = this.suns[0].root, y = s.position.y;
    await this.clock.tween(700, v => { s.position.y = y + 9 * v; }, inCubic);
    s.visible = false;
  }
  /** 広場全体の明るさ（1 = ふだん） */
  dim(to: number) {
    const r = this.renderer, a = r.toneMappingExposure, b = 1.04 * to; return this.clock.tween(420, v => { r.toneMappingExposure = a + (b - a) * v; }, outCubic);
  }
  blockAt(id: number) { return this.blocks.get(id)!.position; }
  /** 建物が、ぴょんと跳んで引っこす */
  async hopBlock(id: number, cell: number, high = 1.5, ms = 560) {
    const g = this.blocks.get(id)!, a = g.position.clone(), b = toWorld(this.shade.cells[cell], 0), c = this.clock;
    await c.tween(170, v => { g.scale.set(1 + 0.16 * v, 1 - 0.26 * v, 1 + 0.16 * v); }, outCubic); sfx.whoosh();
    await c.tween(
      ms,
      v => {
        const s = Math.sin(v * Math.PI);
        g.position.lerpVectors(a, b, v);
        g.position.y = s * high;
        g.scale.set(1 - 0.09 * s, 1 + 0.17 * s, 1 - 0.09 * s);
        g.rotation.z = Math.sin(v * TAU) * 0.13;
        g.rotation.x = Math.sin(v * TAU) * 0.09;
      },
      v => v
    );
    g.position.copy(b); g.rotation.set(0, 0, 0); sfx.stomp(); this.trauma = Math.min(1, this.trauma + 0.4); this.fx.burst(b, 16, 2.4, 0.07);
    await c.tween(330, v => { g.scale.set(1.2 - 0.2 * v, 0.72 + 0.28 * v, 1.2 - 0.2 * v); }, outBack); g.scale.setScalar(1);
  }
  /** 木が、塔の高さまで伸びる */
  async growTree(id: number) {
    const g = this.blocks.get(id)!;
    sfx.grow();
    await this.clock.tween(260, v => { g.scale.set(1 + 0.2 * v, 1 - 0.45 * v, 1 + 0.2 * v); }, outCubic);
    this.dress(g, 'big');
    g.visible = true;
    this.fx.burst(g.position, 22, 3, 0.07);
    await this.clock.tween(760, v => { g.scale.set(0.45 + 0.55 * v, 0.3 + 0.7 * v, 0.45 + 0.55 * v); }, outBack);
    g.scale.setScalar(1);
    this.trauma = Math.min(1, this.trauma + 0.3);
  }
  /** 新しい塔が、地面からせり上がる */
  async sprout(id: number) {
    const g = this.blocks.get(id)!;
    sfx.grow(); this.fx.burst(g.position, 22, 3, 0.07);
    await this.clock.tween(820, v => { g.position.y = -4.2 * (1 - v); }, outBack);
    g.position.y = 0; sfx.stomp(); this.trauma = Math.min(1, this.trauma + 0.4); this.fx.burst(g.position, 16, 2.4, 0.07);
  }
  blockOf(id: number) { return this.blocks.get(id)!; }
  /** 焼けた建物が、建て直る */
  async rebuild(id: number) {
    const g = this.blocks.get(id)!;
    g.visible = true;
    sfx.born();
    this.fx.burst(g.position, 14, 2, 0.06);
    await this.clock.tween(460, v => { g.scale.set(Math.max(0.01, v), Math.max(0.01, v), Math.max(0.01, v)); }, outBack);
    g.scale.setScalar(1);
  }
  /** 太陽のサングラスから光線。当たった建物は、上から灰になって崩れる */
  async beam(id: number) {
    const g = this.blocks.get(id)!, sun = this.suns[0], c = this.clock, hit = g.position.clone().setY(1.0), ray = new THREE.Group(),
      mats: THREE.MeshBasicMaterial[] = [];
    for (const [w, col, o] of [[0.16, '#ff4a10', 0.55], [0.085, '#ffb03a', 0.85], [0.036, '#ffffff', 1]] as const) {
      const q = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
        k = new THREE.Mesh(new THREE.CylinderGeometry(w, w * 0.8, 1, 14, 1, true), q);
      k.geometry.translate(0, 0.5, 0);
      k.renderOrder = 6;
      mats.push(q);
      ray.add(k);
    }
    sfx.charge();
    await c.wait(520);
    const from = sun.muzzle(), d = hit.clone().sub(from), L = d.length();
    ray.position.copy(from);
    ray.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    this.scene.add(ray);
    sfx.laser();
    await c.tween(120, v => { ray.scale.set(1, L * v, 1); }); this.trauma = Math.min(1, this.trauma + 0.55); c.hitStop(60);
    const burn = { value: 0 }, body = g.children.filter(o => o.name === 'body') as THREE.Mesh[], old = body.map(o => o.material),
      hot = this.stageMat(burn);
    body.forEach(o => { o.material = hot; });
    await c.tween(
      620,
      v => {
        burn.value = 0.24 * v;
        const w = 1 + Math.sin(v * 70) * 0.25;
        ray.scale.set(w, L, w);
        g.position.x += Math.sin(v * 90) * 0.006;
        if (Math.random() < 0.6) this.ember.burst(hit, 3, 2.6, 0.045);
      }
    );
    this.scene.remove(ray);
    mats.forEach(q => { q.dispose(); });
    ray.children.forEach(o => { (o as THREE.Mesh).geometry.dispose(); });
    sfx.crumble(); g.children.forEach(o => { if (o.name !== 'body') o.visible = false; });
    await c.tween(
      900,
      v => {
        burn.value = 0.24 + 0.76 * v;
        g.scale.y = 1 - 0.35 * v;
        const y = 3.4 * (1 - v);
        if (Math.random() < 0.8) this.ember.burst(g.position.clone().setY(y * 0.7), 3, 1.8, 0.05);
        if (Math.random() < 0.45) this.smoke.burst(g.position.clone().setY(y * 0.5), 2, 1.1, 0.2);
        this.touch();
      },
      inCubic
    );
    g.visible = false;
    g.scale.setScalar(1);
    body.forEach((o, i) => { o.material = old[i]; });
    g.children.forEach(o => { o.visible = true; });
    hot.dispose();
    this.touch();
  }
  aim(at: THREE.Vector3 | null) { this.target.visible = !!at; if (at) this.target.position.set(at.x, 0.055, at.z); }

  // ───────────── 太陽 ─────────────
  mood(m: 'cool' | 'march' | 'burn') { [...this.suns, ...this.ghosts].forEach(s => { s.set(m); }); }
  /** 弟の太陽の数を変える。増えるときは、飛び込んでくる */
  async setSuns(bros: number[], quick = false) {
    const from = this.bros.length + 1, to = bros.length + 1;
    if (to >= from) this.bros = [...bros];
    if (quick) {
      this.bros = [...bros]; this.suns.forEach((s, i) => { s.show = i < to ? 1 : 0; s.light.visible = i < to; }); this.setDir(this.dir); return;
    }
    for (let i = from; i < to; i++) {
      const s = this.suns[i];
      s.light.visible = true;
      s.set('burn');
      sfx.charge();
      await this.clock.tween(620, v => { s.show = Math.max(0.001, v); this.setDir(this.dir); }, outBack);
      sfx.laser();
      this.trauma = Math.min(1, this.trauma + 0.6);
      this.ember.burst(s.root.position, 30, 4, 0.07);
      await this.clock.wait(260);
      s.set('cool');
    }
    if (to < from) {
      await this.clock.tween(420, v => { for (let i = to; i < from; i++) this.suns[i].show = 1 - v; this.setDir(this.dir); }, inOut);
      for (let i = to; i < from; i++) this.suns[i].light.visible = false;
      this.bros = [...bros];
      this.setDir(this.dir);
    }
  }

  setDir(d: number) {
    this.dir = d;
    const n = this.suns.reduce((v, s) => v + Math.min(1, s.show), 0), share = 1 / Math.sqrt(Math.max(1, 1 + (n - 1) * this.broGain)),
      high = 13 * Math.tan(this.shade.el * Math.PI / 180), all = [d, ...this.bros];
    all.forEach((q, i) => { // 重なった太陽は、肩を並べて見えるように、輪に沿って少しずらす（光の向きは変えない）
      const a = q * TAU / DIRS;
      const near = (k: number) => (k < i ? Math.max(0, 1 - Math.abs(((q - all[k]) % DIRS + DIRS * 1.5) % DIRS - DIRS / 2) / 1.6) : 0),
        side = i === 1 ? near(0) : near(1) * (1 - near(0)) - near(0), b = a + side * 0.27;
      /* 次男は右、末っ子は左（次男とだけ重なれば、その右） */
      this.suns[i].place(Math.cos(a), -Math.sin(a), high, RING, share * (i ? this.broGain : 1));
      if (side) this.suns[i].root.position.set(Math.cos(b) * (RING + 0.12), 0.36, -Math.sin(b) * (RING + 0.12));
      });
    for (let i = all.length; i < 3; i++) this.suns[i].root.visible = false;
    for (const q of this.hands) { q.h.rotation.z = -d * TAU / 12; q.m.rotation.z = -d * TAU; } this.dirty = true;
  }
  // ───────────── リベンジサン（太陽になった人） ─────────────
  makeGhosts(n: number, look: (i: number) => { color: string; hat: THREE.Object3D }) {
    this.hideGhosts();
    while (this.ghosts.length < n)
      this.ghosts.push(((i: number) => { const g = new Sun(i, 512, { ...look(i), wide: TUNE.ghostWide }); this.scene.add(g.light, g.light.target, g.root); return g; })(this.ghosts.length));
  }
  /** 輪の外側の、少し高い所に置く。lit は光の強さ（0なら、いるだけ）。lift は浮かせる高さ */
  ghost(id: number, dir: number, show = 1, lit = 1, lift = 0) {
    const g = this.ghosts[id], a = dir * TAU / DIRS;
    g.show = show;
    g.place(Math.cos(a), -Math.sin(a), 13 * Math.tan(this.shade.el * Math.PI / 180), RING + 0.2, 1.5 * lit);
    g.root.position.y = 1.3 + lift;
    g.light.visible = lit > 0;
    this.dirty = true;
  }
  hideGhosts() { for (const g of this.ghosts) { g.show = 0; g.root.visible = false; g.light.visible = false; } this.dirty = true; }
  /** いっせいに降ってきて、光の帯を当てる */
  async dive(at: { id: number; dir: number }[]) {
    const close = (a: number, b: number) => Math.abs(((a - b) % DIRS + DIRS * 1.5) % DIRS - DIRS / 2) < 1.5,
      up = at.map((q, i) => at.slice(0, i).filter(o => close(o.dir, q.dir)).length * 0.8 + ([this.dir, ...this.bros].some(d => close(d, q.dir)) ? 0.75 : 0));
    await Promise.all(at.map(async (q, i) => { await this.clock.wait(i * 170); sfx.whoosh(); await this.clock.tween(460, v => { this.ghost(q.id, q.dir, Math.min(1, v * 1.4), 0, up[i] + 4.2 * (1 - v)); }, inCubic); this.ghost(q.id, q.dir, 1, 1, up[i]); sfx.laser(); this.trauma = Math.min(1, this.trauma + 0.45); this.ember.burst(this.ghosts[q.id].root.position, 16, 3, 0.05); }));
  }
  /** 溶けた所から、太陽になって昇っていく */
  async ascend(id: number, from: THREE.Vector3) {
    const g = this.ghosts[id], c = this.clock, p = from.clone();
    g.light.visible = false;
    sfx.charge();
    this.smoke.burst(p.clone().setY(0.3), 10, 1.6, 0.09);
    await c.tween(820, v => { g.show = Math.max(0.001, v); g.root.visible = true; g.root.position.set(p.x, 0.25 + 1.75 * v, p.z); }, outBack);
    g.set('burn');
    sfx.fuse();
    this.trauma = Math.min(1, this.trauma + 0.5);
    this.ember.burst(g.root.position, 26, 3.6, 0.06);
    await c.wait(720);
    g.set('cool');
    sfx.whoosh();
    await c.tween(420, v => { g.root.position.y = 2 + 6 * v; g.show = Math.max(0.001, 1 - v * 0.7); }, inCubic);
    g.show = 0;
    g.root.visible = false;
  }
  /** ミラーコート：はね返った光の筋が、相手まで走る */
  async ray(from: THREE.Vector3, to: THREE.Vector3) {
    const d = to.clone().sub(from), L = d.length(), q = new THREE.MeshBasicMaterial({ color: '#ffe9a0', transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
      k = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 10, 1, true).translate(0, 0.5, 0), q);
    k.position.copy(from); k.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); k.renderOrder = 6;
    this.scene.add(k);
    sfx.laser();
    await this.clock.tween(130, v => { k.scale.set(1, Math.max(0.01, L * v), 1); });
    this.ember.burst(to, 16, 2.4, 0.045); this.trauma = Math.min(1, this.trauma + 0.4);
    await this.clock.tween(420, v => { const w = 1.6 - 1.55 * v; k.scale.set(w, L, w); q.opacity = 0.95 * (1 - v); });
    this.scene.remove(k); k.geometry.dispose(); q.dispose();
  }
  /** 太陽から、雪だるまの所へ降りる（そのあと Snowman が凍り直す） */
  async descend(id: number, to: THREE.Vector3) {
    const g = this.ghosts[id], a = g.root.position.clone();
    g.light.visible = false;
    this.dirty = true;
    sfx.whoosh();
    await this.clock.tween(
      620, v => { g.root.position.lerpVectors(a, to, v); g.root.position.y += Math.sin(v * Math.PI) * 1.6; g.show = Math.max(0.001, 1 - v * 0.75); }
    );
    g.show = 0;
    g.root.visible = false;
    this.smoke.burst(to.clone().setY(0.2), 9, 1.4, 0.08);
  }
  ghostScreen(id: number) {
    return this.ghosts[id].root.visible ? this.screen(this.ghosts[id].root.position.clone().add(new THREE.Vector3(0, 0.75 + (this.tall.get(id) ?? 0), 0))) : null;
  }
  touch() { this.dirty = true; }
  get heatNow() { return this.heat; }
  /** 合計が落ち着きそうな所を、輪の上に光らせる。lo〜hi が出うる範囲、sd は散らばり */
  forecast(base: number, lo: number, hi: number, sd: number, show: boolean) {
    this.arc.visible = show; if (!show) return; const N = 96, mid = (lo + hi) / 2, p: number[] = [], c: number[] = [], idx: number[] = [];
    for (let i = 0; i <= N; i++) {
      const v = lo + (hi - lo) * i / N, a = (base + v) * TAU / DIRS, w = Math.exp(-((v - mid) ** 2) / (2 * sd * sd));
      for (const r of [4.7, 4.92]) p.push(Math.cos(a) * r, 0, -Math.sin(a) * r);
      for (let k = 0; k < 2; k++) c.push(1, 0.16 + 0.5 * (1 - w), 0.08, 0.06 + 0.94 * w);
      if (i < N) { const q = i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    }
    const g = this.arc.geometry;
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4));
    g.setIndex(idx);
    g.computeBoundingSphere();
  }
  /** 合計が決まったあと、いまの位置からゴールまでを輪の上に塗り、ゴールに旗を立てる。done は進んだ割合 */
  goal(from: number, total: number, done = 0) {
    this.arc.visible = total > 0;
    this.flag.visible = total > 0;
    if (!total) return;
    const N = Math.max(8, total * 6), p: number[] = [], c: number[] = [], idx: number[] = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, a = (from + total * t) * TAU / DIRS, gone = t < done;
      for (const r of [4.66, 4.96]) p.push(Math.cos(a) * r, 0, -Math.sin(a) * r);
      for (let k = 0; k < 2; k++) c.push(1, gone ? 0.82 : 0.2, gone ? 0.25 : 0.08, gone ? 0.35 : 0.95);
      if (i < N) { const q = i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    }
    const g = this.arc.geometry;
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4));
    g.setIndex(idx);
    g.computeBoundingSphere();
    const a = (from + total) * TAU / DIRS;
    this.flag.position.set(Math.cos(a) * 4.82, -0.1, -Math.sin(a) * 4.82);
  }
  private static tint = {
    lit: new THREE.Color('#ff4a1c'), shade: new THREE.Color('#4f8dff'), pick: new THREE.Color('#ffd84a'), none: new THREE.Color('#ffffff')
  };
  marks(f: ((tile: number) => 'pick' | 'shade' | 'lit' | null) | null) {
    const m = new THREE.Matrix4();
    this.shade.cells.forEach((t, i) => { const k = f?.(i) ?? null, s = k === 'pick' ? 1.02 : k ? 0.86 : 0, w = toWorld(t, k === 'pick' ? 0.05 : 0.044); this.rings.setMatrixAt(i, m.makeScale(s, 1, s).setPosition(w)); this.rings.setColorAt(i, World.tint[k ?? 'none']); });
    this.rings.instanceMatrix.needsUpdate = true;
    if (this.rings.instanceColor) this.rings.instanceColor.needsUpdate = true;
  }
  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    const phone = w < 600;
    this.px = Math.min(devicePixelRatio, phone ? 2 : 1.6);
    this.renderer.setPixelRatio(this.px * this.q);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const t = Math.tan(this.camera.fov * Math.PI / 360), see = Math.max(0.42, 1 - (this.pad + this.pt) / h), wide = Math.max(0.5, 1 - this.pl / w);
    this.dist = Math.max(6.15 / (t * this.camera.aspect * wide), 5.15 / (t * see));
    this.camera.setViewOffset(w, h, -this.pl / 2, (this.pad - this.pt) / 2, w, h);
    this.camera.far = this.dist + 40;
    this.camera.updateProjectionMatrix();
    const fog = this.scene.fog as THREE.Fog;
    fog.near = this.dist + 6;
    fog.far = this.dist + 24;
    /* 縦長の画面ではカメラを引くので、霧も一緒に遠ざける */ this.dirty = true;
  }
  /** 画面の点が指すマス。遠すぎれば null */
  tileAt(px: number, py: number): number | null {
    const p = this.ground(px, py, 0.04);
    if (!p) return null;
    let best = -1, d = 0.62;
    this.shade.cells.forEach((t, i) => { const q = Math.max(Math.abs(t[0] - p.x), Math.abs(-t[1] - p.z)); if (q < d) { d = q; best = i; } });
    return best < 0 ? null : best;
  }
  /** 画面の点が指す、太陽の向き */
  dirAt(px: number, py: number) { const p = this.ground(px, py, 0); return p ? (Math.atan2(-p.z, p.x) / TAU * DIRS + DIRS) % DIRS : null; }
  private ground(px: number, py: number, y: number) {
    const r = this.canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((px - r.left) / r.width * 2 - 1, 1 - (py - r.top) / r.height * 2), this.camera);
    return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3());
  }
  screen(v: THREE.Vector3) {
    const p = v.clone().project(this.camera), r = this.canvas.getBoundingClientRect();
    return { x: (p.x + 1) / 2 * r.width, y: (1 - p.y) / 2 * r.height };
  }
  sunScreen(i = 0) { return this.screen(this.suns[i].root.position); }

  /** 遅い端末では、描く細かさを自動で下げる（形や影は変えない） */
  private adapt(ms: number) {
    if (ms > 250) return;
    this.avg += (ms - this.avg) * 0.05;
    const set = (q: number) => {
      this.q = q;
      this.slow = 0;
      this.renderer.setPixelRatio(this.px * q);
      this.renderer.setSize(this.canvas.clientWidth, this.canvas.clientHeight, false);
    };
    // 下げても速くならないなら、原因は細かさではないので、元に戻してやめる
    if (this.trial) {
      if (--this.trial.left <= 0) { if (this.avg > this.trial.avg * 0.92) { this.stop = true; set(this.trial.q); } this.trial = null; } return;
    }
    this.slow = ms > 24 ? this.slow + 1 : Math.max(0, this.slow - 1);
    if (!this.stop && this.slow > 40 && this.q > 0.55) { this.trial = { q: this.q, avg: this.avg, left: 70 }; set(Math.max(0.55, this.q - 0.18)); }
  }
  frame(real: number, moving: boolean) {
    this.adapt(real);
    if (Math.abs(this.padTo - this.pad) + Math.abs(this.left - this.pl) + Math.abs(this.top - this.pt) > 0.5) {
      const q = Math.min(1, real / 160);
      this.pad += (this.padTo - this.pad) * q;
      this.pl += (this.left - this.pl) * q;
      this.pt += (this.top - this.pt) * q;
      this.resize();
    }
    const dt = Math.min(0.05, real / 1000), k = 1 - Math.exp(-dt * 5);
    this.clock.tick(Math.min(real, 250)); // 遅い端末でも、演出にかかる時間は変えない（ほかの人を待たせない）。長く止まったあとだけ、飛びすぎを防ぐ
    for (const p of [this.fx, this.ember, this.smoke]) p.step(dt * this.clock.speed);
    this.heat += (this.heatTo - this.heat) * (1 - Math.exp(-dt * 6));
    this.uHeat.value = this.heat;
    this.uIce.value += (this.iceTo - this.uIce.value) * (1 - Math.exp(-dt * 5));
    this.yaw += (this.yawTo - this.yaw) * (1 - Math.exp(-dt * 9));
    this.zoom += (this.zoomTo - this.zoom) * k;
    this.look.lerp(this.lookTo, k);
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    this.tilt += (this.tiltTo - this.tilt) * k;
    const a = Math.PI / 4 + this.yaw, el = this.tilt, d = this.dist / this.zoom, q = this.trauma ** 2 * this.shakeScale, T = performance.now() / 1000;
    this.camera.position.set(
      this.look.x + Math.sin(a) * Math.cos(el) * d, this.look.y + Math.sin(el) * d, this.look.z + Math.cos(a) * Math.cos(el) * d
    );
    this.camera.lookAt(this.look.x + Math.sin(T * 47) * q * 0.14, this.look.y + Math.sin(T * 61) * q * 0.12, this.look.z);
    this.camera.updateMatrixWorld();
    for (const s of this.suns) s.tick(dt, T, this.camera);
    for (const g of this.ghosts) g.tick(dt, T, this.camera);
    if (this.flag.visible) {
      this.flag.rotation.y = a - Math.PI / 2 + 0.5; this.flag.scale.setScalar(1 + Math.sin(T * 6) * 0.05);
    }
    if (this.target.visible) {
      this.target.rotation.z = T * 0.9; this.target.scale.setScalar(1 + Math.sin(T * 7) * 0.07);
    }
    const P = this.snow.geometry.attributes.position;
    for (let i = 0; i < P.count; i++) {
      let y = P.getY(i) - dt * (0.32 + (i % 5) * 0.05); if (y < 0) y += 6; P.setY(i, y); P.setX(i, P.getX(i) + Math.sin(T + i) * dt * 0.06);
    }
    P.needsUpdate = true;
    if (this.dirty || moving || this.clock.busy || this.fx.alive) { this.renderer.shadowMap.needsUpdate = true; this.dirty = false; }
    this.renderer.render(this.scene, this.camera);
  }
}
