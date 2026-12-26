import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { part, merge, flat } from './geo.js';
import { WORLD, heightAt, rng, ARENA, POND } from '../shared/game.js';

const SNOW = '#e9f1ff', FOG = '#d9deee';
const SUN = new THREE.Vector3(-0.68, 0.42, 0.5).normalize();
const { PI } = Math;
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (a, b, h, n = 10) => new THREE.CylinderGeometry(a, b, h, n);
const ball = (r, n = 16) => new THREE.SphereGeometry(r, n, Math.ceil(n * 0.7));

function noiseTexture(size, cells, draw) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d'), rand = rng(cells * 77), img = ctx.createImageData(size, size), oct = [];
  for (let n = cells; n < size / 2; n *= 2) oct.push({ n, v: Array.from({ length: n * n }, rand) });
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let s = 0, a = 0.5, t = 0;
    for (const { n, v } of oct) {
      const u = (x / size) * n, w = (y / size) * n, i = Math.floor(u), j = Math.floor(w);
      const fu = (u - i) ** 2 * (3 - 2 * (u - i)), fw = (w - j) ** 2 * (3 - 2 * (w - j)), at = (p, q) => v[(q % n) * n + (p % n)];
      s += a * ((at(i, j) * (1 - fu) + at(i + 1, j) * fu) * (1 - fw) + (at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu) * fw); t += a; a *= 0.55;
    }
    img.data.set([...draw(s / t), 255], (y * size + x) * 4);
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 8;
  return tex;
}

function treeGeometry() {
  const parts = [part(cyl(0.16, 0.26, 1.6, 7), '#5b4033', { p: [0, 0.75, 0] })], rand = rng(5);
  [[1.1, 2.3, 1.5], [2.25, 2.1, 1.22], [3.35, 1.9, 0.93], [4.4, 1.75, 0.6]].forEach(([y, h, r], k) => {
    const make = (rad, hh, jag) => {
      const n = 14, pos = [];
      const ring = Array.from({ length: n }, (_, i) => { const a = (i / n) * PI * 2, q = rad * (i % 2 ? 1 : 1 - jag) * (0.95 + rand() * 0.1); return [Math.cos(a) * q, (i % 2 ? -0.12 : 0.06) * rad, Math.sin(a) * q]; });
      for (let i = 0; i < n; i++) { const a = ring[i], b = ring[(i + 1) % n]; pos.push(...b, ...a, 0, hh, 0, ...a, ...b, 0, 0.15, 0); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
    };
    parts.push(part(make(r, h, 0.22), ['#245447', '#29604e', '#2f6b56', '#35755d'][k], { p: [0, y, 0], r: [0, k * 0.4, 0] }));
    parts.push(part(make(r * 0.9, h * 0.86, 0.36), SNOW, { p: [0, y + h * 0.22, 0], r: [0, k * 0.4 + 0.2, 0] }));
  });
  return merge(parts);
}

function rockGeometry(o, seed) {
  const rand = rng(seed), g = flat(new THREE.IcosahedronGeometry(1, 2)), p = g.attributes.position, seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join();
    if (!seen.has(k)) seen.set(k, 0.86 + rand() * 0.24);
    const m = seen.get(k);
    p.setXYZ(i, p.getX(i) * m * o.r * 1.08, p.getY(i) * m * o.h * 0.62 + o.h * 0.42, p.getZ(i) * m * o.r * 1.08);
  }
  g.computeVertexNormals();
  const out = part(g, '#6d7891'), n = out.attributes.normal, c = out.attributes.color, w = new THREE.Color(SNOW);
  for (let i = 0; i < n.count; i++) if (n.getY(i) > 0.55) c.setXYZ(i, w.r, w.g, w.b);
  return out;
}

