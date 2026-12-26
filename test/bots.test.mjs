// Wie oft erwischen fünf Bots einen Spieler, der nur herumläuft und sich nicht wehrt?
import assert from 'node:assert/strict';
import { Match } from '../server/match.js';
const R = 12, max = { leicht: 1.6, mittel: 3, schwer: 4.8 };
for (const diff of Object.keys(max)) {
  let hits = 0, ko = 0;
  for (let r = 0; r < R; r++) {
    const m = new Match({ mode: 'coop', diff, bots: 5, mins: 4 }, { send() {}, onStats() {} }), me = m.addPlayer({ name: 'T', color: 0, hat: 0 }); let mx = 1, mz = 0;
    for (let t = 1; t <= 30 * 238; t++) { if (t % 35 === 0) { mx = Math.random() * 2 - 1; mz = Math.random() * 2 - 1; } m.input(me, t, [[0, mx, mz, Math.sin(t / 200) * 3, 0]]); m.tick(); }
    ko += me.deaths; for (const p of m.players.values()) if (p.bot) hits += p.hits;
  }
  const k = ko / R / 4; console.log(diff.padEnd(7), `Treffer/Min ${(hits / R / 4).toFixed(1)}  eingeschneit/Min ${k.toFixed(2)}`); assert(k < max[diff], `${diff} ist zu stark`);
}
