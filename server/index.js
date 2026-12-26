import { DurableObject } from 'cloudflare:workers';
import { Match } from './match.js';
import { DT, COLORS, HATS, MODES, levelOf } from '../shared/game.js';

const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const CODE = /^[A-HJ-NP-Z2-9]{5}$/;
const newCode = () => [...crypto.getRandomValues(new Uint8Array(5))].map((b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b & 31]).join('');
const pick = (v, list, def) => (list.includes(v) ? v : def);
const int = (v, max) => (Number.isInteger(v) && v >= 0 && v < max ? v : 0);
const cleanName = (s) => String(s ?? '').normalize('NFC').replace(/[^\p{L}\p{N} _.\-!]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);

// Der geheime Schlüssel bleibt im Browser; gespeichert wird nur sein Hash.
async function keyOf(token) {
  if (typeof token !== 'string' || !/^[0-9a-f-]{36}$/.test(token)) return null;
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const statsOf = (env) => env.STATS.get(env.STATS.idFromName('global'));
const roomOf = (env, code) => env.ROOM.get(env.ROOM.idFromName(code));

async function createRoom(env, cfg) {
  for (let i = 0; i < 5; i++) {
    const code = newCode();
    if (await roomOf(env, code).create({ ...cfg, code })) return code;
  }
  throw new Error('Kein freier Raumcode');
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), path = url.pathname;
    try {
      const ws = path.match(/^\/ws\/([^/]+)$/);
      if (ws) {
        if (!CODE.test(ws[1])) return json({ error: 'Ungültiger Code' }, 400);
        if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return json({ error: 'WebSocket erwartet' }, 426);
        const origin = req.headers.get('origin');
        if (origin && new URL(origin).host !== url.host) return json({ error: 'Fremde Herkunft' }, 403);
        return roomOf(env, ws[1]).fetch(req);
      }
      if (path === '/api/top' && req.method === 'GET') return json(await statsOf(env).top());
      const room = path.match(/^\/api\/rooms\/([^/]+)$/);
      if (room && req.method === 'GET') {
        const info = CODE.test(room[1]) ? await roomOf(env, room[1]).info() : null;
        return info ? json(info) : json({ error: 'Diesen Raum gibt es nicht.' }, 404);
      }
      if (req.method === 'POST' && path.startsWith('/api/')) {
        if (Number(req.headers.get('content-length')) > 2000) return json({ error: 'Zu groß' }, 413);
        let body;
        try { body = await req.json(); } catch { return json({ error: 'Ungültige Anfrage' }, 400); }
        if (!body || typeof body !== 'object') return json({ error: 'Ungültige Anfrage' }, 400);
        if (path === '/api/rooms') {
          const mode = pick(body.mode, Object.keys(MODES), 'ffa');
          const bots = pick(body.bots, [0, 1, 3, 5, 7, 9], 5);
          const code = await createRoom(env, { mode, bots: mode === 'coop' ? Math.max(1, bots) : bots, diff: pick(body.diff, ['leicht', 'mittel', 'schwer'], 'mittel'), mins: pick(body.mins, [2, 4, 6, 10], 4) });
          return json({ code });
        }
        if (path === '/api/quick') {
          const code = (await statsOf(env).findRoom()) || (await createRoom(env, { mode: 'ffa', bots: 0, fill: 7, diff: 'mittel', mins: 4, open: true }));
          return json({ code });
        }
        if (path === '/api/profile') {
          const key = await keyOf(body.token);
          if (!key) return json({ error: 'Ungültiger Schlüssel' }, 400);
          return json(await statsOf(env).profile(key, body.save && typeof body.save === 'object' ? body.save : null));
        }
      }
      return json({ error: 'Nicht gefunden' }, 404);
    } catch (e) {
      console.error(path, e?.stack || e);
      return json({ error: 'Der Server hatte einen Aussetzer. Bitte gleich nochmal versuchen.' }, 500);
    }
  },
};

