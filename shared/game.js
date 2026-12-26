// Regeln, Karte und Bewegung. Läuft identisch auf dem Server und (als Vorhersage) im Browser.
export const DT = 1 / 30;
export const ARENA = 44;
export const POND = 10;
export const MAX_BALLS = 6;
export const MAKE_TIME = 0.7;
export const CHARGE_TIME = 0.8;
export const FREEZE_TIME = 3.5;
export const BODY_R = 0.45;
export const BODY_H = 1.75;
export const BALL_G = 13;
export const FIRE_R = 3.6;
export const B_MAKE = 1, B_FIRE = 2, B_JUMP = 4;
export const COLORS = ['#e0452f', '#2f7de0', '#f2a922', '#2fa866', '#8a56d6', '#e86aa4', '#1fa6b8', '#39435c'];
export const TEAM_COLORS = ['#e0452f', '#2f7de0'];
export const HATS = [
  { name: 'Bommelmütze', level: 1 }, { name: 'Ohrenschützer', level: 1 }, { name: 'Elfenmütze', level: 3 },
  { name: 'Zylinder', level: 5 }, { name: 'Krone', level: 8 },
];
export const MODES = { ffa: 'Alle gegen alle', team: 'Rot gegen Blau', coop: 'Freunde gegen Bots' };
export const ITEM_NAMES = { cocoa: 'Heißer Kakao', sack: 'Schneeballsack', giant: 'Riesenschneeball', boots: 'Flinke Stiefel' };
export const levelOf = (xp) => Math.floor(Math.sqrt(xp / 60)) + 1;
export const xpForLevel = (l) => (l - 1) ** 2 * 60;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function heightAt(x, z) {
  const r = Math.hypot(x, z);
  let h = 0.9 * Math.sin(x * 0.09) * Math.cos(z * 0.08) + 0.45 * Math.sin(x * 0.21 + 1.3) * Math.sin(z * 0.17 + 0.6);
  h = -0.55 + (h + 0.55) * smooth(POND, POND + 7, r);
  if (r > ARENA) h += Math.min(16, (r - ARENA) ** 2 * 0.018);
  return h;
}
export const iceAt = (x, z) => x * x + z * z < POND * POND;

function makeWorld() {
  const obs = [];
  const add = (o) => { o.y = heightAt(o.x, o.z) - (o.shape === 'box' ? 0.25 : 0.1); o.top = o.y + o.h; obs.push(o); };
  const half = [
    { kind: 'cabin', shape: 'box', x: -33, z: 9, hw: 3.3, hd: 2.7, h: 4.3, rot: 1.25 },
    { kind: 'wall', shape: 'box', x: -24, z: -4, hw: 2.3, hd: 0.5, h: 1.5, rot: Math.PI / 2 },
    { kind: 'wall', shape: 'box', x: -23, z: 5, hw: 2.3, hd: 0.5, h: 1.5, rot: Math.PI / 2 + 0.25 },
    { kind: 'wall', shape: 'box', x: -13, z: -9, hw: 2.1, hd: 0.5, h: 1.5, rot: 0.9 },
    { kind: 'wall', shape: 'box', x: -13, z: 9, hw: 2.1, hd: 0.5, h: 1.5, rot: -0.8 },
    { kind: 'wall', shape: 'box', x: -8, z: 19, hw: 2.4, hd: 0.5, h: 1.5, rot: 0.15 },
    { kind: 'wall', shape: 'box', x: -20, z: 30, hw: 2.2, hd: 0.5, h: 1.5, rot: 0.6 },
    { kind: 'logs', shape: 'box', x: -10, z: -26, hw: 1.9, hd: 0.6, h: 1.25, rot: 0.4 },
    { kind: 'crate', shape: 'box', x: -31, z: -3, hw: 0.65, hd: 0.65, h: 1.45, rot: 0.3 },
    { kind: 'crate', shape: 'box', x: -29.4, z: -2.4, hw: 0.5, hd: 0.5, h: 1.15, rot: 0.9 },
    { kind: 'igloo', shape: 'cyl', x: -21, z: -20, r: 2.5, h: 2.3 },
    { kind: 'rock', shape: 'cyl', x: -30, z: -14, r: 1.5, h: 1.8 },
    { kind: 'rock', shape: 'cyl', x: -5, z: 31, r: 1.3, h: 1.5 },
    { kind: 'rock', shape: 'cyl', x: -17, z: 0.5, r: 1.0, h: 1.3 },
    { kind: 'snowman', shape: 'cyl', x: -17, z: 16, r: 0.65, h: 1.9 },
    { kind: 'fire', shape: 'cyl', x: -27, z: 19, r: 0.75, h: 0.6 },
  ];
  for (const o of half) { add({ ...o }); add({ ...o, x: -o.x, z: -o.z, rot: (o.rot || 0) + Math.PI, flip: true }); }
  add({ kind: 'xmas', shape: 'cyl', x: 0, z: -18, r: 0.7, h: 11, s: 2.3 });
  for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * Math.PI * 2; add({ kind: 'pole', shape: 'cyl', x: Math.cos(a) * 12.6, z: Math.sin(a) * 12.6, r: 0.13, h: 3.5 }); }
  const items = [
    { x: 0, z: 0, kind: 'giant' }, { x: -15, z: -16, kind: 'cocoa' }, { x: 15, z: 16, kind: 'cocoa' },
    { x: -20, z: 10, kind: 'sack' }, { x: 20, z: -10, kind: 'sack' }, { x: 0, z: 25, kind: 'boots' }, { x: 0, z: -28, kind: 'boots' },
  ];
  const rand = rng(20261224);
  let n = 0;
  for (let k = 0; k < 900 && n < 40; k++) {
    const a = rand() * Math.PI * 2, d = 15 + rand() * 28, x = Math.cos(a) * d, z = Math.sin(a) * d, s = 0.85 + rand() * 0.55;
    if (obs.some((o) => Math.hypot(o.x - x, o.z - z) < 2.7 + (o.r || o.hw))) continue;
    if (items.some((o) => Math.hypot(o.x - x, o.z - z) < 3)) continue;
    add({ kind: 'tree', shape: 'cyl', x, z, r: 0.4, h: 6.2 * s, s, rot: rand() * 6.28 });
    n++;
  }
  return { obs, items, fires: obs.filter((o) => o.kind === 'fire') };
}
export const WORLD = makeWorld();

