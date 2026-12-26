import * as THREE from 'three';
import { part, merge } from './geo.js';
import { snowmanGeometry } from './world.js';
import { COLORS } from '../shared/game.js';

const { PI } = Math;
const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
const ghost = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, emissive: '#9cc4ff', emissiveIntensity: 0.55 });
const S = (r, n = 20) => new THREE.SphereGeometry(r, n, Math.ceil(n * 0.7));
const half = (r) => new THREE.SphereGeometry(r, 20, 10, 0, PI * 2, 0, PI / 2);
const C = (a, b, h, n = 16) => new THREE.CylinderGeometry(a, b, h, n);
const T = (r, t) => new THREE.TorusGeometry(r, t, 8, 24);
const SKINS = ['#f3c6a5', '#e0a47c', '#b9774f', '#8a5538', '#f6d3ba'];
let manGeo = null;

function hatParts(kind, main, dark) {
  const L = [part(S(0.285), '#5a3825', { p: [0, 1.39, 0.03] })];
  if (kind === 0) { L.push(part(half(0.325), main, { p: [0, 1.42, 0.01], s: [1, 1.05, 1] }), part(T(0.3, 0.06), '#fff8ea', { p: [0, 1.52, 0.02], r: [PI / 2 - 0.14, 0, 0] }), part(S(0.11, 12), '#fff8ea', { p: [0, 1.82, 0.02] })); }
  if (kind === 1 || kind === 4) { L.push(part(half(0.325), '#5a3825', { p: [0, 1.4, 0.03] }), part(S(0.13, 10), '#5a3825', { p: [0, 1.6, -0.17], s: [1.5, 0.6, 0.8] })); }
  if (kind === 1) { L.push(part(new THREE.TorusGeometry(0.34, 0.03, 8, 24, PI), dark, { p: [0, 1.4, 0] })); for (const s of [-1, 1]) L.push(part(S(0.12, 14), main, { p: [s * 0.32, 1.38, 0], s: [0.65, 1, 1] })); }
  if (kind === 2) { L.push(part(new THREE.ConeGeometry(0.33, 0.62, 18), '#2fa866', { p: [0, 1.79, 0.04], r: [0.16, 0, 0] }), part(T(0.3, 0.07), '#e0452f', { p: [0, 1.54, 0.02], r: [PI / 2 - 0.14, 0, 0] }), part(S(0.07, 12), '#ffd257', { p: [0, 2.11, 0.1] })); }
  if (kind === 3) { L.push(part(half(0.32), '#3a2a22', { p: [0, 1.4, 0.03] }), part(C(0.46, 0.46, 0.05, 24), '#232a3f', { p: [0, 1.55, 0] }), part(C(0.3, 0.27, 0.46, 24), '#232a3f', { p: [0, 1.79, 0] }), part(C(0.284, 0.28, 0.1, 24), main, { p: [0, 1.62, 0] })); }
  if (kind === 4) { L.push(part(new THREE.CylinderGeometry(0.29, 0.26, 0.13, 20, 1), '#ffc93c', { p: [0, 1.65, 0] })); for (let i = 0; i < 7; i++) { const a = (i / 7) * PI * 2; L.push(part(new THREE.ConeGeometry(0.07, 0.19, 6), '#ffc93c', { p: [Math.sin(a) * 0.25, 1.78, Math.cos(a) * 0.25] }), part(S(0.035, 8), '#e0452f', { p: [Math.sin(a) * 0.255, 1.89, Math.cos(a) * 0.255] })); } }
  return L;
}