function snowmanParts() {
  return [
    part(ball(0.62, 20), SNOW, { p: [0, 0.5, 0] }), part(ball(0.44, 20), SNOW, { p: [0, 1.2, 0] }), part(ball(0.31, 20), SNOW, { p: [0, 1.75, 0] }),
    part(new THREE.ConeGeometry(0.055, 0.34, 8), '#ef7d22', { p: [0, 1.74, -0.42], r: [-PI / 2, 0, 0] }),
    ...[-0.1, 0.1].map((x) => part(ball(0.036, 8), '#1b2233', { p: [x, 1.83, -0.28] })),
    ...[1.05, 1.22, 1.38].map((y) => part(ball(0.04, 8), '#1b2233', { p: [0, y, -0.42 + Math.abs(y - 1.2) * 0.2] })),
    part(cyl(0.02, 0.03, 0.75, 5), '#5b4033', { p: [0.65, 1.38, 0], r: [0, 0, -1] }), part(cyl(0.02, 0.03, 0.75, 5), '#5b4033', { p: [-0.65, 1.38, 0], r: [0, 0, 1] }),
  ];
}
export const snowmanGeometry = () => merge(snowmanParts());

export function createWorld(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(FOG, 0.0085);
  const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 500);

  // Himmel
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: SUN }, time: { value: 0 }, fogc: { value: new THREE.Color(FOG) } },
    vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;uniform vec3 sun,fogc;uniform float time;
      float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      float fbm(vec2 p){return n(p)*.5+n(p*2.1)*.27+n(p*4.3)*.14+n(p*8.7)*.09;}
      void main(){vec3 v=normalize(d);float y=max(v.y,0.),s=max(dot(v,sun),0.);
        vec3 c=mix(fogc,vec3(.93,.66,.62),smoothstep(0.,.1,y)*.55);
        c=mix(c,vec3(.38,.56,.86),smoothstep(.06,.34,y));c=mix(c,vec3(.10,.23,.55),smoothstep(.3,.95,y));
        c+=vec3(1.,.62,.3)*pow(s,7.)*.45+vec3(1.,.85,.6)*pow(s,900.)*9.;
        vec2 q=v.xz/(y+.18)*1.5+time*.006;float k=smoothstep(.5,.82,fbm(q))*smoothstep(.03,.25,y);
        c=mix(c,mix(vec3(.93,.78,.84),vec3(1.12,.95,.82),pow(s,2.)),k*.75);
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder = -1; scene.add(sky);
  const envScene = new THREE.Scene(); envScene.add(sky.clone());
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(envScene, 0, 1, 500).texture; scene.environmentIntensity = 0.45; pm.dispose();

  scene.add(new THREE.HemisphereLight('#a8c4ff', '#b9c8f0', 0.75));
  const sun = new THREE.DirectionalLight('#ffcf9b', 2.7); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05; sun.shadow.radius = 2.5;
  Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 150 });
  scene.add(sun, sun.target);

  // Boden mit Glitzern
  const grain = noiseTexture(256, 8, (v) => [v * 255, v * 255, v * 255]); grain.repeat.set(46, 46);
  const ground = new THREE.PlaneGeometry(250, 250, 210, 210).rotateX(-PI / 2);
  { const p = ground.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, heightAt(x, z) - (Math.hypot(x, z) < POND - 0.9 ? 0.4 : 0)); } ground.computeVertexNormals(); }
  const snowMat = new THREE.MeshStandardMaterial({ color: SNOW, roughness: 0.82, bumpMap: grain, bumpScale: 2.2 });
  snowMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {vec2 g=vW.xz*16.,i=floor(g);float h=fract(sin(dot(i,vec2(12.9898,78.233)))*43758.5453);vec3 e=cameraPosition-vW;float ds=length(e);
      float t=fract(h*57.+dot(e/ds,vec3(5.,3.,4.)));totalEmissiveRadiance+=vec3(1.3)*step(.985,h)*smoothstep(.86,1.,t)*(1.-smoothstep(.1,.3,length(fract(g)-.5)))*(1.-smoothstep(9.,24.,ds));}`);
  };
  const terrain = new THREE.Mesh(ground, snowMat); terrain.receiveShadow = true; scene.add(terrain);

  // Zugefrorener Teich
  const iceTex = noiseTexture(512, 6, (v) => { const k = Math.abs(v - 0.5) < 0.006 ? 1 : 0, m = v * 0.5; return [130 + m * 90 + k * 90, 178 + m * 70 + k * 50, 214 + m * 50 + k * 30]; }); iceTex.colorSpace = THREE.SRGBColorSpace;
  const ice = new THREE.Mesh(new THREE.CircleGeometry(POND + 0.1, 64).rotateX(-PI / 2), new THREE.MeshStandardMaterial({ map: iceTex, roughness: 0.13, metalness: 0.12, envMapIntensity: 2.2 }));
  ice.position.y = -0.55; ice.receiveShadow = true; scene.add(ice);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(POND + 0.15, 0.34, 8, 90).rotateX(PI / 2).scale(1, 0.55, 1), snowMat); rim.position.y = -0.56; rim.receiveShadow = true; scene.add(rim);

  // Berge
  {
    const rand = rng(9), n = 72, pos = [], col = [], a = new THREE.Color('#f4f5ff'), b = new THREE.Color('#7f8fb8');
    for (const [r0, r1, hh] of [[105, 150, 34], [150, 230, 74]]) {
      const rows = [0, 0.35, 0.7, 1].map((t, j) => Array.from({ length: n }, (_, i) => {
        const w = (i / n) * PI * 2 + (rand() - 0.5) * 0.05, r = r0 + (r1 - r0) * t, k = 0.55 + 0.45 * Math.sin(i * 0.9 + hh) * Math.sin(i * 0.37);
        return [Math.cos(w) * r, j ? 6 + hh * t * (0.5 + k * 0.6) * (0.75 + rand() * 0.5) : -4, Math.sin(w) * r];
      }));
      for (let j = 0; j < 3; j++) for (let i = 0; i < n; i++) {
        const q = [rows[j][i], rows[j][(i + 1) % n], rows[j + 1][i], rows[j + 1][(i + 1) % n]];
        for (const tri of [[q[0], q[1], q[2]], [q[1], q[3], q[2]]]) {
          const c = b.clone().lerp(a, Math.min(1, 0.35 + rand() * 0.75));
          for (const v of tri) { pos.push(...v); col.push(c.r, c.g, c.b); }
        }
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
    const far = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
    // Berge bekommen weniger Nebel, damit ihre Silhouette sichtbar bleibt
    far.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <fog_fragment>', 'gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,.38+.3*smoothstep(120.,260.,vFogDepth));'); };
    scene.add(new THREE.Mesh(g, far));
  }

  // Bäume
  const treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  {
    const list = WORLD.obs.filter((o) => o.kind === 'tree' || o.kind === 'xmas').map((o) => ({ x: o.x, z: o.z, y: o.y, s: o.s, rot: o.rot || 0 })), rand = rng(31);
    const near = list.length;
    for (let i = 0; i < 330; i++) { const a = rand() * PI * 2, r = ARENA + 2.5 + rand() ** 1.4 * 46, x = Math.cos(a) * r, z = Math.sin(a) * r; list.push({ x, z, y: heightAt(x, z) - 0.2, s: 0.9 + rand() * 0.9, rot: rand() * 6 }); }
    const g = treeGeometry(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    for (const [from, to, shadow] of [[0, near, true], [near, list.length, false]]) {
      const im = new THREE.InstancedMesh(g, treeMat, to - from); im.castShadow = shadow; im.receiveShadow = shadow;
      for (let i = from; i < to; i++) { const t = list[i]; im.setMatrixAt(i - from, m.compose(new THREE.Vector3(t.x, t.y, t.z), q.setFromAxisAngle(up, t.rot), new THREE.Vector3(t.s, t.s, t.s))); const v = 0.86 + rand() * 0.14; im.setColorAt(i - from, c.setRGB(v, v, v)); }
      im.frustumCulled = false; scene.add(im);
    }
  }

  // Bauten: alles Feste in einem Mesh, alles Leuchtende in einem zweiten
  const solid = [], glow = [], fires = [], smokes = [];
  const place = (o, list, to) => { const m = new THREE.Matrix4().compose(new THREE.Vector3(o.x, o.y, o.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), o.rot || 0), new THREE.Vector3(1, 1, 1)); for (const g of list) { g.applyMatrix4(m); to.push(g); } };
  const lamp = (x, z, y, color, power, dist) => { const l = new THREE.PointLight(color, power, dist, 1.8); l.position.set(x, y, z); scene.add(l); return l; };
  WORLD.obs.forEach((o, idx) => {
    if (o.kind === 'wall') {
      const g = new RoundedBoxGeometry(o.hw * 2 + 0.1, o.h + 0.25, o.hd * 2 + 0.1, 4, 0.24), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setXYZ(i, x + Math.sin(y * 6 + x) * 0.03, y + Math.sin(x * 3.1 + idx) * 0.05 * (y > 0 ? 1 : 0), p.getZ(i) + Math.sin(x * 5 + y * 4) * 0.035); }
      const L = [part(g, SNOW, { p: [0, o.h / 2 - 0.12, 0] })];
      for (const y of [0.5, 0.95]) for (const s of [-1, 1]) L.push(part(box(o.hw * 1.9, 0.025, 0.02), '#c3d0ea', { p: [0, y, s * (o.hd + 0.055)] }));
      place(o, L, solid);
    } else if (o.kind === 'cabin') {
      const L = [], G = [], { hw, hd } = o, a = Math.atan2(2, 3.2);
      L.push(part(box(hw * 2 - 0.3, 3, hd * 2 - 0.3), '#6b4630', { p: [0, 1.4, 0] }));
      for (let k = 0; k < 9; k++) { const y = 0.15 + k * 0.33, c = ['#8a5a3a', '#94633f', '#7f5234'][k % 3]; for (const s of [-1, 1]) { L.push(part(cyl(0.18, 0.18, hw * 2 + 0.35, 9), c, { p: [0, y, s * (hd - 0.14)], r: [0, 0, PI / 2] })); L.push(part(cyl(0.18, 0.18, hd * 2 + 0.35, 9), c, { p: [s * (hw - 0.14), y + 0.12, 0], r: [PI / 2, 0, 0] })); } }
      const tri = new THREE.Shape([new THREE.Vector2(-hd, 0), new THREE.Vector2(hd, 0), new THREE.Vector2(0, 1.75)]), gable = new THREE.ExtrudeGeometry(tri, { depth: 0.2, bevelEnabled: false });
      for (const s of [-1, 1]) L.push(part(gable, '#8a5a3a', { p: [s * (hw - 0.15) - 0.1, 3, 0], r: [0, PI / 2, 0] }));
      for (const s of [-1, 1]) {
        L.push(part(box(hw * 2 + 0.9, 0.16, 3.85), '#5c3c2a', { p: [0, 3.92, s * 1.58], r: [s * a, 0, 0] }));
        L.push(part(new RoundedBoxGeometry(hw * 2 + 1.1, 0.42, 4, 3, 0.18), SNOW, { p: [0, 3.92 + 0.27 * Math.cos(a), s * (1.58 + 0.27 * Math.sin(a))], r: [s * a, 0, 0] }));
      }
      L.push(part(box(0.75, 1.9, 0.75), '#8c4a3d', { p: [1.7, 4.6, -1] }), part(new RoundedBoxGeometry(0.95, 0.25, 0.95, 2, 0.1), SNOW, { p: [1.7, 5.6, -1] }));
      L.push(part(box(1.15, 2.1, 0.12), '#b5402f', { p: [0, 1.15, hd + 0.05] }), part(box(1.4, 0.14, 0.2), '#5c3c2a', { p: [0, 2.27, hd + 0.06] }), part(ball(0.06, 8), '#f2c14e', { p: [0.4, 1.1, hd + 0.15] }));
      L.push(part(new THREE.TorusGeometry(0.27, 0.085, 8, 18), '#2f7a4f', { p: [0, 1.65, hd + 0.16] }), part(ball(0.07, 8), '#e0452f', { p: [0, 1.4, hd + 0.23] }));
      for (const x of [-2, 2]) {
        G.push(part(box(1, 0.95, 0.06), '#ffbe5c', { p: [x, 1.6, hd + 0.06] }));
        L.push(part(box(1.2, 0.12, 0.24), '#f7f1e6', { p: [x, 1.06, hd + 0.08] }), part(box(1.2, 0.1, 0.14), '#f7f1e6', { p: [x, 2.13, hd + 0.08] }), part(box(0.07, 1, 0.12), '#f7f1e6', { p: [x, 1.6, hd + 0.08] }), part(box(1, 0.07, 0.12), '#f7f1e6', { p: [x, 1.6, hd + 0.08] }), part(new RoundedBoxGeometry(1.2, 0.14, 0.26, 2, 0.06), SNOW, { p: [x, 1.18, hd + 0.12] }));
        for (const s of [-1, 1]) L.push(part(box(0.1, 1.05, 0.14), '#f7f1e6', { p: [x + s * 0.55, 1.6, hd + 0.08] }));
      }
      for (let k = 0; k <= 16; k++) G.push(part(ball(0.065, 8), ['#ff5b45', '#ffd257', '#62d98a', '#5fb4ff'][k % 4], { p: [-hw - 0.3 + (k / 16) * (hw * 2 + 0.6), 2.78 - Math.abs(Math.sin((k / 16) * PI * 4)) * 0.16, hd + 0.72] }));
      place(o, L, solid); place(o, G, glow);
      const c = Math.cos(o.rot), s = Math.sin(o.rot);
      lamp(o.x + s * (hd + 1.6), o.z + c * (hd + 1.6), o.y + 2, '#ffad55', 9, 13);
      smokes.push(new THREE.Vector3(o.x + 1.7 * c - s, o.y + 5.8, o.z - 1.7 * s - c));
    } else if (o.kind === 'igloo') {
      const a = Math.atan2(-o.x, -o.z), L = [part(new THREE.SphereGeometry(o.r + 0.12, 28, 14, 0, PI * 2, 0, PI / 2), '#e9f1ff', { s: [1, 0.93, 1] })];
      for (const t of [0.24, 0.5, 0.78, 1.06]) { const r = (o.r + 0.125) * Math.cos(t), y = (o.r + 0.125) * 0.93 * Math.sin(t); L.push(part(new THREE.TorusGeometry(r, 0.018, 4, 44), '#b4c5e6', { p: [0, y, 0], r: [PI / 2, 0, 0] })); }
      L.push(part(cyl(0.95, 0.95, 1.1, 18), '#e2ecff', { p: [Math.sin(a) * (o.r + 0.1), 0.3, Math.cos(a) * (o.r + 0.1)], r: [PI / 2, 0, 0].map((v, i) => (i === 2 ? -a : v)) }));
      L.push(part(new THREE.CircleGeometry(0.68, 18), '#2a3d66', { p: [Math.sin(a) * (o.r + 0.67), 0.36, Math.cos(a) * (o.r + 0.67)], r: [0, a, 0] }));
      place({ ...o, rot: 0 }, L, solid);
    } else if (o.kind === 'rock') place(o, [rockGeometry(o, idx + 3)], solid);
    else if (o.kind === 'snowman') place({ ...o, rot: Math.atan2(o.x, o.z) }, [...snowmanParts(), part(cyl(0.36, 0.36, 0.05, 18), '#22283a', { p: [0, 2.0, 0] }), part(cyl(0.23, 0.25, 0.36, 18), '#22283a', { p: [0, 2.2, 0] }), part(new THREE.TorusGeometry(0.33, 0.09, 8, 20), '#cf3a25', { p: [0, 1.5, 0], r: [PI / 2, 0, 0] })], solid);
    else if (o.kind === 'crate') place(o, [part(box(o.hw * 2, o.h, o.hw * 2), '#a8774a', { p: [0, o.h / 2 - 0.1, 0] }), ...[-1, 1].flatMap((s) => [-1, 1].map((t) => part(box(0.12, o.h + 0.02, 0.12), '#7b5232', { p: [s * o.hw, o.h / 2 - 0.1, t * o.hw] }))), part(new RoundedBoxGeometry(o.hw * 2 + 0.12, 0.2, o.hw * 2 + 0.12, 2, 0.09), SNOW, { p: [0, o.h - 0.07, 0] })], solid);
    else if (o.kind === 'logs') {
      const L = [];
      [[3, 0.22], [2, 0.6], [1, 0.97]].forEach(([n, y], k) => { for (let i = 0; i < n; i++) { const z = (i - (n - 1) / 2) * 0.44; L.push(part(cyl(0.22, 0.22, o.hw * 2 - k * 0.15, 11), i % 2 ? '#75503a' : '#825a41', { p: [0, y + 0.15, z], r: [0, 0, PI / 2] })); for (const s of [-1, 1]) L.push(part(cyl(0.17, 0.17, 0.02, 11), '#d8b083', { p: [s * (o.hw - k * 0.075), y + 0.15, z], r: [0, 0, PI / 2] })); } });
      L.push(part(new RoundedBoxGeometry(o.hw * 1.8, 0.14, 0.34, 2, 0.06), SNOW, { p: [0, 1.32, 0] })); place(o, L, solid);
    } else if (o.kind === 'fire') {
      const L = [];
      for (let k = 0; k < 9; k++) { const a = (k / 9) * PI * 2; L.push(part(new THREE.IcosahedronGeometry(0.19, 0), k % 2 ? '#7a849c' : '#66708a', { p: [Math.cos(a) * 0.68, 0.17, Math.sin(a) * 0.68], r: [k, k, 0] })); }
      for (let k = 0; k < 4; k++) L.push(part(cyl(0.075, 0.09, 1, 7), '#4a3023', { p: [0, 0.26, 0], r: [PI / 2 - 0.35, (k * PI) / 2, 0, 'YXZ'] }));
      place(o, L, solid);
      const flames = [['#ff5a1f', 0.36, 1.15], ['#ff9a2e', 0.25, 0.9], ['#ffe08a', 0.14, 0.6]].map(([c, r, h], i) => { const f = new THREE.Mesh(new THREE.ConeGeometry(r, h, 9, 4, true).translate(0, h / 2, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.7), transparent: true, opacity: 0.82, depthWrite: false, side: THREE.DoubleSide })); f.position.set(o.x, o.y + 0.2, o.z); f.renderOrder = i + 1; scene.add(f); return f; });
      const ring = new THREE.Mesh(new THREE.RingGeometry(3.3, 3.6, 60).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: '#ff9a4a', transparent: true, opacity: 0.35, depthWrite: false }));
      { const p = ring.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, heightAt(o.x + p.getX(i), o.z + p.getZ(i)) + 0.05); } ring.position.set(o.x, 0, o.z); scene.add(ring);
      fires.push({ flames, light: lamp(o.x, o.z, o.y + 1.3, '#ff8a3c', 11, 14), o });
    } else if (o.kind === 'pole') place(o, [part(cyl(0.07, 0.1, 3.6, 8), '#6b4630', { p: [0, 1.75, 0] }), part(ball(0.16, 10), SNOW, { p: [0, 3.55, 0], s: [1, 0.7, 1] })], solid);
    else if (o.kind === 'xmas') {
      const rand = rng(12), cols = ['#ff4a3d', '#ffcf4d', '#58b8ff', '#ff7ac0', '#7be08f'];
      for (let k = 0; k < 95; k++) { const t = k / 95, y = 1.35 + t * 4.35, a = k * 0.62, r = 1.42 * (1 - (y - 1.2) / 5.1) + 0.08; glow.push(part(ball(k % 5 ? 0.075 : 0.15, 8), cols[Math.floor(rand() * 5)], { p: [o.x + Math.cos(a) * r * o.s, o.y + y * o.s, o.z + Math.sin(a) * r * o.s] })); }
      const star = new THREE.Shape(); for (let k = 0; k < 10; k++) { const a = (k / 10) * PI * 2 + PI / 2, r = k % 2 ? 0.32 : 0.75; star[k ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
      glow.push(part(new THREE.ExtrudeGeometry(star, { depth: 0.16, bevelEnabled: false }), '#ffd34d', { p: [o.x, o.y + 6.25 * o.s, o.z - 0.08] }));
      lamp(o.x, o.z + 4.4, o.y + 3, '#ffc27a', 12, 16);
      for (let k = 0; k < 7; k++) { const a = k * 0.9 + 0.2, s = 0.3 + (k % 3) * 0.1, x = o.x + Math.cos(a) * 1.35, z = o.z + Math.sin(a) * 1.35, y = heightAt(x, z) + s * 0.75, c = ['#cf3a25', '#2f7de0', '#f2a922', '#2fa866'][k % 4]; solid.push(part(box(s * 2, s * 1.6, s * 2), c, { p: [x, y, z], r: [0, k, 0] }), part(box(s * 2.04, s * 1.64, s * 0.35), '#fff6e0', { p: [x, y, z], r: [0, k, 0] })); }
    }
  });
  // Lichterketten um den Teich
  const poles = WORLD.obs.filter((o) => o.kind === 'pole');
  poles.forEach((a, i) => {
    const b = poles[(i + 1) % poles.length], pts = [];
    for (let k = 0; k <= 12; k++) { const t = k / 12; pts.push(new THREE.Vector3(a.x + (b.x - a.x) * t, a.y + 3.4 + (b.y - a.y) * t - Math.sin(t * PI) * 0.85, a.z + (b.z - a.z) * t)); }
    solid.push(part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.014, 4), '#2b3350'));
    pts.slice(1, -1).forEach((p, k) => glow.push(part(ball(0.085, 8), k % 2 ? '#ffd98a' : '#ffb84d', { p: [p.x, p.y - 0.1, p.z] })));
  });
  const solids = new THREE.Mesh(merge(solid), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 })); solids.castShadow = solids.receiveShadow = true; scene.add(solids);
  scene.add(new THREE.Mesh(merge(glow), new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.7, 1.7, 1.7) })));

  // Schneefall (läuft komplett auf der Grafikkarte)
  const SN = 3200, sp = new Float32Array(SN * 3); for (let i = 0; i < SN * 3; i++) sp[i] = Math.random();
  const snowGeo = new THREE.BufferGeometry(); snowGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const fall = new THREE.Points(snowGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, cam: { value: new THREE.Vector3() }, px: { value: 1 } },
    vertexShader: `uniform float t,px;uniform vec3 cam;varying float a;void main(){vec3 b=vec3(46.,24.,46.);vec3 p=position*b;p.y-=t*(1.1+position.x);p.x+=sin(t*.7+position.z*40.)*.8+t*.5;p.z+=cos(t*.5+position.x*40.)*.8;
      p=mod(p-cam,b)-b*.5+cam;vec4 v=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;gl_PointSize=min(9.,px*(16.+18.*position.y)/-v.z);a=smoothstep(.6,2.5,-v.z)*(1.-smoothstep(15.,23.,-v.z));}`,
    fragmentShader: 'varying float a;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(1.,1.,1.,a*.85*smoothstep(.5,.15,d));}',
  }));
  fall.frustumCulled = false; scene.add(fall);

  let composer = null, bloom = null, quality = 'hoch';
  function resize() {
    const w = window.innerWidth, h = window.innerHeight, dpr = window.devicePixelRatio || 1;
    const pr = quality === 'hoch' ? Math.min(dpr, 1.75) : quality === 'mittel' ? Math.min(dpr, 1.1) : Math.min(dpr, 0.75);
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.fov = w < h ? 72 : 62; camera.updateProjectionMatrix();
    composer?.setPixelRatio(pr); composer?.setSize(w, h);
    fall.material.uniforms.px.value = (h * pr) / 700;
  }
  function setQuality(q) {
    quality = q;
    sun.castShadow = q !== 'niedrig';
    snowGeo.setDrawRange(0, q === 'niedrig' ? 1100 : SN);
    if (q === 'hoch' && !composer) {
      composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
      bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.28, 0.45, 1.15);
      composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(new OutputPass());
    }
    resize();
  }
  window.addEventListener('resize', resize);

  const snap = new THREE.Vector3();
  return {
    renderer, scene, camera, sun, smokes, fires, setQuality, resize,
    get quality() { return quality; },
    render(time, focus) {
      const step = 68 / 2048 * 8; snap.set(Math.round(focus.x / step) * step, 0, Math.round(focus.z / step) * step);
      sun.target.position.copy(snap); sun.position.copy(snap).addScaledVector(SUN, 75);
      sky.position.copy(camera.position); sky.material.uniforms.time.value = time;
      fall.material.uniforms.t.value = time; fall.material.uniforms.cam.value.copy(camera.position);
      fires.forEach((f, k) => {
        const fl = Math.sin(time * 11 + k) * 0.5 + Math.sin(time * 17.3 + k * 2) * 0.5;
        f.light.intensity = 11 + fl * 2.5;
        f.flames.forEach((m, i) => { m.scale.set(1 + fl * 0.1, 1 + Math.sin(time * (9 + i * 4) + k + i) * 0.17, 1 - fl * 0.1); m.rotation.y = time * (1.5 + i); });
      });
      if (quality === 'hoch') composer.render(); else renderer.render(scene, camera);
    },
  };
}
