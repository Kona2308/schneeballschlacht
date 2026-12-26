// Gegen einen laufenden Server: node test/online.test.mjs [http://localhost:8787]
import assert from 'node:assert/strict';
const base = process.argv[2] || 'http://localhost:8787', wait = (ms) => new Promise((r) => setTimeout(r, ms));
const post = async (p, b) => { const r = await fetch(base + p, { method: 'POST', body: JSON.stringify(b) }); return [r.status, await r.json()]; };
const long = process.argv.includes('--runde');
function join(code, token) {
  return new Promise((ok, bad) => {
    const ws = new WebSocket(`${base.replace('http', 'ws')}/ws/${code}`), c = { ws, snaps: 0, types: {}, events: {}, last: null, who: [] };
    const t = setTimeout(() => bad(new Error('Beitritt dauert zu lange')), 10000);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'join', token }));
    ws.onmessage = (e) => { const m = JSON.parse(e.data); c.types[m.t] = m; if (m.t === 'who') c.who = m.list; if (m.t === 'hi') { c.id = m.id; clearTimeout(t); ok(c); } if (m.t === 'no') { clearTimeout(t); c.no = m.why; ok(c); } if (m.t === 's') { c.snaps++; c.last = m; for (const x of m.e || []) (c.events[x[0]] ||= []).push(x); } };
    ws.onerror = () => { clearTimeout(t); bad(new Error('WebSocket-Fehler')); };
  });
}
const A = crypto.randomUUID(), B = crypto.randomUUID();
const [s1, pa] = await post('/api/profile', { token: A, save: { name: '  Test<b>Anna ', color: 2, hat: 4 } });
assert.equal(s1, 200); assert.equal(pa.name, 'TestbAnna'); assert.equal(pa.hat, 0, 'Krone darf erst ab Level 8'); assert(!('id' in pa));
assert.equal((await post('/api/profile', { token: 'x' }))[0], 400); await post('/api/profile', { token: B, save: { name: 'TestBen', color: 1, hat: 1 } });
assert.equal((await fetch(`${base}/api/rooms/ZZZZZ`)).status, 404); assert.equal((await fetch(`${base}/api/gibtsnicht`)).status, 404);
const [, { code }] = await post('/api/rooms', { mode: 'coop', bots: 3, diff: 'schwer', mins: 2 }); assert.match(code, /^[A-Z2-9]{5}$/);
assert((await join('ZZZZZ', A)).no);
const a = await join(code, A), b = await join(code, B); await wait(400);
assert.equal(a.who.length, 5); assert.equal(a.who.filter((p) => p.bot && p.team === 1).length, 3); assert(a.who.find((p) => p.name === 'TestBen'));
let seq = 0; const t0 = Date.now(), s0 = a.snaps;
const until = long ? 137000 : 14000;
while (Date.now() - t0 < until) {
  const arr = []; for (let i = 0; i < 2; i++) { const k = ++seq % 70; arr.push([k < 24 ? 1 : k < 45 ? 2 : 0, 0.3, 0.2, seq / 60, 0.05]); }
  for (const c of [a, b]) c.ws.send(JSON.stringify({ t: 'i', s: seq - 1, a: arr })); a.ws.send('kaputt'); a.ws.send(JSON.stringify({ t: 'i', s: 'x', a: null })); await wait(66);
}
const rate = (a.snaps - s0) / ((Date.now() - t0) / 1000); assert(rate > 12 && rate < 17, `Bildrate vom Server ${rate}`);
assert(seq - a.last.k < 25, `Rückstand ${seq - a.last.k}`); assert(a.events.b.some((e) => e[2] === a.id), 'eigene Würfe'); assert(b.events.b.some((e) => e[2] === a.id), 'Ben sieht Annas Würfe');
if (long) assert(a.types.end && a.types.start, 'Runde endet und startet neu');
b.ws.close(); await wait(700); assert(!a.who.some((p) => p.name === 'TestBen')); a.ws.close(); await wait(900);
const [, after] = await post('/api/profile', { token: A }); assert(after.throws > 0, 'Statistik in SQLite'); if (long) assert.equal(after.games, 1);
const [, q1] = await post('/api/quick', {}), qa = await join(q1.code, A); await wait(500); const [, q2] = await post('/api/quick', {}); assert.equal(q1.code, q2.code, 'Schnellspiel führt zusammen'); assert.equal(qa.who.length, 7); qa.ws.close();
console.log(`Online-Test in Ordnung (${rate.toFixed(1)} Bilder/s, Würfe gespeichert: ${after.throws}, Runden: ${after.games})`); process.exit(0);
