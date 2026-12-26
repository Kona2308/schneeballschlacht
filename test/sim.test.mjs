// Spielregeln ohne Server: Bots spielen ganze Runden, alle Werte bleiben gültig.
import assert from 'node:assert/strict';
import { Match } from '../server/match.js';
import * as G from '../shared/game.js';
for (const i of G.WORLD.items) assert(G.freeSpot(i.x, i.z, 0.6), `Gegenstand blockiert: ${JSON.stringify(i)}`);
assert.equal(G.WORLD.obs.filter((o) => o.kind === 'tree').length, 40);
for (const mode of ['ffa', 'team', 'coop']) for (const diff of ['leicht', 'mittel', 'schwer']) {
  const saved = []; let ends = 0, bytes = 0;
  const m = new Match({ mode, diff, bots: 7, mins: 2 }, { send: (p, x) => { const s = typeof x === 'string' ? x : JSON.stringify(x); bytes += s.length; if (s.startsWith('{"t":"end"')) ends++; }, onStats: (p, s) => saved.push(s) });
  const me = m.addPlayer({ name: 'Test', color: 0, hat: 0 }); m.greet(me);
  assert.equal(m.players.size, 8);
  // zugleich Vorhersage im "Browser" gegen den Server prüfen
  let seq = 0; const dist = new Map(); let stats;
  const t0 = performance.now();
  for (let t = 0; t < 30 * 121; t++) {
    const k = t % 90; m.input(me, ++seq, [[k < 40 ? 1 : k < 60 ? 2 : k === 70 ? 4 : 0, Math.sin(t / 50), Math.cos(t / 70), Math.sin(t / 100) * 3, 0.05]]);
    m.tick();
    for (const p of m.players.values()) {
      for (const v of Object.values(p.b)) assert(Number.isFinite(v), 'NaN');
      assert(Math.hypot(p.b.x, p.b.z) <= G.ARENA + 0.01); assert(p.b.y > G.heightAt(p.b.x, p.b.z) - 0.01);
      assert(p.b.balls >= 0 && p.b.balls <= G.MAX_BALLS);
      const d = dist.get(p.id) || { x: p.b.x, z: p.b.z, n: 0 }; d.n += Math.hypot(p.b.x - d.x, p.b.z - d.z); d.x = p.b.x; d.z = p.b.z; dist.set(p.id, d);
    }
    if (m.phase === 'play') stats = [...m.players.values()].filter((p) => p.bot).map((p) => [p.throws, p.hits, p.kos]);
  }
  const ms = (performance.now() - t0) / (30 * 121);
  const [thr, hit, ko] = [0, 1, 2].map((i) => stats.reduce((a, s) => a + s[i], 0));
  assert.equal(ends, 1); assert.equal(saved.length, 1); assert(thr > 60, `zu wenig Würfe ${thr}`); assert(hit > 5);
  for (const [id, d] of dist) if (id !== me.id) assert(d.n > 60, 'Bot steht fest');
  m.removePlayer(me.id);
  console.log(mode.padEnd(5), diff.padEnd(7), `Würfe ${thr} Treffer ${hit} (${Math.round((hit / thr) * 100)}%) KOs ${ko}  ${ms.toFixed(3)} ms/Tick  ${(bytes / 121 / 1024).toFixed(1)} KB/s`);
}
{ // Stockender Browser darf einen gehaltenen Ball nicht werfen
  const m = new Match({ mode: 'ffa', diff: 'leicht', bots: 0, mins: 2 }, { send() {}, onStats() {} }), p = m.addPlayer({ name: 'T', color: 0, hat: 0 });
  m.input(p, 1, [[2, 0, 0, 0, 0], [2, 0, 0, 0, 0]]); for (let i = 0; i < 90; i++) m.tick();
  assert.equal(p.throws, 0); m.input(p, 3, [[0, 0, 0, 0, 0]]); m.tick(); m.tick(); assert.equal(p.throws, 1);
}
console.log('Alles in Ordnung');
