// Trifft ein Mensch das, worauf das Fadenkreuz zeigt?
import assert from 'node:assert/strict';
import { Match } from '../server/match.js';
import { CAM, heightAt, newBody } from '../shared/game.js';
for (const d of [5, 8, 12, 16, 20]) {
  const ev = []; const m = new Match({ mode: 'ffa', diff: 'leicht', bots: 0, mins: 2 }, { send: (p, s) => { if (p.id === 1 && typeof s === 'string') ev.push(...(JSON.parse(s).e || [])); }, onStats() {} });
  const a = m.addPlayer({ name: 'A', color: 0, hat: 0 }), b = m.addPlayer({ name: 'B', color: 0, hat: 0 });
  a.b = Object.assign(newBody(), { x: -4, z: 8, y: heightAt(-4, 8) }); b.b = Object.assign(newBody(), { x: -4, z: 8 - d, y: heightAt(-4, 8 - d) });
  // Kamera schaut genau auf die Brust
  const yaw = Math.asin(CAM.side / d), pitch = Math.atan2(b.b.y + 1.1 - a.b.y - CAM.up, d);
  let s = 0; for (let i = 0; i < 26; i++) { m.input(a, ++s, [[2, 0, 0, yaw, pitch]]); m.tick(); } m.input(a, ++s, [[0, 0, 0, yaw, pitch]]); for (let i = 0; i < 60; i++) m.tick();
  const h = ev.find((e) => e[0] === 'h'); console.log(`${d} m:`, h?.[5] === b.id ? `Treffer, ${h[6]} Schaden` : 'daneben'); assert.equal(h?.[5], b.id);
}