const local = (o, x, z) => {
  const c = Math.cos(o.rot), s = Math.sin(o.rot), dx = x - o.x, dz = z - o.z;
  return [dx * c - dz * s, dx * s + dz * c];
};
const inside = (o, x, z, pad) => {
  if (o.shape === 'cyl') return Math.hypot(x - o.x, z - o.z) < o.r + pad;
  const [lx, lz] = local(o, x, z);
  return Math.abs(lx) < o.hw + pad && Math.abs(lz) < o.hd + pad;
};
export const freeSpot = (x, z, pad) => Math.hypot(x, z) < ARENA - 1 && !WORLD.obs.some((o) => inside(o, x, z, pad));

export function groundAt(x, z, feet) {
  let g = heightAt(x, z);
  for (const o of WORLD.obs) if (o.top > g && o.top <= feet + 0.35 && inside(o, x, z, 0.15)) g = o.top;
  return g;
}

function collide(p) {
  for (const o of WORLD.obs) {
    if (p.y >= o.top - 0.35 || p.y + BODY_H < o.y) continue;
    if (o.shape === 'cyl') {
      const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), m = o.r + BODY_R;
      if (d >= m) continue;
      const nx = d > 1e-5 ? dx / d : 1, nz = d > 1e-5 ? dz / d : 0;
      p.x = o.x + nx * m; p.z = o.z + nz * m;
      slide(p, nx, nz);
    } else {
      const [lx, lz] = local(o, p.x, p.z);
      let nx, nz, push;
      const cx = clamp(lx, -o.hw, o.hw), cz = clamp(lz, -o.hd, o.hd), dx = lx - cx, dz = lz - cz, d = Math.hypot(dx, dz);
      if (d >= BODY_R) continue;
      if (d > 1e-5) { nx = dx / d; nz = dz / d; push = BODY_R - d; }
      else {
        const ex = o.hw - Math.abs(lx), ez = o.hd - Math.abs(lz);
        if (ex < ez) { nx = Math.sign(lx) || 1; nz = 0; push = ex + BODY_R; } else { nx = 0; nz = Math.sign(lz) || 1; push = ez + BODY_R; }
      }
      const c = Math.cos(o.rot), s = Math.sin(o.rot), wx = nx * c + nz * s, wz = -nx * s + nz * c;
      p.x += wx * push; p.z += wz * push;
      slide(p, wx, wz);
    }
  }
  const r = Math.hypot(p.x, p.z);
  if (r > ARENA) { const nx = p.x / r, nz = p.z / r; p.x = nx * ARENA; p.z = nz * ARENA; slide(p, -nx, -nz); }
}
function slide(p, nx, nz) {
  const v = p.vx * nx + p.vz * nz;
  if (v < 0) { p.vx -= v * nx; p.vz -= v * nz; }
}

export const newBody = () => ({
  x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, on: 1, balls: 3, make: 0, charge: 0, cool: 0, fast: 0, giant: 0, hp: 100, frozen: 0, safe: 0,
});
const KEYS = Object.keys(newBody());
export const packBody = (p) => KEYS.map((k) => Math.round(p[k] * 1e4) / 1e4);
export const unpackBody = (a, p) => { KEYS.forEach((k, i) => { p[k] = a[i]; }); return p; };

