import * as THREE from 'three';
import { createWorld } from './world.js';
import { Character } from './character.js';
import { createFx } from './fx.js';
import { sound, unlock, setVolume } from './audio.js';
import {
  DT, COLORS, HATS, MODES, TEAM_COLORS, ITEM_NAMES, MAX_BALLS, B_MAKE, B_FIRE, B_JUMP, CAM, WORLD,
  heightAt, iceAt, newBody, unpackBody, stepBody, throwBall, lookDir, hitObstacle, xpForLevel,
} from '../shared/game.js';

const $ = (id) => document.getElementById(id);
const store = { get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* privater Modus */ } } };
let token = store.get('sb_token'); if (!token) { token = crypto.randomUUID(); store.set('sb_token', token); }
const show = (id, on) => { $(id).hidden = !on; };
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const mix = (a, b, t) => a + (b - a) * t;

let world;
try { world = createWorld($('view')); } catch (e) {
  console.error(e); show('wait', true); $('waitText').textContent = 'Dein Browser kann keine 3D-Grafik anzeigen. Schalte die Hardwarebeschleunigung ein oder nimm einen anderen Browser.'; throw e;
}
const { scene, camera } = world, fx = createFx(scene, world.smokes);
const touch = matchMedia('(pointer:coarse)').matches; if (touch) document.body.classList.add('touch');
let toastT; function toast(t) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 2600); }

async function api(path, body) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 12000);
  try {
    const r = await fetch(path, { signal: c.signal, ...(body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    const d = await r.json().catch(() => null);
    if (!r.ok || !d) throw Object.assign(new Error(d?.error || 'Der Server antwortet gerade nicht. Versuch es gleich nochmal.'), { shown: true });
    return d;
  } catch (e) { if (e.shown) throw e; throw new Error('Keine Verbindung zum Server. Prüf dein Internet und versuch es nochmal.'); } finally { clearTimeout(t); }
}

// ---------- Profil und Menü ----------
let prof = { name: '', color: 0, hat: 0, xp: 0, level: 1 }, hero = null, mode = 'menu';
const heroPos = { x: -24.2, z: 16.8 };
function drawHero() { hero?.dispose(); hero = null; if (mode === 'menu') { hero = new Character(scene, { id: 0, color: prof.color, hat: prof.hat }); } }
function drawProfile() {
  [...$('colors').children].forEach((b, i) => { b.setAttribute('aria-checked', i === prof.color); b.tabIndex = i === prof.color ? 0 : -1; });
  const h = HATS[prof.hat]; $('hatName').textContent = h.level > prof.level ? `${h.name} (ab Level ${h.level})` : h.name;
  $('lvl').textContent = `Level ${prof.level}`; const a = xpForLevel(prof.level), b = xpForLevel(prof.level + 1);
  $('xpbar').style.transform = `scaleX(${(prof.xp - a) / (b - a)})`; $('xptext').textContent = `noch ${b - prof.xp} XP`;
}
COLORS.forEach((c, i) => {
  const b = el('button'); b.type = 'button'; b.style.background = c; b.setAttribute('role', 'radio'); b.setAttribute('aria-label', ['Rot', 'Blau', 'Gelb', 'Grün', 'Lila', 'Rosa', 'Türkis', 'Dunkelblau'][i]);
  const set = (k) => { prof.color = k; drawProfile(); drawHero(); $('colors').children[k].focus(); };
  b.onclick = () => set(i);
  b.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); set((i + d + COLORS.length) % COLORS.length); } };
  $('colors').append(b);
});
const turnHat = (d) => { prof.hat = (prof.hat + d + HATS.length) % HATS.length; drawProfile(); drawHero(); };
$('hatPrev').onclick = () => turnHat(-1); $('hatNext').onclick = () => turnHat(1);
$('name').oninput = (e) => { prof.name = e.target.value; store.set('sb_name', prof.name); };
async function loadProfile() {
  try {
    const p = await api('/api/profile', { token }); const typed = $('name').value;
    if (p.isNew) { prof = { ...p, color: Math.floor(Math.random() * COLORS.length), name: typed }; } else prof = { ...p, name: typed || p.name };
    $('name').value = prof.name; drawProfile(); drawHero();
  } catch (e) { menuError(e.message); }
}
async function saveProfile() {
  let hat = prof.hat; if (HATS[hat].level > prof.level) hat = 0;
  if (!prof.name.trim()) prof.name = `Schneehase ${10 + Math.floor(Math.random() * 90)}`;
  prof = await api('/api/profile', { token, save: { name: prof.name, color: prof.color, hat } }); $('name').value = prof.name; store.set('sb_name', prof.name);
}
function menuError(t) { $('menuError').textContent = t || ''; show('menuError', !!t); }
function page(id) { for (const p of ['home', 'create', 'top', 'help']) show(p, p === id); $('menu').scrollTop = 0; }
document.querySelectorAll('.back').forEach((b) => { b.onclick = () => page('home'); });
$('helpBtn').onclick = () => page('help'); $('own').onclick = () => page('create');
$('topBtn').onclick = async () => {
  page('top'); const box = $('topList'); box.replaceChildren(el('p', 'Wird geladen …', 'lead'));
  try {
    const list = await api('/api/top');
    if (!list.length) { box.replaceChildren(el('p', 'Noch hat niemand Punkte. Spiel eine Runde und hol dir Platz 1.', 'lead')); return; }
    box.replaceChildren(table(['', 'Name', 'Level', 'K.o.', 'Siege', 'XP'], list.map((p, i) => ({ cells: [i + 1, p.name, p.level, p.kos, p.wins, p.xp] }))));
  } catch (e) { box.replaceChildren(el('p', e.message, 'lead')); }
};
function table(head, rows) {
  const t = el('table'), h = el('tr'); head.forEach((x) => h.append(el('th', x))); t.append(h);
  for (const r of rows) { const tr = el('tr', null, r.me ? 'me' : ''); r.cells.forEach((c, i) => { const td = el('td', c); if (i === 1 && r.dot) { const d = el('span', null, 'dot'); d.style.background = r.dot; td.prepend(d); } tr.append(td); }); t.append(tr); }
  return t;
}
const opts = { mode: 'ffa', bots: 5, diff: 'mittel', mins: 4, quality: store.get('sb_quality', touch ? 'mittel' : 'hoch') };
function segment(key, list, on) {
  const s = el('div', null, 'seg');
  const draw = () => [...s.children].forEach((b, i) => b.setAttribute('aria-pressed', list[i][0] === opts[key]));
  for (const [v, t] of list) { const b = el('button', t); b.type = 'button'; b.onclick = () => { opts[key] = v; draw(); on?.(v); }; s.append(b); }
  document.querySelector(`[data-opt=${key}]`).append(s); draw(); return draw;
}
segment('mode', Object.entries(MODES)); segment('bots', [0, 1, 3, 5, 7, 9].map((n) => [n, n || 'Keine']));
segment('diff', [['leicht', 'Leicht'], ['mittel', 'Mittel'], ['schwer', 'Schwer']]); segment('mins', [2, 4, 6, 10].map((n) => [n, `${n} Min.`]));
let autoQuality = !store.get('sb_quality');
if (!['niedrig', 'mittel', 'hoch'].includes(opts.quality)) opts.quality = 'mittel';
const drawQuality = segment('quality', [['niedrig', 'Niedrig'], ['mittel', 'Mittel'], ['hoch', 'Hoch']], (q) => { autoQuality = false; store.set('sb_quality', q); world.setQuality(q); });
world.setQuality(opts.quality);

