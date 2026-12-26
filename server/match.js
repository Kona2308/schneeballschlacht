import {
  DT, FREEZE_TIME, FIRE_R, MAX_BALLS, B_FIRE, B_JUMP, B_MAKE, WORLD, BALL_G, COLORS,
  heightAt, iceAt, freeSpot, newBody, packBody, stepBody, throwBall, stepBall, clearLine,
} from '../shared/game.js';

const BOT_NAMES = ['Flocke', 'Frosti', 'Eiszapfen-Edi', 'Wuschel', 'Lawinen-Lisi', 'Pulverpaul', 'Schneeeule', 'Zimtstern', 'Bibber-Bert', 'Glühwürmchen', 'Knirsch', 'Polar-Pia'];
const SKILL = {
  leicht: { err: 0.28, react: 2, turn: 2, charge: 0.35, lead: 0, rest: 6, dmg: 0.5 },
  mittel: { err: 0.19, react: 1.3, turn: 3, charge: 0.5, lead: 0.2, rest: 4, dmg: 0.7 },
  schwer: { err: 0.08, react: 0.6, turn: 5, charge: 0.7, lead: 0.7, rest: 1.6, dmg: 0.9 },
};
const END_TIME = 12;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;

export class Match {
  // send(player, message) verschickt; onStats(player, stats) speichert dauerhaft.
  constructor(cfg, { send, onStats }) {
    this.cfg = cfg; this.send = send; this.onStats = onStats;
    this.players = new Map(); this.balls = []; this.events = [];
    this.nextId = 1; this.nextBall = 1; this.ticks = 0;
    this.items = WORLD.items.map((i) => ({ ...i, wait: 0 }));
    this.phase = 'play'; this.left = cfg.mins * 60; this.scoreDirty = true; this.results = null;
  }
  get humans() { return [...this.players.values()].filter((p) => !p.bot); }