export class Character {
  constructor(scene, info, jacket) {
    this.info = info; this.scene = scene; this.root = new THREE.Group(); this.bodyG = new THREE.Group(); this.root.add(this.bodyG);
    const main = new THREE.Color(jacket || COLORS[info.color]), dark = main.clone().multiplyScalar(0.62), light = main.clone().lerp(new THREE.Color('#fff'), 0.35), skin = SKINS[info.id % SKINS.length];
    const mk = (list, parent, p) => { const m = new THREE.Mesh(merge(list), mat); m.castShadow = true; if (p) m.position.set(...p); parent.add(m); return m; };
    this.torso = new THREE.Group(); this.bodyG.add(this.torso);
    mk([
      part(S(0.42), main, { p: [0, 0.82, 0], s: [1, 1.02, 0.88] }), part(T(0.36, 0.06), dark, { p: [0, 0.52, 0], r: [PI / 2, 0, 0], s: [1, 0.9, 1] }),
      part(T(0.405, 0.022), light, { p: [0, 0.78, 0], r: [PI / 2, 0, 0], s: [1, 0.88, 1] }), part(T(0.375, 0.022), light, { p: [0, 0.97, 0], r: [PI / 2, 0, 0], s: [1, 0.88, 1] }),
      part(T(0.23, 0.095), '#fff3dc', { p: [0, 1.12, 0], r: [PI / 2, 0, 0] }), part(new THREE.CapsuleGeometry(0.075, 0.26, 4, 8), '#fff3dc', { p: [0.17, 0.95, -0.36], r: [-0.12, 0, 0.15], s: [1, 1, 0.55] }), part(C(0.078, 0.078, 0.05, 8), dark, { p: [0.19, 0.83, -0.375], r: [-0.12, 0, 0.15], s: [1, 1, 0.58] }),
    ], this.torso);
    this.head = mk([
      part(S(0.3, 24), skin, { p: [0, 1.38, 0], s: [1, 0.97, 0.97] }),
      ...[-1, 1].flatMap((s) => [part(S(0.042, 10), '#1d2437', { p: [s * 0.105, 1.385, -0.272], s: [0.9, 1.25, 0.7] }), part(S(0.014, 6), '#ffffff', { p: [s * 0.105 + 0.012, 1.405, -0.3] }), part(S(0.055, 10), '#ee8d80', { p: [s * 0.185, 1.32, -0.225], s: [1, 0.7, 0.5] })]),
      part(S(0.04, 10), '#e88f77', { p: [0, 1.33, -0.297] }), part(new THREE.TorusGeometry(0.06, 0.012, 6, 12, PI), '#8c3b34', { p: [0, 1.285, -0.272], r: [0.25, 0, PI] }),
      ...hatParts(info.hat, main, dark),
    ], this.torso);
    const arm = (s) => mk([part(new THREE.CapsuleGeometry(0.105, 0.26, 4, 12), main, { p: [0, -0.17, 0] }), part(C(0.115, 0.115, 0.06, 12), '#fff3dc', { p: [0, -0.34, 0] }), part(S(0.115, 12), dark, { p: [0, -0.44, 0] })], this.torso, [s * 0.41, 1.03, 0]);
    this.armL = arm(-1); this.armR = arm(1);
    const leg = (s) => mk([part(new THREE.CapsuleGeometry(0.12, 0.2, 4, 12), '#33405f', { p: [0, -0.14, 0] }), part(new THREE.CapsuleGeometry(0.125, 0.12, 4, 12), '#6b4630', { p: [0, -0.36, -0.06], r: [PI / 2, 0, 0] }), part(C(0.14, 0.14, 0.07, 12), '#fff3dc', { p: [0, -0.24, 0] })], this.bodyG, [s * 0.17, 0.49, 0]);
    this.legL = leg(-1); this.legR = leg(1);
    this.hand = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 2), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 })); this.hand.position.set(0, -0.58, 0); this.hand.visible = false; this.armR.add(this.hand);
    manGeo ||= snowmanGeometry();
    this.man = new THREE.Mesh(manGeo, mat); this.man.castShadow = true; this.man.visible = false; this.root.add(this.man);
    const hg = hatParts(info.hat, main, dark).slice(1); this.manHat = new THREE.Mesh(merge(hg), mat); this.manHat.position.y = 0.42; this.man.add(this.manHat);
    this.walk = 0; this.throwT = 0; this.pop = 0; this.blend = 0; this.speed = 0; this.lean = 0;
    scene.add(this.root);
  }
  label(text, color) {
    const c = document.createElement('canvas'), x = c.getContext('2d'), f = '600 44px "Fredoka Variable", sans-serif'; x.font = f;
    c.width = Math.ceil(x.measureText(text).width) + 44; c.height = 68; x.font = f; x.textBaseline = 'middle'; x.lineJoin = 'round';
    x.lineWidth = 10; x.strokeStyle = 'rgba(18,32,62,.85)'; x.strokeText(text, 22, 36); x.fillStyle = color; x.fillText(text, 22, 36);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, fog: false, toneMapped: false })); this.tag.scale.set((c.width / c.height) * 0.42, 0.42, 1); this.tag.position.y = 2.35; this.root.add(this.tag);
  }
  throwNow() { this.throwT = 1; }
  update(dt, s) {
    this.root.position.set(s.x, s.y, s.z); this.root.rotation.y = s.yaw;
    this.speed += (s.speed - this.speed) * Math.min(1, dt * 12);
    const run = Math.min(1, this.speed / 5); this.walk += dt * (4 + this.speed * 1.5) * (run > 0.05 ? 1 : 0);
    const sw = Math.sin(this.walk) * run, idle = Math.sin(performance.now() / 600 + this.info.id) * 0.03;
    this.throwT = Math.max(0, this.throwT - dt * 3.6);
    this.blend += ((s.making ? 1 : 0) - this.blend) * Math.min(1, dt * 12);
    const m = this.blend, work = Math.sin(performance.now() / 70) * 0.16 * m;
    this.legL.rotation.x = s.on ? sw * 0.85 : 0.5; this.legR.rotation.x = s.on ? -sw * 0.85 : -0.35;
    this.torso.rotation.x = -run * 0.1 - m * 0.55; this.torso.position.y = Math.abs(Math.cos(this.walk)) * 0.05 * run - m * 0.12 + idle * 0.4; this.torso.position.z = -m * 0.12;
    this.torso.rotation.z = sw * 0.05; this.head.rotation.x = 0;
    const p = s.pitch || 0;
    this.armL.rotation.set(-sw * 0.8 * (1 - m) + m * (1.35 + work), 0, -0.22 + idle + m * 0.75);
    let ax = sw * 0.8, az = 0.22 - idle;
    if (s.charge > 0) { ax = -2.5 - s.charge * 0.55 + p * 0.3; az = 0.35; } // Arm nach hinten oben ausholen
    if (this.throwT > 0) { const t = 1 - this.throwT; ax = t < 0.35 ? 2.7 - t * 4.2 : 1.23 * (1 - (t - 0.35) / 0.65); az = 0.15; }
    this.armR.rotation.set(ax * (1 - m) + m * (1.35 - work), 0, az * (1 - m) - m * 0.75);
    this.torso.rotation.y = s.charge > 0 ? -0.35 * s.charge : this.throwT > 0.4 ? 0.3 : 0;
    this.hand.visible = !s.dead && (s.charge > 0 || s.making); if (this.hand.visible) this.hand.scale.setScalar(s.giant && s.charge > 0 ? 2.6 : s.making ? 0.5 + (s.make || 0.4) * 0.6 : 1);
    if (s.dead && !this.man.visible) { this.pop = 0; this.man.visible = true; }
    if (!s.dead) this.man.visible = false;
    this.bodyG.visible = !s.dead;
    if (s.dead) { this.pop = Math.min(1, this.pop + dt * 3); const k = 1 + 2.7 * (this.pop - 1) ** 3 + 1.7 * (this.pop - 1) ** 2; this.man.scale.set(k, k, k); }
    const mt = s.safe ? ghost : mat;
    if (this.cur !== mt) { this.cur = mt; this.bodyG.traverse((o) => { if (o.isMesh && o !== this.hand) o.material = mt; }); }
    if (this.tag) this.tag.visible = !s.dead;
  }
  dispose() {
    this.scene.remove(this.root);
    this.root.traverse((o) => { if (o.geometry && o.geometry !== manGeo && !o.isSprite) o.geometry.dispose(); if (o.isSprite) { o.material.map.dispose(); o.material.dispose(); } });
    this.hand.material.dispose();
  }
}
