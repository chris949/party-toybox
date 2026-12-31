// サングラスの太陽。炎の輪・サングラス・眉・歯を見せた笑い。照らす光もここで持つ
import * as THREE from 'three';

const R = 0.47;
const NOISE = `
float h3(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
/** 兄弟ごとの色とサングラス。0=長男（角ばった黒）、1=次男（丸）、2=末っ子（星、青い炎） */
const KIN = [
  { deep: '#c81e08', mid: '#ff5a12', hot: '#ffd23e', light: '#ffc78a', lens: 'square' },
  { deep: '#b3123f', mid: '#ff3f6a', hot: '#ffc06a', light: '#ffb9a0', lens: 'round' },
  { deep: '#2437c8', mid: '#3f9bff', hot: '#e6fbff', light: '#c9dcff', lens: 'star' },
] as const;

const lens = (kind: string, s: number) => {
  const q = new THREE.Shape();
  if (kind === 'round') q.absarc(s * 0.21, 0.02, 0.165, 0, Math.PI * 2);
  else if (kind === 'star')
    for (let i = 0; i <= 10; i++) {
      const a = i * Math.PI / 5 + Math.PI / 2, r = i % 2 ? 0.115 : 0.225;
      q[i ? 'lineTo' : 'moveTo'](s * 0.22 + Math.cos(a) * r, 0.02 + Math.sin(a) * r);
    }
  // 外側が上がった、怒り顔の形
  else {
    q.moveTo(s * 0.035, 0.075);
    q.lineTo(s * 0.44, 0.17);
    q.quadraticCurveTo(s * 0.475, 0.17, s * 0.465, 0.11);
    q.quadraticCurveTo(s * 0.44, -0.11, s * 0.27, -0.125);
    q.quadraticCurveTo(s * 0.07, -0.13, s * 0.035, 0.075);
  }
  return q;
};
const flat = (pts: [number, number][]) => {
  const q = new THREE.Shape(); pts.forEach(([x, y], i) => { q[i ? 'lineTo' : 'moveTo'](x, y); }); return q;
};

/** リベンジサンの色と持ち物（だれの太陽か、ひと目で分かるように） */
export interface Own { color: string; hat: THREE.Object3D; wide: number }
const ownKin = (kin: number, color: string) => {
  const c = new THREE.Color(color), to = (o: string, k: number) => '#' + c.clone().lerp(new THREE.Color(o), k).getHexString();
  return {
    deep: to('#200010', 0.4), mid: to('#ffffff', 0.05), hot: to('#fff3c0', 0.75), light: to('#fff0d8', 0.6),
    lens: (['round', 'star', 'square'] as const)[kin % 3]
  };
};

export type SunMood = 'cool' | 'march' | 'burn';
export class Sun {
  root = new THREE.Group(); light: THREE.DirectionalLight;
  /** 出てくる・消えるときの大きさ（0〜1）。光の強さにも効く */
  show = 0;
  private face = new THREE.Group();
  private glasses = new THREE.Group();
  private eyes = new THREE.Group();
  private brows: THREE.Mesh[] = [];
  private u = {
    t: { value: 0 }, power: { value: 1 }, deep: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, hot: { value: new THREE.Color() }
  };
  private glint = { value: -2 };
  private mood: SunMood = 'cool'; private burn = 0; private march = 0; private slide = 0; private nextGlint = 1500;
  private size = 1;
  constructor(readonly kin: number, map: number, own?: Own) {
    const K = own ? ownKin(kin, own.color) : KIN[kin]; this.u.deep.value.set(K.deep); this.u.mid.value.set(K.mid); this.u.hot.value.set(K.hot);
    const s = this.light = new THREE.DirectionalLight(K.light, 0);
    s.castShadow = true;
    s.shadow.mapSize.setScalar(map);
    s.shadow.normalBias = 0.022;
    s.shadow.bias = -0.0004;
    s.shadow.radius = 2.2;
    const c = s.shadow.camera;
    c.left = -7.2;
    c.right = 7.2;
    c.top = 5.2;
    c.bottom = -4.2;
    c.near = 1;
    c.far = 34;
    s.visible = false;
    // 影の地図が600より細いものを「帯の光」とみなす（world.ts の光の計算で、帯の外を消す）
    if (own) {
      this.size = 0.66;
      s.shadow.mapSize.set(512, 1024);
      c.left = -own.wide * 1.8;
      c.right = own.wide * 1.8;
      own.hat.position.set(0.04, R * 0.8, 0.1);
      own.hat.scale.setScalar(1.75);
      own.hat.traverse(o => { o.castShadow = false; o.receiveShadow = false; });
      this.root.add(own.hat);
    }
    // 炎の輪：角度と時間のむらで、舌のように伸び縮みさせる
    const flame = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.u, vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `varying vec2 p; uniform float t, power; uniform vec3 deep, mid, hot; ${NOISE}
      void main(){ float r = length(p), d = r - ${R.toFixed(2)}; vec2 a = p / max(r, 1e-3); vec3 q = vec3(a * 3.1, d * 2.2 - t * 2.1);
        float f = n3(q) * 0.62 + n3(q * 2.3 + 7.0) * 0.38; float up = 1.0 + 0.45 * max(0.0, a.y); float h = (0.05 + 0.92 * f * f) * power * up * 0.92; h = 1.12 * (1.0 - exp(-h / 1.12)); float k = d / max(h, 1e-3), w = fwidth(k) * 1.2;
        float a1 = 1.0 - smoothstep(1.0 - w, 1.0 + w, k), a2 = 1.0 - smoothstep(0.62 - w, 0.62 + w, k), a3 = 1.0 - smoothstep(0.3 - w, 0.3 + w, k);
        vec3 c = mix(mix(deep, mid, a2), hot, a3); float glow = exp(-max(d, 0.0) * 3.4) * 0.5 * power * smoothstep(1.68, 1.1, r); float al = max(a1, glow); if (al < 0.01) discard; gl_FragColor = vec4(mix(mid, c, a1), al);
        #include <colorspace_fragment>
      }` })); flame.position.z = -0.05; flame.renderOrder = 3;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(R, 40, 28), new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: 'varying vec3 o; varying vec3 n; void main(){ o = position; n = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `varying vec3 o; varying vec3 n; uniform float t, power; uniform vec3 deep, mid, hot; ${NOISE}
      void main(){ vec3 q = o * 6.0 + vec3(0.0, -t * 0.55, t * 0.2); float f = n3(q + 2.0 * n3(q * 0.7)); f = f * 0.7 + 0.3 * n3(q * 2.6); float rim = 1.0 - max(0.0, n.z); vec3 c = mix(mid, hot, smoothstep(0.3, 0.68, f)); c = mix(c, deep, smoothstep(0.42, 0.2, f) * 0.75); c = mix(c, deep, smoothstep(0.55, 1.0, rim) * 0.7); c += hot * smoothstep(0.6, 1.0, n.y) * 0.18; gl_FragColor = vec4(c * (0.86 + 0.14 * power), 1.0);
        #include <colorspace_fragment>
      }` })); ball.renderOrder = 4;
    const ink = new THREE.MeshBasicMaterial({ color: '#150a10', toneMapped: false, side: THREE.DoubleSide }),
      white = new THREE.MeshBasicMaterial({ color: '#fffbe8', toneMapped: false }),
      red = new THREE.MeshBasicMaterial({ color: K.deep, toneMapped: false }),
      lip = new THREE.MeshBasicMaterial({ color: '#4a0a10', toneMapped: false });
    const put = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, to: THREE.Group) => {
      const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.renderOrder = 5; to.add(o); return o;
    };
    // サングラス：黒いレンズに、斜めの光が走る
    const lm = new THREE.ShaderMaterial({ uniforms: { g: this.glint, hot: this.u.hot }, side: THREE.DoubleSide, vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `varying vec2 p; uniform float g; uniform vec3 hot; void main(){ float q = p.x * 0.8 + p.y; vec3 c = mix(vec3(0.012, 0.004, 0.02), vec3(0.16, 0.05, 0.12), smoothstep(-0.12, 0.2, p.y)); float still = smoothstep(0.02, 0.0, abs(abs(p.x) * 0.9 - p.y - 0.13) - 0.022); c += vec3(0.5, 0.42, 0.5) * still * step(-0.02, p.y); c += vec3(1.0) * smoothstep(0.09, 0.02, abs(q - g)); gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }` });
    for (const x of [-1, 1]) {
      const q = lens(K.lens, x),
        rim = new THREE.ExtrudeGeometry(
          q, { depth: 0.035, bevelEnabled: true, bevelSize: 0.024, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 18 }
        );
      put(rim, ink, 0, 0, 0, this.glasses);
      put(new THREE.ShapeGeometry(q, 20), lm, 0, 0, 0.052, this.glasses);
    }
    put(new THREE.BoxGeometry(0.12, 0.045, 0.04), ink, 0, K.lens === 'square' ? 0.055 : 0.05, 0.02, this.glasses);
    this.glasses.position.set(0, 0.1, R * 0.96);
    // 眼鏡の下の、にらむ目（焼くときだけ、ずれて見える）
    for (const x of [-1, 1]) {
      put(
        new THREE.ShapeGeometry(flat([[x * 0.06, 0.02], [x * 0.33, 0.13], [x * 0.31, 0.01], [x * 0.2, -0.055], [x * 0.09, -0.045]])), white, 0, 0.13,
        0, this.eyes
      );
      put(new THREE.CircleGeometry(0.036, 16), ink, x * 0.175, 0.145, 0.008, this.eyes);
      const b = put(
        new THREE.ShapeGeometry(flat([[x * 0.02, 0.0], [x * 0.38, 0.15], [x * 0.41, 0.235], [x * 0.03, 0.1]])), red, 0, 0.24, 0.02, this.eyes
      );
      this.brows.push(b);
    }
    this.eyes.position.z = R * 0.93;
    // 片方だけ上がった、歯を見せた笑い
    const grin = new THREE.Shape();
    grin.moveTo(-0.2, -0.17);
    grin.quadraticCurveTo(0.04, -0.23, 0.27, -0.1);
    grin.quadraticCurveTo(0.2, -0.33, 0.02, -0.33);
    grin.quadraticCurveTo(-0.14, -0.31, -0.2, -0.17);
    const teeth = new THREE.Shape();
    teeth.moveTo(-0.165, -0.187);
    teeth.quadraticCurveTo(0.04, -0.24, 0.235, -0.125);
    teeth.quadraticCurveTo(0.19, -0.27, 0.02, -0.272);
    teeth.quadraticCurveTo(-0.11, -0.26, -0.165, -0.187);
    const mouth = new THREE.Group();
    put(new THREE.ShapeGeometry(grin, 20), lip, 0, 0, 0, mouth);
    put(new THREE.ShapeGeometry(teeth, 20), white, 0, 0, 0.006, mouth);
    for (const x of [-0.08, 0.0, 0.08, 0.155]) put(new THREE.PlaneGeometry(0.01, 0.12), lip, x, -0.225 + x * 0.12, 0.01, mouth);
    mouth.position.z = R * 0.9;
    this.face.add(this.glasses, this.eyes, mouth); this.root.add(flame, ball, this.face); this.root.visible = false;
  }
  set(mood: SunMood) { if (this.mood === 'burn' && mood === 'cool') this.nextGlint = 250; this.mood = mood; }
  /** 光の強さ：太陽が増えても、白く飛ばないようにする */
  place(x: number, z: number, high: number, ring: number, share: number) {
    this.light.position.set(x * 13, high, z * 13);
    this.light.intensity = 3.7 * share * Math.min(1, this.show);
    this.root.position.set(x * ring, 0.36, z * ring);
    this.root.visible = this.show > 0.01;
  }
  /** 眼鏡の真ん中（ビームの出どころ） */
  muzzle() { return this.root.localToWorld(new THREE.Vector3(0, 0.12, R)); }
  tick(dt: number, T: number, camera: THREE.Camera) {
    if (!this.root.visible) return; const go = (v: number, to: number, k: number) => v + (to - v) * (1 - Math.exp(-dt * k));
    this.burn = go(this.burn, this.mood === 'burn' ? 1 : 0, 9);
    this.march = go(this.march, this.mood === 'march' ? 1 : 0, 8);
    this.slide = go(this.slide, this.mood === 'burn' ? 1 : 0, 14);
    this.u.t.value += dt * (1 + this.burn * 1.6 + this.march * 0.7);
    this.u.power.value = 0.86 + 0.13 * Math.sin(T * 2.1 + this.kin) + this.burn * 0.75 + this.march * 0.22;
    const s = this.size * this.show * (1 + this.burn * 0.3 + Math.sin(T * 2.4 + this.kin * 2) * 0.018), shake = this.burn * 0.02;
    this.root.scale.setScalar(Math.max(0.001, s));
    this.root.quaternion.copy(camera.quaternion);
    this.root.rotateZ(Math.sin(T * 1.3 + this.kin) * 0.06 + this.march * Math.sin(T * 9) * 0.07);
    this.face.position.set(Math.sin(T * 61) * shake, Math.sin(T * 53) * shake - this.march * 0.02, 0);
    this.glasses.position.y = 0.1 - this.slide * 0.17;
    this.glasses.rotation.z = this.slide * 0.05;
    this.brows.forEach((b, i) => { b.position.y = 0.24 - this.burn * 0.035; b.rotation.z = (i ? 1 : -1) * this.burn * 0.1; });
    this.nextGlint -= dt * 1000;
    if (this.nextGlint < 0) {
      this.nextGlint = 3600 + (T % 1) * 2600; this.glint.value = -0.75;
    }
    if (this.glint.value < 1) this.glint.value += dt * 2.1;
  }
}