async function enter(getCode) {
  unlock(); menuError(''); show('wait', true); $('waitText').textContent = 'Handschuhe an, es geht gleich los …';
  try { await saveProfile(); connect(await getCode()); } catch (e) { show('wait', false); page('home'); menuError(e.message); }
}
const known = async (code) => { await api(`/api/rooms/${encodeURIComponent(code)}`); return code; };
$('quick').onclick = () => enter(async () => (await api('/api/quick', {})).code);
$('openRoom').onclick = () => enter(async () => (await api('/api/rooms', { mode: opts.mode, bots: opts.bots, diff: opts.diff, mins: opts.mins })).code);
$('joinForm').onsubmit = (e) => { e.preventDefault(); const c = $('code').value.trim().toUpperCase(); if (c.length !== 5) { menuError('Ein Raumcode hat fünf Zeichen.'); $('code').focus(); return; } enter(() => known(c)); };
$('code').oninput = () => menuError('');
function drawInvite() { const c = (new URLSearchParams(location.search).get('raum') || '').toUpperCase().slice(0, 5); show('invited', !!c); $('invited').textContent = `Raum ${c} beitreten`; $('invited').onclick = () => enter(() => known(c)); $('quick').classList.toggle('primary', !c); }

// ---------- Verbindung ----------
let inviteT; let ws = null, code = '', tries = 0, retry = null, lastMsg = 0;
let G = null; // Zustand des laufenden Spiels
const freshGame = () => ({ id: 0, mode: 'ffa', phase: 'play', left: 0, who: new Map(), remote: new Map(), body: newBody(), prev: newBody(), err: { x: 0, y: 0, z: 0 }, pending: [], out: [], seq: 0, ready: false, scores: new Map(), off: null, results: null, dead: false, me: null, xp: 0, acc: 0 });
function connect(c) {
  code = c; clearTimeout(retry);
  const s = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/${c}`); ws = s; lastMsg = performance.now();
  s.onopen = () => s.send(JSON.stringify({ t: 'join', token, name: prof.name, color: prof.color, hat: prof.hat }));
  s.onmessage = (e) => { if (ws !== s) return; lastMsg = performance.now(); onMsg(JSON.parse(e.data)); };
  s.onclose = () => { if (ws === s) lost(); };
}
function lost() {
  ws = null; show('wait', true);
  if (++tries > 6) { leave('Die Verbindung ist abgebrochen. Versuch es gleich nochmal.'); return; }
  $('waitText').textContent = 'Verbindung verloren. Ich verbinde dich neu …'; retry = setTimeout(() => connect(code), Math.min(5000, 500 * 2 ** tries));
}
setInterval(() => {
  if (ws?.readyState === 1) ws.send(JSON.stringify({ t: 'ping', c: Math.round(performance.now()) }));
  // Offene, aber tote Leitung erkennen (z. B. nach WLAN-Wechsel)
  if (ws && !document.hidden && performance.now() - lastMsg > 12000) { const s = ws; ws = null; s.onclose = null; s.close(); lost(); }
}, 4000);
document.addEventListener('visibilitychange', () => { lastMsg = performance.now(); if (G) { G.off = null; G.acc = 0; } keys.clear(); fire = make = false; });

function clearGame() { if (!G) return; for (const r of G.remote.values()) r.ch.dispose(); G.me?.dispose(); G = null; fx.clear(); }
function leave(msg) {
  const s = ws; ws = null; clearTimeout(retry); tries = 0; if (s) { s.onclose = null; s.close(); }
  clearGame(); mode = 'menu'; history.replaceState(null, '', location.pathname); if (document.pointerLockElement) document.exitPointerLock();
  for (const i of ['hud', 'board', 'pause', 'wait', 'frozen']) show(i, false); $('frost').style.opacity = 0; fx.arc(null);
  show('menu', true); page('home'); drawInvite(); drawHero(); menuError(msg); loadProfile();
}
function onMsg(m) {
  if (m.t === 'no') { leave(m.why); return; }
  if (m.t === 'hi') {
    clearGame(); G = freshGame(); G.id = m.id; G.mode = m.mode; G.phase = m.phase; G.left = m.left; G.results = m.results; tries = 0;
    m.items.forEach((on, i) => { fx.items[i].g.visible = !!on; });
    mode = 'game'; hero?.dispose(); hero = null; show('menu', false); show('wait', false); show('hud', true); show('touch', touch);
    history.replaceState(null, '', `?raum=${code}`); $('inviteCode').textContent = $('pauseCode').textContent = code; show('invite', true); clearTimeout(inviteT); if (touch) inviteT = setTimeout(() => show('invite', false), 25000); $('feed').replaceChildren(); view.pitch = -0.05; paused(false); lockMouse(); return;
  }
  if (!G) return;
  if (m.t === 'who') return roster(m.list);
  if (m.t === 'saved') { if (m.level > prof.level) toast(`Level ${m.level} erreicht!`); prof.level = Math.max(prof.level, m.level); return; }
  if (m.t === 'end') { G.phase = 'end'; G.left = m.left; G.results = m.results; fx.clear(); G.pending = []; G.out = []; show('frozen', false); sound.end(); drawBoard(); return; }
  if (m.t === 'start') { G.phase = 'play'; G.left = m.left; G.results = null; G.pending = []; G.out = []; fx.clear(); fx.items.forEach((i) => { i.g.visible = true; }); toast('Neue Runde!'); drawBoard(); return; }
  if (m.t === 's') snapshot(m);
}
const teamed = () => G.mode !== 'ffa';
const colorOf = (p) => (teamed() ? TEAM_COLORS[p.team] : COLORS[p.color]);
function roster(list) {
  const old = G.who; G.who = new Map(list.map((p) => [p.id, p]));
  for (const [id, r] of G.remote) { const p = G.who.get(id); if (!p || p.team !== r.team) { r.ch.dispose(); G.remote.delete(id); fx.forget(id); } }
  for (const p of list) {
    const before = old.get(p.id);
    if (p.id === G.id) { if (!G.me || before?.team !== p.team) { G.me?.dispose(); G.me = new Character(scene, p, colorOf(p)); } }
    else if (!G.remote.has(p.id)) {
      const ch = new Character(scene, p, colorOf(p)), mate = teamed() && p.team === G.who.get(G.id)?.team; ch.label(p.name, !teamed() ? '#ffffff' : mate ? '#a5f0bd' : '#ffc2b6'); ch.root.visible = false;
      G.remote.set(p.id, { ch, team: p.team, buf: [], px: null, x: 0, y: 0, z: 0 });
    }
    if (old.size && !before && !p.bot && p.id !== G.id) feed(`${p.name} spielt mit`);
  }
  for (const [id, p] of old) if (!G.who.has(id) && !p.bot) feed(`${p.name} ist gegangen`);
}
function feed(text, me) { const li = el('li', text, me ? 'me' : ''); $('feed').append(li); while ($('feed').children.length > 5) $('feed').firstChild.remove(); setTimeout(() => li.remove(), 5000); }
const nameOf = (id) => (id === G.id ? 'Du' : G.who.get(id)?.name || 'Jemand');
const near = (x, y, z) => Math.max(0, 1 - Math.hypot(x - camera.position.x, y - camera.position.y, z - camera.position.z) / 38) ** 1.5;

function snapshot(m) {
  const now = performance.now(), off = now - m.T;
  G.off = G.off == null || Math.abs(off - G.off) > 700 ? off : off < G.off ? mix(G.off, off, 0.2) : G.off + Math.min(0.6, (off - G.off) * 0.02);
  G.left = m.l;
  for (const [id, x, y, z, yaw, pitch, f, hp] of m.p) { const r = G.remote.get(id); if (!r) continue; r.buf.push({ T: m.T, x, y, z, yaw, pitch, f, hp }); if (r.buf.length > 30) r.buf.shift(); }
  // Vorhersage mit dem Server abgleichen und offene Eingaben nochmal anwenden
  const cur = { ...G.body }; unpackBody(m.me, G.body); G.pending = G.pending.filter((p) => p[0] > m.k);
  for (const [, inp] of G.pending) stepBody(G.body, inp);
  if (!G.ready) { G.ready = true; G.prev = { ...G.body }; } else {
    const e = { x: cur.x - G.body.x, y: cur.y - G.body.y, z: cur.z - G.body.z };
    for (const a of ['x', 'y', 'z']) { G.prev[a] -= e[a]; G.err[a] += e[a]; }
    if (Math.hypot(G.err.x, G.err.y, G.err.z) > 3) G.err = { x: 0, y: 0, z: 0 };
  }
  if (m.sc) { G.scores = new Map(m.sc.map(([id, k, d, h]) => [id, { kos: k, deaths: d, hits: h }])); drawScore(); if (!$('board').hidden) drawBoard(); }
  for (const e of m.e || []) event(e);
}
function event(e) {
  const [k] = e;
  if (k === 'b') {
    const [, id, own, seq, x, y, z, vx, vy, vz, giant] = e;
    if (own === G.id) { const mine = fx.balls.get(`s${seq}`); if (mine) { fx.balls.delete(`s${seq}`); fx.balls.set(id, mine); return; } }
    else { G.remote.get(own)?.ch.throwNow(); sound.throw(near(x, y, z)); }
    const b = fx.addBall(id, { x, y, z, vx, vy, vz }, giant, own === G.id ? 0 : 0.05); b.onEnd = splat;
  } else if (k === 'h') {
    const [, id, x, y, z, victim, dmg, head, giant, own] = e, b = fx.endBall(id, x, y, z);
    if ((b && !b.gone) || (!id && victim)) splat({ x, y, z, giant });
    if (victim && b?.gone) fx.burst(x, y, z, 14, 3, 0.07);
    if (victim === G.id && dmg) { sound.ouch(); hurt(own); }
    if (own === G.id && victim) {
      if (dmg) { (head ? sound.head : sound.hit)(); pop(head ? `Kopftreffer! ${dmg}` : `Treffer ${dmg}`); $('cross').classList.add('hit'); setTimeout(() => $('cross').classList.remove('hit'), 130); } else pop('Noch geschützt');
    }
  } else if (k === 'k') {
    const [, own, victim] = e, me = own === G.id || victim === G.id; feed(`${nameOf(own)} → ${victim === G.id ? 'dich' : nameOf(victim)}`, me);
    if (own === G.id) { sound.ko(); pop(`${nameOf(victim)} eingeschneit!`); }
    if (victim === G.id) { sound.frozen(); $('frozenBy').textContent = G.who.has(own) ? `${nameOf(own)} hat dich erwischt` : ''; }
  } else if (k === 'i') {
    const [, i, on, by] = e; fx.items[i].g.visible = !!on; const it = WORLD.items[i];
    if (by) { fx.burst(it.x, heightAt(it.x, it.z) + 0.9, it.z, 12, 2.5, 0.05); if (by === G.id) { sound.item(); pop(ITEM_NAMES[it.kind]); } }
  } else if (k === 'r' && e[1] === G.id) { view.yaw = e[2]; G.err = { x: 0, y: 0, z: 0 }; G.prev = { ...G.body }; fx.forget(G.id); }
  else if (k === 'r') { const r = G.remote.get(e[1]); if (r) { r.buf.splice(0, r.buf.length - 1); fx.forget(e[1]); } }
}
const splat = (b) => sound.splat(near(b.x, b.y, b.z), b.giant);
function pop(t) { const p = $('pop'); p.textContent = t; p.classList.remove('go'); void p.offsetWidth; p.classList.add('go'); }
let hurtFrom = null, hurtT; function hurt(own) { const r = G.remote.get(own); hurtFrom = r ? { x: r.x, z: r.z } : null; view.shake = 1; if (!r) return; $('hurt').style.opacity = 1; clearTimeout(hurtT); hurtT = setTimeout(() => { $('hurt').style.opacity = 0; }, 700); }

// ---------- Anzeige ----------
function drawScore() {
  const box = $('score'); box.replaceChildren();
  if (teamed()) { const s = [0, 0]; for (const [id, v] of G.scores) { const p = G.who.get(id); if (p) s[p.team] += v.kos; } s.forEach((n, i) => { const e = el('span', `${G.mode === 'coop' ? ['Ihr', 'Bots'][i] : ['Rot', 'Blau'][i]} ${n}`); e.style.background = ['#c93722', '#2467bd'][i]; box.append(e); }); }
  else { const r = [...G.scores].sort((a, b) => b[1].kos - a[1].kos || b[1].hits - a[1].hits || a[1].deaths - b[1].deaths), i = r.findIndex(([id]) => id === G.id); if (i >= 0) box.textContent = `Platz ${i + 1}, ${r[i][1].kos} K.o.`; }
}
let tab = false;
function drawBoard() {
  const on = !!G && (tab || G.phase === 'end'); show('board', on); if (!on) return;
  const R = G.results, list = R ? R.list : [...G.who.values()].map((p) => ({ ...p, ...(G.scores.get(p.id) || { kos: 0, deaths: 0, hits: 0 }) })).sort((a, b) => b.kos - a.kos || b.hits - a.hits || a.deaths - b.deaths);
  const my = R?.list.find((p) => p.id === G.id);
  $('boardTitle').textContent = !R ? MODES[G.mode] : teamed() ? (R.winTeam < 0 ? 'Unentschieden' : my?.won ? 'Dein Team gewinnt!' : `${G.mode === 'coop' ? ['Ihr gewinnt', 'Die Bots gewinnen'][R.winTeam] : ['Rot gewinnt', 'Blau gewinnt'][R.winTeam]}`) : my?.won ? 'Du gewinnst!' : list[0]?.kos ? `${list[0].name} gewinnt` : 'Niemand gewinnt';
  G.boardSub = R ? (my?.xp ? `Du bekommst ${my.xp} XP. ` : '') : null;
  $('boardList').replaceChildren(table(['', 'Name', 'K.o.', 'Treffer', 'Erwischt'], list.map((p, i) => ({ me: p.id === G.id, dot: teamed() ? TEAM_COLORS[p.team] : null, cells: [i + 1, p.name + (p.bot ? ' (Bot)' : ''), p.kos, p.hits, p.deaths] }))));
}
for (let i = 0; i < MAX_BALLS; i++) $('balls').append(el('i'));
function hud() {
  const b = G.body, hp = Math.max(0, Math.ceil(b.hp)), left = Math.max(0, Math.ceil(G.left)), t = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  const set = (id, v) => { if ($(id).textContent !== v) $(id).textContent = v; };
  set('time', t); set('hpn', String(hp)); $('hp').style.transform = `scaleX(${hp / 100})`; $('hp').classList.toggle('low', hp < 35);
  $('frost').style.opacity = b.frozen > 0 ? 1 : Math.max(0, (60 - hp) / 75);
  [...$('balls').children].forEach((e, i) => { const full = i < b.balls; e.className = full ? (i === b.balls - 1 && b.giant ? 'giant' : 'full') : ''; e.style.setProperty('--f', i === b.balls ? b.make : 0); });
  $('balls').setAttribute('aria-label', `${b.balls} von ${MAX_BALLS} Schneebällen`);
  $('cross').classList.toggle('charge', b.charge > 0); $('cross').querySelector('circle').style.strokeDashoffset = 151 * (1 - b.charge);
  const buffs = [b.giant ? 'Riesenball bereit' : '', b.fast > 0 ? `Flinke Stiefel ${Math.ceil(b.fast)}` : '', b.safe > 0 ? 'Geschützt' : ''].filter(Boolean).join('|');
  if ($('buffs').dataset.v !== buffs) { $('buffs').dataset.v = buffs; $('buffs').replaceChildren(...buffs.split('|').filter(Boolean).map((x) => el('span', x))); }
  const ice = iceAt(b.x, b.z);
  let h = ''; if (G.phase === 'play' && b.frozen <= 0) { if (ice && (makeOn() || b.balls === 0)) h = 'Auf dem Eis liegt kein Schnee'; else if (b.balls === 0) h = touch ? 'Halte „Formen“, um Schneebälle zu machen' : 'Halte E, um Schneebälle zu formen'; else if (hp < 40) h = 'Dir ist kalt! Ab ans Lagerfeuer'; }
  set('hint', h); show('frozen', b.frozen > 0 && G.phase === 'play');
  if (G.phase === 'end' && G.boardSub != null) set('boardSub', `${G.boardSub}Nächste Runde in ${left} s`); else set('boardSub', `Raum ${code}`);
  if (hurtFrom) $('hurt').style.transform = `rotate(${wrap(view.yaw - Math.atan2(b.x - hurtFrom.x, b.z - hurtFrom.z))}rad)`;
}
async function copyLink() { const url = `${location.origin}/?raum=${code}`; try { await navigator.clipboard.writeText(url); toast('Link kopiert. Schick ihn deinen Freunden.'); } catch { if (touch && navigator.share) navigator.share({ url }).catch(() => {}); else window.prompt('Diesen Link verschicken:', url); } }
$('copy').onclick = $('copyTop').onclick = copyLink;

// ---------- Steuerung ----------
const view = { yaw: 0, pitch: -0.05, shake: 0, dist: CAM.back }, keys = new Set(), stick = { x: 0, y: 0, id: null };
let fire = false, make = false, jump = false, fireTap = false, isPaused = false;
let sens = Number(store.get('sb_sens', 1)) || 1; $('sens').value = sens; $('sens').oninput = (e) => { sens = Number(e.target.value); store.set('sb_sens', sens); };
{ const v = Number(store.get('sb_vol', 0.7)); setVolume(v); $('vol').value = v; $('vol').oninput = (e) => { setVolume(Number(e.target.value)); store.set('sb_vol', e.target.value); }; }
const makeOn = () => make || keys.has('KeyE');
function lockMouse() { if (touch || !$('view').requestPointerLock) return; try { const p = $('view').requestPointerLock(); p?.catch?.(() => {}); } catch { /* geht beim nächsten Klick */ } }
function paused(on) { isPaused = on; show('pause', on); $('hud').inert = on; if (on) { keys.clear(); fire = make = false; if (document.pointerLockElement) document.exitPointerLock(); $('resume').focus(); } else document.activeElement?.blur(); }
$('resume').onclick = () => { paused(false); lockMouse(); }; $('menuBtn').onclick = () => paused(true); $('leave').onclick = () => leave('');
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && mode === 'game' && !isPaused && !document.hidden && document.hasFocus()) paused(true); });
const look = (dx, dy, k) => { view.yaw = wrap(view.yaw - dx * k); view.pitch = Math.max(-1.1, Math.min(1.2, view.pitch - dy * k)); };
const active = () => mode === 'game' && !isPaused;
window.addEventListener('mousemove', (e) => { if (active() && !touch) look(Math.max(-300, Math.min(300, e.movementX)), Math.max(-300, Math.min(300, e.movementY)), 0.0023 * sens); });
$('view').addEventListener('mousedown', (e) => { if (!active() || touch) return; unlock(); if (!document.pointerLockElement) lockMouse(); if (e.button === 0) { fire = fireTap = true; } if (e.button === 2) make = true; });
window.addEventListener('mouseup', (e) => { if (e.button === 0) fire = false; if (e.button === 2) make = false; });
window.addEventListener('contextmenu', (e) => { if (mode === 'game') e.preventDefault(); });
window.addEventListener('blur', () => { keys.clear(); fire = make = false; if (tab) { tab = false; drawBoard(); } });
window.addEventListener('keydown', (e) => {
  if (mode !== 'game') { if (e.key === 'Escape') page('home'); return; }
  if (e.code === 'Escape') { if (!e.repeat) { if (isPaused) { paused(false); } else paused(true); } return; }
  if (isPaused) return;
  if (e.code === 'Tab') { e.preventDefault(); if (!tab) { tab = true; drawBoard(); } return; }
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.code === 'Space' && !e.repeat) jump = true; keys.add(e.code);
});
window.addEventListener('keyup', (e) => { keys.delete(e.code); if (e.code === 'Tab' && tab) { tab = false; drawBoard(); } });
if (touch) {
  const looks = new Map(), st = $('stick'), kn = st.firstElementChild;
  const hold = (id, down, up) => {
    const b = $(id);
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); unlock(); b.setPointerCapture(e.pointerId); b.classList.add('down'); looks.set(e.pointerId, [e.clientX, e.clientY]); down(); });
    b.addEventListener('pointermove', (e) => drag(e)); for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, (e) => { looks.delete(e.pointerId); b.classList.remove('down'); up(); });
  };
  const drag = (e) => { const l = looks.get(e.pointerId); if (!l || !active()) return; look(e.clientX - l[0], e.clientY - l[1], 0.0052 * sens); looks.set(e.pointerId, [e.clientX, e.clientY]); };
  hold('tFire', () => { fire = fireTap = true; }, () => { fire = false; }); hold('tMake', () => { make = true; }, () => { make = false; }); hold('tJump', () => { jump = true; }, () => {});
  const move = (e) => { const r = st.getBoundingClientRect(); let x = (e.clientX - r.left - r.width / 2) / 50, y = (e.clientY - r.top - r.height / 2) / 50; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } stick.x = x; stick.y = y; kn.style.transform = `translate(${x * 40}px,${y * 40}px)`; };
  const v = $('view');
  v.addEventListener('pointerdown', (e) => { if (!active()) return; unlock(); v.setPointerCapture(e.pointerId); if (stick.id === null && e.clientX < innerWidth * 0.42 && e.clientY > innerHeight * 0.4) { stick.id = e.pointerId; move(e); } else looks.set(e.pointerId, [e.clientX, e.clientY]); });
  v.addEventListener('pointermove', (e) => { if (e.pointerId === stick.id) move(e); else drag(e); });
  for (const n of ['pointerup', 'pointercancel']) v.addEventListener(n, (e) => { looks.delete(e.pointerId); if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; kn.style.transform = ''; } });
}
const r4 = (v) => Math.round(v * 1e4) / 1e4;
function readInput() {
  const k = (...c) => (c.some((x) => keys.has(x)) ? 1 : 0), on = active() && !document.hidden;
  const mx = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + stick.x, mz = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') - stick.y;
  const bits = on ? (makeOn() ? B_MAKE : 0) | (fire || fireTap ? B_FIRE : 0) | (jump || keys.has('Space') ? B_JUMP : 0) : 0; jump = fireTap = false;
  return [bits, on ? r4(Math.max(-1, Math.min(1, mx))) : 0, on ? r4(Math.max(-1, Math.min(1, mz))) : 0, r4(view.yaw), r4(view.pitch)];
}

// ---------- Hauptschleife ----------
function simulate(dt) {
  if (!G.ready || G.phase !== 'play' || ws?.readyState !== 1) { G.acc = 0; return; }
  G.acc = Math.min(0.2, G.acc + dt);
  while (G.acc >= DT) {
    G.acc -= DT; const inp = readInput(), seq = ++G.seq, had = G.body.balls; G.prev = { ...G.body };
    const t = stepBody(G.body, inp); G.pending.push([seq, inp]); G.out.push(inp); if (G.pending.length > 90) G.pending.shift();
    if (t) { G.me?.throwNow(); sound.throw(); const b = fx.addBall(`s${seq}`, throwBall(G.body, t.yaw, t.pitch, t.power, t.giant), t.giant); b.onEnd = splat; }
    if (G.body.balls > had) sound.pack();
    if (G.out.length >= 2) { ws.send(JSON.stringify({ t: 'i', s: seq - G.out.length + 1, a: G.out })); G.out = []; }
  }
}
const pivot = new THREE.Vector3(), target = new THREE.Vector3();
function moveCamera(p, dt) {
  const s = Math.sin(view.yaw), c = Math.cos(view.yaw), d = lookDir(view.yaw, view.pitch), side = innerWidth < innerHeight ? CAM.side * 0.6 : CAM.side;
  pivot.set(p.x, p.y + CAM.up, p.z); let sd = 0; while (sd < side && !hitObstacle(p.x + c * (sd + 0.15), pivot.y, p.z - s * (sd + 0.15), 0.15)) sd += 0.05; sd = Math.min(sd, side);
  pivot.x += c * sd; pivot.z -= s * sd;
  let far = 0.3; while (far < CAM.back && !hitObstacle(pivot.x - d[0] * far, pivot.y - d[1] * far, pivot.z - d[2] * far, 0.25)) far += 0.1;
  view.dist = far < view.dist ? far : mix(view.dist, far, Math.min(1, dt * 6));
  camera.position.set(pivot.x - d[0] * view.dist, pivot.y - d[1] * view.dist, pivot.z - d[2] * view.dist);
  view.shake = Math.max(0, view.shake - dt * 3); const k = view.shake ** 2 * 0.05, t = performance.now();
  camera.rotation.set(view.pitch + Math.sin(t / 23) * k, view.yaw + Math.sin(t / 19) * k, 0, 'YXZ');
}
function drawGame(dt) {
  simulate(dt); const b = G.body, a = Math.min(1, G.acc / DT), k = Math.exp(-dt * 12); for (const x of ['x', 'y', 'z']) G.err[x] *= k;
  const p = { x: mix(G.prev.x, b.x, a) + G.err.x, y: mix(G.prev.y, b.y, a) + G.err.y, z: mix(G.prev.z, b.z, a) + G.err.z };
  if (G.ready && G.me) {
    const sp = Math.hypot(b.vx, b.vz), dead = b.frozen > 0; G.me.update(dt, { ...p, yaw: view.yaw, pitch: view.pitch, speed: G.phase === 'play' ? sp : 0, on: b.on, making: b.make > 0, make: b.make, charge: b.charge, giant: b.giant, dead, safe: b.safe > 0 });
    if (b.on && !dead && sp > 1 && fx.footprint(G.id, p.x, p.y, p.z, Math.atan2(-b.vx, -b.vz)) && !iceAt(p.x, p.z)) sound.step();
    moveCamera(p, dt); G.me.root.visible = view.dist > 1.1;
    fx.arc(b.charge > 0 && G.phase === 'play' ? throwBall({ ...p }, view.yaw, view.pitch, Math.max(0.15, b.charge), b.giant) : null, camera, b.giant ? 0.5 : 0.16);
  }
  if (G.off != null) {
    const T = performance.now() - G.off - 110;
    for (const [id, r] of G.remote) {
      const B = r.buf; if (!B.length) continue; while (B.length > 2 && B[1].T <= T) B.shift();
      const u = B[0], v = B[1] || u, t = v === u ? 0 : Math.max(0, Math.min(1.5, (T - u.T) / (v.T - u.T))), jumped = Math.hypot(v.x - u.x, v.z - u.z) > 3, s = jumped ? 1 : t;
      const x = mix(u.x, v.x, s), y = mix(u.y, v.y, s), z = mix(u.z, v.z, s), f = v.f, sp = v === u || jumped ? 0 : Math.hypot(v.x - u.x, v.z - u.z) / ((v.T - u.T) / 1000);
      r.charge = f & 4 ? Math.min(1, (r.charge || 0) + dt * 1.5) : 0; r.x = x; r.y = y; r.z = z; r.ch.root.visible = true;
      r.ch.update(dt, { x, y, z, yaw: u.yaw + wrap(v.yaw - u.yaw) * Math.min(1, t), pitch: v.pitch, speed: G.phase === 'play' ? sp : 0, on: f & 1, making: f & 2, charge: r.charge, giant: f & 32, dead: !!(f & 8), safe: !!(f & 16) });
      if (f & 1 && !(f & 8) && sp > 1 && fx.footprint(id, x, y, z, Math.atan2(u.x - v.x, u.z - v.z)) && !iceAt(x, z)) sound.step(near(x, y, z) * 0.8);
      if (r.ch.tag) { const d = Math.hypot(x - camera.position.x, z - camera.position.z); if (d > 45) r.ch.tag.visible = false; }
    }
  }
  hud(); return p;
}
function drawMenu(dt, time) {
  const x = heroPos.x, z = heroPos.z, y = heightAt(x, z), wide = innerWidth > 760; hero?.update(dt, { x, y, z, yaw: 2.52 + Math.sin(time * 0.5) * 0.18, speed: 0, on: 1 });
  const sway = Math.sin(time * 0.12) * 0.5; camera.position.set(x - 3.0 + sway, y + 1.7, z + 4.2 + sway * 0.6);
  target.set(x, y + (wide ? 1.35 : -0.4), z); camera.lookAt(target); if (wide) camera.rotateY(Math.min(0.42, 0.2 + innerWidth / 9000)); return heroPos;
}
let last = performance.now(), slowT = 0, frames = 0;
function frame(now) {
  requestAnimationFrame(frame); const real = (now - last) / 1000, dt = Math.min(0.1, Math.max(0, real)); last = now; const time = now / 1000;
  const focus = mode === 'game' && G ? drawGame(dt) : drawMenu(dt, time); fx.update(dt, time, camera); world.render(time, focus);
  // Zu langsame Geräte schalten von selbst eine Grafikstufe zurück
  if (autoQuality && !document.hidden && real < 0.5) { slowT += real; frames++; if (slowT > 4) { if (frames / slowT < 27 && time > 7 && world.quality !== 'niedrig') { opts.quality = world.quality === 'hoch' ? 'mittel' : 'niedrig'; world.setQuality(opts.quality); drawQuality(); } slowT = frames = 0; } }
}
$('name').value = prof.name = store.get('sb_name', ''); drawInvite(); drawProfile(); drawHero(); show('menu', true); requestAnimationFrame(frame); loadProfile(); document.fonts?.load('600 44px "Fredoka Variable"').catch(() => {});