  addPlayer(info, bot = false) {
    const p = {
      id: this.nextId++, name: info.name, color: info.color, hat: info.hat, level: info.level || 1, bot, team: 0,
      b: newBody(), yaw: 0, pitch: 0, last: [0, 0, 0, 0, 0], queue: [], budget: 0, ack: 0, idle: 0, calm: 0,
      kos: 0, deaths: 0, hits: 0, throws: 0,
    };
    if (bot) p.ai = { target: 0, think: 0, goal: null, strafe: 1, stuck: 0, lx: 0, lz: 0, ex: 0, ey: 0, hold: 0, detour: 0, side: 1 };
    p.team = this.pickTeam(bot);
    this.players.set(p.id, p);
    this.spawn(p);
    if (!bot) this.syncBots();
    this.sendRoster();
    return p;
  }
  greet(p) {
    this.send(p, { t: 'hi', id: p.id, mode: this.cfg.mode, phase: this.phase, left: this.left, items: this.items.map((i) => (i.wait > 0 ? 0 : 1)), results: this.results });
    this.sendRoster();
  }
  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    if (!p.bot) { this.flush(p, false, false); if (this.humans.length) this.syncBots(); }
    this.sendRoster();
  }
  pickTeam(bot) {
    if (this.cfg.mode === 'coop') return bot ? 1 : 0;
    if (this.cfg.mode !== 'team') return 0;
    // Menschen werden zuerst untereinander ausgeglichen, Bots füllen das kleinere Team auf.
    const c = [0, 0];
    for (const p of this.players.values()) if (bot || !p.bot) c[p.team]++;
    return c[0] <= c[1] ? 0 : 1;
  }
  botGoal() {
    const h = this.humans.length;
    const want = this.cfg.fill ? this.cfg.fill - h : this.cfg.bots;
    return Math.max(this.cfg.mode === 'coop' ? 1 : 0, Math.min(want, 12 - h));
  }
  syncBots() {
    const want = this.botGoal();
    let bots = [...this.players.values()].filter((p) => p.bot);
    while (bots.length > want) {
      const c = this.teamCounts(), big = c[0] >= c[1] ? 0 : 1;
      const b = (this.cfg.mode === 'team' && bots.find((x) => x.team === big)) || bots[bots.length - 1];
      this.players.delete(b.id); bots = bots.filter((x) => x !== b);
    }
    if (this.cfg.mode === 'team') {
      for (const b of bots) {
        const c = this.teamCounts();
        if (Math.abs(c[0] - c[1]) > 1 && c[b.team] > c[1 - b.team]) { b.team = 1 - b.team; this.spawn(b); }
      }
    }
    while (bots.length < want) {
      const used = new Set([...this.players.values()].map((p) => p.name));
      const names = BOT_NAMES.filter((n) => !used.has(n));
      const name = names[Math.floor(Math.random() * names.length)] || 'Schneehase';
      bots.push(this.addPlayer({ name, color: Math.floor(Math.random() * COLORS.length), hat: Math.floor(Math.random() * 4), level: 1 }, true));
    }
  }
  teamCounts() { const c = [0, 0]; for (const p of this.players.values()) c[p.team]++; return c; }
  enemies(a, b) { return a !== b && (this.cfg.mode === 'ffa' || a.team !== b.team); }

  spawn(p) {
    let best = null, bs = -1;
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2, d = 16 + Math.random() * 24;
      let x = Math.cos(a) * d; const z = Math.sin(a) * d;
      if (this.cfg.mode !== 'ffa') x = (p.team ? 1 : -1) * Math.abs(x);
      if (!freeSpot(x, z, 1.2)) continue;
      let m = 60;
      for (const q of this.players.values()) if (q !== p && this.enemies(p, q)) m = Math.min(m, Math.hypot(q.b.x - x, q.b.z - z));
      if (m > bs) { bs = m; best = [x, z]; }
    }
    const [x, z] = best || [p.team ? 27 : -27, 0];
    p.b = Object.assign(newBody(), { x, z, y: heightAt(x, z), safe: 2 });
    p.yaw = Math.atan2(x, z); p.pitch = 0;
    p.calm = 0;
    this.events.push(['r', p.id, r3(p.yaw)]);
  }

  input(p, first, list) {
    for (let i = 0; i < list.length; i++) {
      const seq = first + i, a = list[i];
      if (!Array.isArray(a) || a.length !== 5 || !a.every(Number.isFinite) || seq <= p.ack) continue;
      if (p.queue.length && seq <= p.queue[p.queue.length - 1][0]) continue;
      const lim = (v, m) => Math.max(-m, Math.min(m, v));
      p.queue.push([seq, [a[0] & 7, lim(a[1], 1), lim(a[2], 1), wrap(a[3]), lim(a[4], 1.4)]]);
    }
    if (p.queue.length > 45) p.queue.splice(0, p.queue.length - 45);
  }

  tick() {
    this.ticks++;
    if (this.phase === 'end') {
      this.left -= DT;
      if (this.left <= 0) this.restart();
    } else {
      for (const p of this.players.values()) this.tickPlayer(p);
      this.tickBalls();
      this.tickItems();
      this.left -= DT;
      if (this.left <= 0) this.finish();
    }
    if (this.ticks % 2 === 0) this.snapshot();
  }

  tickPlayer(p) {
    if (p.bot) this.apply(p, this.think(p), 0);
    else {
      p.budget = Math.min(12, p.budget + 1);
      if (!p.queue.length) {
        // Browser stockt oder Leitung weg: Figur weiterrechnen, einen ausgeholten Ball aber nicht ungewollt werfen.
        if (++p.idle > 15) this.apply(p, [p.last[0] & B_FIRE, 0, 0, p.yaw, p.pitch], 0);
      } else {
        p.idle = 0;
        while (p.queue.length && p.budget >= 1) {
          const [seq, inp] = p.queue.shift();
          p.budget--; p.ack = seq;
          this.apply(p, inp, seq);
        }
      }
    }
    const b = p.b;
    if (b.frozen <= 0 && p.dead) { p.dead = false; this.spawn(p); return; }
    p.calm += DT;
    if (!p.dead && b.hp < 100) {
      const warm = WORLD.fires.some((f) => Math.hypot(f.x - b.x, f.z - b.z) < FIRE_R);
      b.hp = Math.min(100, b.hp + DT * (warm ? 22 : p.calm > 6 ? 5 : 0));
    }
  }
  apply(p, inp, seq) {
    p.last = inp; p.yaw = inp[3]; p.pitch = inp[4];
    const t = stepBody(p.b, inp);
    if (!t) return;
    p.throws++;
    const v = throwBall(p.b, t.yaw, t.pitch, t.power, t.giant);
    const ball = { id: this.nextBall++, own: p.id, team: p.team, r: t.giant ? 0.5 : 0.16, giant: t.giant, power: t.power, age: 0, ...v };
    this.balls.push(ball);
    this.events.push(['b', ball.id, p.id, seq, r3(v.x), r3(v.y), r3(v.z), r3(v.vx), r3(v.vy), r3(v.vz), t.giant ? 1 : 0]);
  }

  tickBalls() {
    this.balls = this.balls.filter((ball) => {
      const owner = this.players.get(ball.own);
      let victim = null, head = false;
      ball.age += DT;
      const done = stepBall(ball, DT, (b) => {
        for (const q of this.players.values()) {
          if (q.id === b.own || q.dead || !(this.cfg.mode === 'ffa' || q.team !== b.team)) continue;
          const cy = Math.max(q.b.y + 0.35, Math.min(q.b.y + 1.45, b.y));
          if ((b.x - q.b.x) ** 2 + (b.y - cy) ** 2 + (b.z - q.b.z) ** 2 < (0.48 + b.r) ** 2) { victim = q; head = b.y > q.b.y + 1.2; return true; }
        }
        return false;
      });
      if (!done && ball.age < 6) return true;
      let dmg = 0;
      if (victim) dmg = this.damage(victim, owner, ball, ball.giant ? 75 : (20 + 14 * ball.power) * (head ? 1.5 : 1), head);
      this.events.push(['h', ball.id, r2(ball.x), r2(ball.y), r2(ball.z), victim ? victim.id : 0, dmg, head ? 1 : 0, ball.giant ? 1 : 0, ball.own]);
      if (ball.giant) {
        for (const q of this.players.values()) {
          if (q === victim || q.dead || q.id === ball.own || !(this.cfg.mode === 'ffa' || q.team !== ball.team)) continue;
          const d = Math.hypot(q.b.x - ball.x, q.b.y + 0.9 - ball.y, q.b.z - ball.z);
          if (d < 3.5) {
            const n = this.damage(q, owner, ball, 45 * (1 - d / 5), false);
            this.events.push(['h', 0, r2(q.b.x), r2(q.b.y + 1), r2(q.b.z), q.id, n, 0, 0, ball.own]);
          }
        }
      }
      return false;
    });
  }
  damage(v, owner, ball, amount, head) {
    if (v.b.safe > 0) return 0;
    if (owner?.bot) amount *= (SKILL[this.cfg.diff] || SKILL.mittel).dmg;
    amount = Math.round(amount);
    v.b.hp -= amount; v.calm = 0;
    const l = Math.hypot(ball.vx, ball.vz) || 1, k = ball.giant ? 9 : 3.2;
    v.b.vx += (ball.vx / l) * k; v.b.vz += (ball.vz / l) * k;
    if (owner) { owner.hits++; this.scoreDirty = true; }
    if (v.b.hp <= 0) {
      v.b.hp = 0; v.dead = true; v.b.frozen = FREEZE_TIME; v.b.vx = v.b.vz = 0; v.deaths++;
      if (owner) owner.kos++;
      this.scoreDirty = true;
      this.events.push(['k', ball.own, v.id, head ? 1 : 0, ball.giant ? 1 : 0]);
    }
    return amount;
  }

  tickItems() {
    this.items.forEach((it, i) => {
      if (it.wait > 0) { it.wait -= DT; if (it.wait <= 0) this.events.push(['i', i, 1, 0]); return; }
      for (const p of this.players.values()) {
        const b = p.b;
        if (p.dead || Math.hypot(b.x - it.x, b.z - it.z) > 1.2) continue;
        if (it.kind === 'cocoa' && b.hp >= 100) continue;
        if (it.kind === 'sack' && b.balls >= MAX_BALLS) continue;
        if (it.kind === 'giant' && b.giant) continue;
        if (it.kind === 'cocoa') b.hp = Math.min(100, b.hp + 60);
        if (it.kind === 'sack') b.balls = MAX_BALLS;
        if (it.kind === 'giant') { b.giant = 1; b.balls = Math.max(1, b.balls); }
        if (it.kind === 'boots') b.fast = 9;
        it.wait = it.kind === 'giant' ? 28 : 18;
        this.events.push(['i', i, 0, p.id]);
        break;
      }
    });
  }

  ranking() {
    return [...this.players.values()].sort((a, b) => b.kos - a.kos || b.hits - a.hits || a.deaths - b.deaths);
  }
  finish() {
    this.phase = 'end'; this.left = END_TIME; this.balls = [];
    const rank = this.ranking(), score = [0, 0];
    for (const p of rank) score[p.team] += p.kos;
    const teams = this.cfg.mode !== 'ffa';
    const winTeam = !teams || score[0] === score[1] ? -1 : score[0] > score[1] ? 0 : 1;
    const top = rank[0];
    const won = (p) => (teams ? p.team === winTeam : p === top && p.kos > 0);
    this.results = {
      winTeam, score,
      list: rank.map((p) => ({ id: p.id, name: p.name, team: p.team, bot: p.bot, kos: p.kos, deaths: p.deaths, hits: p.hits, throws: p.throws, won: won(p), xp: p.bot ? 0 : this.xp(p, won(p), true) })),
    };
    for (const p of rank) if (!p.bot) this.flush(p, won(p), true);
    this.broadcast({ t: 'end', left: this.left, results: this.results });
  }
  xp(p, win, finished) { return p.hits * 5 + p.kos * 20 + (win ? 50 : 0) + (finished && p.throws ? 10 : 0); }
  flush(p, win, finished) {
    if (p.flushed || (!p.throws && !p.deaths)) return;
    p.flushed = true;
    this.onStats(p, { hits: p.hits, throws: p.throws, kos: p.kos, deaths: p.deaths, wins: win ? 1 : 0, games: finished ? 1 : 0, xp: this.xp(p, win, finished) });
  }
  restart() {
    this.phase = 'play'; this.left = this.cfg.mins * 60; this.results = null; this.scoreDirty = true;
    for (const it of this.items) it.wait = 0;
    for (const p of this.players.values()) {
      p.kos = p.deaths = p.hits = p.throws = 0; p.flushed = false; p.dead = false; p.queue.length = 0;
    }
    for (const p of this.players.values()) this.spawn(p);
    this.sendRoster();
    this.broadcast({ t: 'start', left: this.left });
  }

  broadcast(m) { const s = JSON.stringify(m); for (const p of this.players.values()) if (!p.bot) this.send(p, s); }
  sendRoster() {
    this.scoreDirty = true;
    this.broadcast({ t: 'who', list: [...this.players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color, hat: p.hat, team: p.team, bot: p.bot, level: p.level })) });
  }
  snapshot() {
    const list = [];
    for (const p of this.players.values()) {
      const b = p.b, moving = (p.last[0] & B_MAKE) && b.make > 0;
      const f = (b.on ? 1 : 0) | (moving ? 2 : 0) | (b.charge > 0 ? 4 : 0) | (p.dead ? 8 : 0) | (b.safe > 0 ? 16 : 0) | (b.giant ? 32 : 0) | (b.fast > 0 ? 64 : 0);
      list.push([p.id, r2(b.x), r2(b.y), r2(b.z), r2(p.yaw), r2(p.pitch), f, Math.ceil(b.hp)]);
    }
    const base = { t: 's', T: Math.round(this.ticks * DT * 1000), l: r2(this.left), p: list };
    if (this.events.length) base.e = this.events;
    if (this.scoreDirty) { base.sc = [...this.players.values()].map((p) => [p.id, p.kos, p.deaths, p.hits]); this.scoreDirty = false; }
    this.events = [];
    const head = JSON.stringify(base).slice(0, -1);
    for (const p of this.players.values()) if (!p.bot) this.send(p, `${head},"k":${p.ack},"me":${JSON.stringify(packBody(p.b))}}`);
  }

  // ---------- Bots ----------
  think(p) {
    const b = p.b, ai = p.ai, sk = SKILL[this.cfg.diff] || SKILL.mittel;
    if (p.dead) return [0, 0, 0, p.yaw, p.pitch];
    ai.think -= DT; ai.detour -= DT;
    if (ai.think <= 0) {
      ai.think = 0.35 + Math.random() * 0.3;
      let best = null, bs = Infinity;
      for (const q of this.players.values()) {
        if (!this.enemies(p, q) || q.dead) continue;
        const d = Math.hypot(q.b.x - b.x, q.b.z - b.z);
        const see = d < 38 && clearLine(b.x, b.y + 1.5, b.z, q.b.x, q.b.y + 1.1, q.b.z);
        const s = d + (see ? 0 : 25) + (q.id === ai.target ? -4 : 0);
        if (s < bs) { bs = s; best = q; ai.see = see; }
      }
      if (best && best.id !== ai.target) { ai.target = best.id; ai.react = sk.react * (0.7 + Math.random() * 0.6); }
      if (!best) ai.target = 0;
      if (Math.random() < 0.3) ai.strafe = Math.random() < 0.5 ? -1 : 1;
      ai.ex = (Math.random() - 0.5) * 2 * sk.err; ai.ey = (Math.random() - 0.5) * 1.4 * sk.err;
      ai.jump = Math.random() < 0.07;
      // Ziel wählen: Wärme bei wenig Leben, sonst Gegenstand in der Nähe, sonst Gegner
      ai.goal = null;
      if (b.hp < 45) {
        const spots = this.items.filter((i) => i.kind === 'cocoa' && i.wait <= 0).concat(WORLD.fires.map((f) => ({ x: f.x + 1.8, z: f.z })));
        spots.sort((u, v) => Math.hypot(u.x - b.x, u.z - b.z) - Math.hypot(v.x - b.x, v.z - b.z));
        if (Math.hypot(spots[0].x - b.x, spots[0].z - b.z) < 32) ai.goal = spots[0];
      }
      if (!ai.goal) {
        const it = this.items.find((i) => i.wait <= 0 && Math.hypot(i.x - b.x, i.z - b.z) < 13 && !(i.kind === 'cocoa' && b.hp > 70) && !(i.kind === 'sack' && b.balls > 3) && !(i.kind === 'giant' && b.giant));
        if (it) ai.goal = it;
      }
      const moved = Math.hypot(b.x - ai.lx, b.z - ai.lz);
      if (ai.want && moved < 0.4) { if (++ai.stuck > 1) { ai.detour = 0.9; ai.side = Math.random() < 0.5 ? -1 : 1; ai.jump = true; ai.stuck = 0; } } else ai.stuck = 0;
      ai.lx = b.x; ai.lz = b.z;
    }
    ai.react = Math.max(0, (ai.react || 0) - DT);
    const q = this.players.get(ai.target), alive = q && !q.dead;
    let bits = 0, yaw = p.yaw, pitch = p.pitch, dist = 99, wx = 0, wz = 0;
    if (alive) {
      dist = Math.hypot(q.b.x - b.x, q.b.z - b.z);
      const power = Math.max(0.2, Math.min(1, sk.charge * 0.6 + dist / 40));
      const a = this.aim(p, q, power);
      const step = sk.turn * DT;
      yaw = wrap(p.yaw + Math.max(-step, Math.min(step, wrap(a.yaw + ai.ex - p.yaw))));
      pitch = p.pitch + Math.max(-step, Math.min(step, a.pitch + ai.ey - p.pitch));
      const ready = ai.see && dist < 34 && b.balls > 0 && ai.react <= 0 && q.b.safe < 0.6;
      const onAim = Math.abs(wrap(a.yaw + ai.ex - yaw)) < 0.03;
      if (b.charge > 0) { if (!(b.charge >= power && onAim) && ai.see) bits |= B_FIRE; }
      else if (ready && b.cool <= 0 && ai.hold <= 0) { bits |= B_FIRE; ai.hold = sk.rest * (0.7 + Math.random() * 0.6); }
    } else if (b.charge > 0) bits |= B_FIRE;
    ai.hold = Math.max(0, ai.hold - DT);
    const ice = iceAt(b.x, b.z);
    const low = b.balls === 0 || (b.balls < 4 && !(alive && ai.see && dist < 30)) || b.make > 0;
    if (!(bits & B_FIRE) && b.charge <= 0 && low && b.balls < MAX_BALLS) { if (!ice) bits |= B_MAKE; else { wx = b.x; wz = b.z; } }
    if (!wx && !wz) {
      if (ai.goal) { wx = ai.goal.x - b.x; wz = ai.goal.z - b.z; }
      else if (alive) {
        const dx = (q.b.x - b.x) / dist, dz = (q.b.z - b.z) / dist;
        const f = !ai.see || dist > 17 ? 1 : dist < 8 ? -0.8 : 0.1, s = ai.see ? 0.9 * ai.strafe : 0;
        wx = dx * f - dz * s; wz = dz * f + dx * s;
      } else { wx = -b.x + Math.sin(this.ticks / 90 + p.id) * 15; wz = -b.z + Math.cos(this.ticks / 90 + p.id) * 15; }
    }
    let l = Math.hypot(wx, wz);
    ai.want = l > 0.3 && !(bits & B_MAKE);
    if (l > 0.3) {
      wx /= l; wz /= l;
      if (ai.detour > 0) { const t = wx; wx = wx * 0.25 - wz * ai.side; wz = wz * 0.25 + t * ai.side; }
      else {
        const free = (a) => { const c = Math.cos(a), s = Math.sin(a), x = wx * c - wz * s, z = wx * s + wz * c; return freeSpot(b.x + x * 0.9, b.z + z * 0.9, 0.5) && freeSpot(b.x + x * 2, b.z + z * 2, 0.5) ? [x, z] : null; };
        const d = free(0) || free(0.6 * ai.side) || free(-0.6 * ai.side) || free(1.2 * ai.side) || free(-1.2 * ai.side) || free(1.9 * ai.side);
        if (d) [wx, wz] = d;
      }
    } else { wx = wz = 0; }
    if (!alive && l > 0.3) yaw = wrap(p.yaw + Math.max(-0.1, Math.min(0.1, wrap(Math.atan2(-wx, -wz) - p.yaw))));
    if (ai.jump && b.on && !(bits & B_MAKE)) { bits |= B_JUMP; ai.jump = false; }
    const s = Math.sin(yaw), c = Math.cos(yaw);
    return [bits, c * wx - s * wz, -s * wx - c * wz, yaw, Math.max(-1.3, Math.min(1.3, pitch))];
  }
  aim(p, q, power) {
    let yaw = Math.atan2(p.b.x - q.b.x, p.b.z - q.b.z), pitch = 0;
    const { lead } = SKILL[this.cfg.diff] || SKILL.mittel;
    for (let i = 0; i < 4; i++) {
      const v = throwBall(p.b, yaw, pitch, power, p.b.giant), sp = Math.hypot(v.vx, v.vy, v.vz);
      let tx = q.b.x, tz = q.b.z, d = Math.hypot(tx - v.x, tz - v.z);
      const t = d / (sp * 0.95);
      tx += q.b.vx * t * lead; tz += q.b.vz * t * lead; d = Math.max(0.5, Math.hypot(tx - v.x, tz - v.z));
      const y = q.b.y + 1.05 - v.y, disc = sp ** 4 - BALL_G * (BALL_G * d * d + 2 * y * sp * sp);
      const el = disc > 0 ? Math.atan((sp * sp - Math.sqrt(disc)) / (BALL_G * d)) : 0.7;
      yaw = wrap(yaw + wrap(Math.atan2(v.x - tx, v.z - tz) - Math.atan2(-v.vx, -v.vz)));
      pitch = Math.max(-1.3, Math.min(1.3, pitch + el - Math.asin(v.vy / sp)));
    }
    return { yaw, pitch };
  }
}