// Ein fester Zeitschritt. inp = [tasten, rechts, vor, yaw, pitch]. Gibt einen Wurf zurück oder null.
export function stepBody(p, inp) {
  const [bits, mx, mz, yaw, pitch] = inp;
  p.cool = Math.max(0, p.cool - DT); p.fast = Math.max(0, p.fast - DT); p.safe = Math.max(0, p.safe - DT);
  let thrown = null, wx = 0, wz = 0;
  const ice = p.on && iceAt(p.x, p.z);
  if (p.frozen > 0) {
    p.frozen = Math.max(0, p.frozen - DT); p.make = 0; p.charge = 0;
  } else {
    const fire = (bits & B_FIRE) && p.balls > 0 && p.cool <= 0;
    let slow = 1;
    if (fire) { p.charge = Math.min(1, p.charge + DT / CHARGE_TIME); p.make = 0; slow = 0.75; }
    else if (p.charge > 0) {
      if (!(bits & B_FIRE)) {
        thrown = { power: Math.max(0.15, p.charge), giant: p.giant > 0, yaw, pitch };
        p.balls--; p.giant = 0; p.cool = 0.28; p.safe = 0;
      }
      p.charge = 0;
    } else if ((bits & B_MAKE) && p.on && !ice && p.balls < MAX_BALLS) {
      slow = 0.35; p.make += DT / MAKE_TIME;
      if (p.make >= 1) { p.make = 0; p.balls++; }
    } else p.make = 0;
    const sp = 6.4 * slow * (p.fast > 0 ? 1.4 : 1), l = Math.max(1, Math.hypot(mx, mz)), s = Math.sin(yaw), c = Math.cos(yaw);
    wx = ((-s * mz + c * mx) / l) * sp; wz = ((-c * mz - s * mx) / l) * sp;
    if ((bits & B_JUMP) && p.on) { p.vy = 6.6; p.on = 0; }
  }
  const k = Math.min(1, (p.on ? (ice ? 1.5 : 12) : 3) * DT);
  p.vx += (wx - p.vx) * k; p.vz += (wz - p.vz) * k;
  p.vy -= 17 * DT;
  p.x += p.vx * DT; p.z += p.vz * DT;
  collide(p);
  const g = groundAt(p.x, p.z, p.y);
  p.y += p.vy * DT;
  if (p.y <= g || (p.on && p.y - g < 0.3)) { p.y = g; p.vy = 0; p.on = 1; } else p.on = 0;
  return thrown;
}

export const lookDir = (yaw, pitch) => { const c = Math.cos(pitch); return [-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c]; };
export const CAM = { up: 1.75, side: 0.75, back: 3.7 };

// Startpunkt und Geschwindigkeit; die Flugbahn trifft sich mit dem Fadenkreuz der Schulterkamera.
export function throwBall(p, yaw, pitch, power, giant) {
  const c = Math.cos(yaw), s = Math.sin(yaw), d = lookDir(yaw, pitch);
  const o = [p.x + c * 0.35 - s * 0.3, p.y + 1.5, p.z - s * 0.35 - c * 0.3];
  const far = 20;
  let vx = p.x + c * CAM.side + d[0] * far - o[0], vy = p.y + CAM.up + d[1] * far - o[1] + 0.9, vz = p.z - s * CAM.side + d[2] * far - o[2];
  const l = Math.hypot(vx, vy, vz), v = (16 + 20 * power) * (giant ? 0.8 : 1);
  return { x: o[0], y: o[1], z: o[2], vx: (vx / l) * v, vy: (vy / l) * v, vz: (vz / l) * v };
}

export function hitObstacle(x, y, z, r) {
  if (y - r * 0.5 < heightAt(x, z)) return true;
  for (const o of WORLD.obs) {
    if (y < o.y - r || y > o.top + r) continue;
    if (o.kind === 'tree' || o.kind === 'xmas') {
      const d = Math.hypot(x - o.x, z - o.z), t = (y - o.y) / o.s;
      if (d < o.r + r) return true;
      if (t > 1.2 && d < 1.5 * o.s * (1 - (t - 1.2) / 5)) return true;
    } else if (inside(o, x, z, r)) return true;
  }
  return false;
}
// Bewegt einen Ball um dt weiter; onPoint darf abbrechen (Spielertreffer). true = irgendwo eingeschlagen.
export function stepBall(b, dt, onPoint) {
  const n = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vy, b.vz) * dt) / 0.3)), h = dt / n;
  for (let i = 0; i < n; i++) {
    b.vy -= BALL_G * h;
    b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
    if (onPoint && onPoint(b)) return true;
    if (hitObstacle(b.x, b.y, b.z, b.r)) return true;
  }
  return false;
}
export function clearLine(ax, ay, az, bx, by, bz) {
  const l = Math.hypot(bx - ax, by - ay, bz - az), n = Math.ceil(l / 0.5);
  for (let i = 1; i < n; i++) { const t = i / n; if (hitObstacle(ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t, 0.1)) return false; }
  return true;
}