// Dauerhafte Daten: Profile, Bestenliste und offene Räume in SQLite.
export class Stats extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS players(
      id TEXT PRIMARY KEY, name TEXT NOT NULL, color INTEGER NOT NULL DEFAULT 0, hat INTEGER NOT NULL DEFAULT 0,
      xp INTEGER NOT NULL DEFAULT 0, hits INTEGER NOT NULL DEFAULT 0, throws INTEGER NOT NULL DEFAULT 0, kos INTEGER NOT NULL DEFAULT 0,
      deaths INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0, seen INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS players_xp ON players(xp DESC);
      CREATE TABLE IF NOT EXISTS open_rooms(code TEXT PRIMARY KEY, humans INTEGER NOT NULL, seen INTEGER NOT NULL);`);
  }
  get(key) { return this.sql.exec('SELECT * FROM players WHERE id=?', key).toArray()[0]; }
  profile(key, save) {
    let p = this.get(key);
    if (save) {
      const name = cleanName(save.name) || p?.name || 'Schneehase', color = int(save.color, COLORS.length);
      let hat = int(save.hat, HATS.length);
      if (HATS[hat].level > levelOf(p?.xp || 0)) hat = p?.hat || 0;
      this.sql.exec('INSERT INTO players(id,name,color,hat,seen) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,color=excluded.color,hat=excluded.hat,seen=excluded.seen', key, name, color, hat, Date.now());
      p = this.get(key);
    }
    if (!p) return { isNew: true, name: '', color: 0, hat: 0, xp: 0, hits: 0, throws: 0, kos: 0, deaths: 0, wins: 0, games: 0, level: 1 };
    const { id, seen, ...pub } = p;
    return { ...pub, level: levelOf(p.xp) };
  }
  record(key, s) {
    this.sql.exec('UPDATE players SET xp=xp+?,hits=hits+?,throws=throws+?,kos=kos+?,deaths=deaths+?,wins=wins+?,games=games+?,seen=? WHERE id=?',
      s.xp, s.hits, s.throws, s.kos, s.deaths, s.wins, s.games, Date.now(), key);
    return levelOf(this.get(key)?.xp || 0);
  }
  top() {
    return this.sql.exec('SELECT name,xp,kos,wins,hits,throws FROM players WHERE xp>0 ORDER BY xp DESC, kos DESC LIMIT 20').toArray().map((p) => ({ ...p, level: levelOf(p.xp) }));
  }
  setRoom(code, humans) {
    if (!humans) this.sql.exec('DELETE FROM open_rooms WHERE code=?', code);
    else this.sql.exec('INSERT OR REPLACE INTO open_rooms VALUES(?,?,?)', code, humans, Date.now());
  }
  findRoom() {
    this.sql.exec('DELETE FROM open_rooms WHERE seen<?', Date.now() - 100000);
    return this.sql.exec('SELECT code FROM open_rooms WHERE humans<8 ORDER BY humans DESC LIMIT 1').toArray()[0]?.code || null;
  }
}

const KEEP = 7 * 24 * 3600 * 1000;
export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS config(id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL)');
    const row = this.sql.exec('SELECT data FROM config').toArray()[0];
    this.cfg = row ? JSON.parse(row.data) : null;
    this.clients = new Map(); this.match = null; this.timer = null;
  }
  async create(cfg) {
    if (this.cfg) return false;
    this.cfg = cfg;
    this.sql.exec('INSERT INTO config VALUES(1,?)', JSON.stringify(cfg));
    await this.ctx.storage.setAlarm(Date.now() + KEEP);
    return true;
  }
  async alarm() {
    // Räume, die eine Woche niemand benutzt hat, löschen sich selbst.
    if (this.clients.size) { await this.ctx.storage.setAlarm(Date.now() + KEEP); return; }
    this.cfg = null;
    await this.ctx.storage.deleteAll();
    this.sql.exec('CREATE TABLE IF NOT EXISTS config(id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL)');
  }
  info() {
    if (!this.cfg) return null;
    const { mode, bots, diff, mins, fill } = this.cfg;
    return { mode, bots, diff, mins, fill: fill || 0, humans: this.match?.humans.length || 0 };
  }
  async fetch() {
    const { 0: client, 1: ws } = new WebSocketPair();
    ws.accept();
    if (!this.cfg) { ws.send(JSON.stringify({ t: 'no', why: 'Diesen Raum gibt es nicht mehr.' })); ws.close(4004, 'weg'); }
    else if (this.clients.size >= 10) { ws.send(JSON.stringify({ t: 'no', why: 'Der Raum ist voll (10 Spieler).' })); ws.close(4003, 'voll'); }
    else {
      const c = { ws, player: null, key: null, seen: Date.now(), active: Date.now(), joining: false };
      this.clients.set(ws, c);
      ws.addEventListener('message', (e) => this.onMessage(c, e.data).catch((err) => { console.error('msg', err?.stack || err); this.drop(c); }));
      ws.addEventListener('close', () => this.drop(c));
      ws.addEventListener('error', () => this.drop(c));
      this.start();
    }
    return new Response(null, { status: 101, webSocket: client });
  }
  start() {
    if (this.timer) return;
    let last = Date.now(), acc = 0;
    this.timer = setInterval(() => {
      const now = Date.now();
      acc = Math.min(0.25, acc + (now - last) / 1000); last = now;
      try { while (acc >= DT) { acc -= DT; this.match?.tick(); } } catch (e) { console.error('tick', e?.stack || e); this.match = null; for (const c of [...this.clients.values()]) this.drop(c, 1011); }
      if (now - (this.checked || 0) > 5000) {
        this.checked = now;
        for (const c of [...this.clients.values()]) {
          if (now - c.seen > 75000 || (!c.player && now - c.seen > 15000)) this.drop(c);
          else if (now - c.active > 240000) { this.send(c.ws, { t: 'no', why: 'Du warst vier Minuten inaktiv und hast den Raum verlassen.' }); this.drop(c, 4001); }
        }
        if (now - (this.announced || 0) > 45000) this.announce();
      }
    }, 1000 / 30);
  }
  send(ws, m) { try { ws.send(typeof m === 'string' ? m : JSON.stringify(m)); } catch { /* Verbindung schließt gerade */ } }
  announce() {
    this.announced = Date.now();
    if (this.cfg?.open) this.ctx.waitUntil(statsOf(this.env).setRoom(this.cfg.code, this.match?.humans.length || 0).catch((e) => console.error('announce', e)));
  }
  async onMessage(c, raw) {
    if (typeof raw !== 'string' || raw.length > 4000) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    c.seen = Date.now();
    if (m.t === 'ping') return this.send(c.ws, { t: 'pong', c: Number(m.c) || 0 });
    if (m.t === 'i' && c.player && this.match) {
      if (!Number.isSafeInteger(m.s) || !Array.isArray(m.a) || m.a.length > 30) return;
      const a = m.a[0];
      if (Array.isArray(a)) { const sig = a.join(); if (sig !== c.sig) { c.sig = sig; c.active = c.seen; } }
      return this.match.input(c.player, m.s, m.a);
    }
    if (m.t === 'join' && !c.player && !c.joining) {
      c.joining = true;
      c.key = await keyOf(m.token);
      if (!c.key) return this.drop(c, 4000);
      let prof = await statsOf(this.env).profile(c.key, null);
      if (prof.isNew) prof = await statsOf(this.env).profile(c.key, { name: m.name, color: m.color, hat: m.hat });
      if (!this.clients.has(c.ws)) return;
      if (!this.match) {
        this.match = new Match(this.cfg, {
          send: (p, msg) => { if (p.ws) this.send(p.ws, msg); },
          onStats: (p, s) => {
            const ws = p.ws;
            this.ctx.waitUntil(statsOf(this.env).record(p.key, s).then((level) => { p.level = level; this.send(ws, { t: 'saved', level }); }).catch((e) => console.error('record', e)));
          },
        });
      }
      const p = this.match.addPlayer({ ...prof, ws: c.ws });
      p.ws = c.ws; p.key = c.key; c.player = p;
      this.match.greet(p);
      this.announce();
    }
  }
  drop(c, code) {
    if (!this.clients.delete(c.ws)) return;
    try { c.ws.close(code || 1000, 'ende'); } catch { /* schon zu */ }
    if (c.player) this.match?.removePlayer(c.player.id);
    if (c.player) this.announce();
    if (!this.clients.size) {
      clearInterval(this.timer); this.timer = null; this.match = null;
      if (this.cfg) this.ctx.waitUntil(this.ctx.storage.setAlarm(Date.now() + KEEP));
    }
  }
}
