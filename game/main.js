// Ishto game UI. Rules come from ../src/engine.js and bots from ../src (never duplicated here).
import { newGame, legalMoves, movePawn, hasWon, extraThrow, PATHS, POS_OF, SAFE, HOME, LAST_OUTER, PAWNS, SEATS_FOR, THROWS, throwOdds } from '../src/engine.js';
import { makeBot } from '../src/registry.js';
import { PERSONALITIES, skillRating } from '../src/skill.js';
import { newProfile, recordGame, pickOpponent, isProvisional, botRating } from '../src/adaptive.js';
import { TUNING, applyTuning } from '../src/tuning.js';
import { B, COLORS, CHARACTERS, cellCenter, defsSVG, boardSVG, pieceSVG, shellSVG, avatarSVG, humanAvatarSVG, esc } from './art.js';
import { sfx, unlockAudio, setSound, buzz } from './audio.js';
import * as Stats from './stats.js';
import { onBackButton, isNative, platform } from './native.js';
import { RoomLink, MatchLink, createRoom, roomExists, cleanCode, CODE_RE, serverBase } from './online.js';

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
const pickOne = (a) => a[(rand() * a.length) | 0];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ------------------------------------------------------------------ storage */
const store = {
  get(k, d) { try { const v = localStorage.getItem('ishto.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('ishto.' + k, JSON.stringify(v)); } catch { /* private mode */ } },
  del(k) { try { localStorage.removeItem('ishto.' + k); } catch { /* ignore */ } },
};
const settings = Object.assign({ sound: true, haptic: true, speed: 0.7, auto: true, tips: true, tipsSeen: {}, shareStats: true }, store.get('settings', {}));
const saveSettings = () => store.set('settings', settings);
Stats.setConsentSource(() => settings.shareStats);
let profile = store.get('profile', null) || newProfile();
const saveProfile = () => store.set('profile', profile);
const setup = Object.assign({ mode: 'bot', opp: 1, diff: 'adaptive', color: 0, chars: ['camper', 'hunter', 'runner'], passN: 2, names: ['Player 1', 'Player 2', 'Player 3', 'Player 4'], passColors: [0, 1, 2, 3], p: 0.4, kill: true }, store.get('setup', {}));
const saveSetup = () => store.set('setup', setup);
setSound(settings.sound);
const haptic = (ms) => settings.haptic && buzz(ms);
// Chess.com-style rating (D-013). Same scale as the bots' calibrated ratings.
if (profile.best == null) { profile.best = profile.rating; }
const ratingTxt = (p = profile) => `${p.rating}${isProvisional(p) ? '?' : ''}`;
/** Little line chart of the last ratings. */
function sparkSVG(hist, w = 220, h = 44) {
  const pts = hist.slice(-30);
  if (pts.length < 2) return '';
  const lo = Math.min(...pts) - 10, hi = Math.max(...pts) + 10;
  const xy = pts.map((r, i) => [(i / (pts.length - 1)) * (w - 8) + 4, h - 4 - ((r - lo) / (hi - lo)) * (h - 8)]);
  const d = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
  const [lx, ly] = xy[xy.length - 1];
  return `<svg class="rchart" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${d}L${lx} ${h}L4 ${h}Z" fill="url(#sparkFill)" opacity=".5"/><path d="${d}" fill="none" stroke="#7ee0d6" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${lx}" cy="${ly}" r="3.5" fill="#fff3cf"/><defs><linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#14a3a0"/><stop offset="1" stop-color="#14a3a0" stop-opacity="0"/></linearGradient></defs></svg>`;
}
const ratingHistory = () => [store.get('ratingStart', null) ?? profile.history[0]?.rating, ...profile.history.map((h) => h.rating)].filter((x) => x != null);

/* ------------------------------------------------------------------ boot */
$('defs').innerHTML = defsSVG();
// tuning.json at start-up (D-008). Nothing is tuned from the ops Worker: it only receives stats (D-019).
fetch('tuning.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j) applyTuning(j); }).catch(() => {})
  .then(() => Stats.flush());

/* ------------------------------------------------------------------ screens & sheets */
function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.classList.toggle('on', s.id === id);
  if (id === 'home') renderHome();
}
let openSheetId = null;
function openSheet(id) {
  if (openSheetId) $(openSheetId).hidden = true;
  openSheetId = id;
  $('sheetBg').hidden = false;
  $(id).hidden = false;
  if (id === 'settings') renderSettings();
  if (id === 'howto') renderHowto();
  const f = $(id).querySelector('button');
  f && f.focus({ preventScroll: true });
}
function closeSheet() {
  if (!openSheetId) return;
  $(openSheetId).hidden = true;
  $('sheetBg').hidden = true;
  const was = openSheetId;
  openSheetId = null;
  if (was === 'pause' || was === 'settings' || was === 'howto') resumeGame();
}
document.addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  unlockAudio();
  if (t.dataset.go) { sfx.tap(); show(t.dataset.go); }
  if (t.dataset.open) { sfx.tap(); openSheet(t.dataset.open); }
  if (t.hasAttribute('data-close')) { sfx.tap(); closeSheet(); }
});
$('sheetBg').addEventListener('click', () => { if (openSheetId !== 'final') closeSheet(); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && openSheetId && openSheetId !== 'final') closeSheet();
});

let toastT;
function toast(msg, ms = 1800) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), ms);
}

/* ------------------------------------------------------------------ home */
function renderHome() {
  const save = store.get('save', null);
  $('continueBtn').hidden = !save;
  $('playBtn').classList.toggle('primary', !save);
  if (profile.games > 0) {
    $('levelChip').hidden = false;
    $('levelChip').innerHTML = `Rating <b>${ratingTxt()}</b> · ${profile.games} game${profile.games === 1 ? '' : 's'} · ${profile.wins} won`;
  } else $('levelChip').hidden = true;
}
function heroArt() {
  $('heroBoard').innerHTML = boardSVG({ 0: COLORS[0].base, 2: COLORS[1].base, 1: COLORS[2].base, 3: COLORS[3].base }) +
    [[0, 22], [0, 17], [1, 7], [1, 2], [2, 10], [3, 18], [3, 14], [0, 12]].map(([c, cell]) => {
      const p = cellCenter(cell);
      return `<span class="hp" style="left:${(p.x / B.size) * 100}%;top:${(p.y / B.size) * 100}%">${pieceSVG(c)}</span>`;
    }).join('');
  $('heroShells').innerHTML = [[8, 72, 20, true], [20, 84, -30, false], [80, 78, 60, true], [90, 62, -12, false]].map(([x, y, r, up], i) =>
    `<span style="left:${x}%;top:${y}%;transform:rotate(${r}deg);--r2:${r + 8}deg;animation-delay:${-i * 0.8}s">${shellSVG(up)}</span>`).join('');
}
heroArt();
$('playBtn').onclick = () => { setup.mode = 'bot'; openSetup(); };
$('passBtn').onclick = () => { setup.mode = 'pass'; openSetup(); };
$('onlineBtn').onclick = () => { unlockAudio(); openOnline(); };
$('howBtn').onclick = () => openSheet('howto');
$('homeSettings').onclick = () => openSheet('settings');
$('continueBtn').onclick = () => { const s = store.get('save', null); if (s) startGame(s.cfg, s); };

/* ------------------------------------------------------------------ setup */
const DIFFS = [
  { id: 'adaptive', label: 'Adaptive', hint: 'Learns how you play and keeps every game close. Recommended.' },
  { id: 'easy', label: 'Easy', pips: 1, hint: 'Makes friendly mistakes. Good for learning the rules.' },
  { id: 'medium', label: 'Medium', pips: 2, hint: 'A fair family game.' },
  { id: 'hard', label: 'Hard', pips: 3, hint: 'Plays the best move it can see.' },
  { id: 'expert', label: 'Expert', pips: 4, hint: 'Looks two throws ahead with the real shell odds.' },
];
function openSetup() { renderSetup(); show('setup'); }
function segBind(el, get, set) {
  for (const b of el.querySelectorAll('button')) {
    b.setAttribute('aria-pressed', String(b.dataset.v === String(get())));
    b.onclick = () => { sfx.tap(); set(b.dataset.v); saveSetup(); renderSetup(); };
  }
}
function renderSetup() {
  const bot = setup.mode === 'bot';
  $('modeBot').setAttribute('aria-selected', bot); $('modePass').setAttribute('aria-selected', !bot);
  $('botSetup').hidden = !bot; $('passSetup').hidden = bot;
  segBind($('oppCount'), () => setup.opp, (v) => { setup.opp = +v; });
  segBind($('passCount'), () => setup.passN, (v) => { setup.passN = +v; });
  segBind($('shellOpt'), () => setup.p, (v) => { setup.p = +v; });
  $('killOpt').setAttribute('aria-checked', setup.kill);
  // opponents' colours: the three colours you didn't pick, in order
  const others = [0, 1, 2, 3].filter((c) => c !== setup.color);
  $('opps').innerHTML = setup.chars.slice(0, setup.opp).map((k, i) => `
    <button class="opp" data-i="${i}" aria-label="${CHARACTERS[k].name}. Tap to change.">
      <span class="swap">↻</span>${avatarSVG(k, others[i])}<b>${CHARACTERS[k].name}</b><small>${CHARACTERS[k].role}</small></button>`).join('');
  for (const b of $('opps').querySelectorAll('.opp')) b.onclick = () => {
    sfx.tap();
    const i = +b.dataset.i, keys = Object.keys(CHARACTERS);
    let n = keys[(keys.indexOf(setup.chars[i]) + 1) % keys.length];
    while (setup.chars.slice(0, setup.opp).includes(n) && n !== setup.chars[i]) n = keys[(keys.indexOf(n) + 1) % keys.length];
    setup.chars[i] = n; saveSetup(); renderSetup();
  };
  $('diffs').innerHTML = DIFFS.map((d) => `<button class="diff ${d.id === 'adaptive' ? 'adaptive' : ''}" role="radio" aria-checked="${setup.diff === d.id}" data-d="${d.id}">
    ${d.id === 'adaptive' ? '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M3 17l6-6 4 4 8-8M15 7h6v6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>' : `<span class="pips">${[1, 2, 3, 4].map((k) => `<i class="${k <= d.pips ? 'on' : ''}"></i>`).join('')}</span>`}
    <span>${d.label}<small class="rt">${d.id === 'adaptive' ? `matched to ${ratingTxt()}` : `about ${botRating(TUNING.skill.presets[d.id], 'balanced')}`}</small></span></button>`).join('');
  for (const b of $('diffs').querySelectorAll('.diff')) b.onclick = () => { sfx.tap(); setup.diff = b.dataset.d; saveSetup(); renderSetup(); };
  $('diffHint').textContent = DIFFS.find((d) => d.id === setup.diff).hint;
  $('mySwatch').innerHTML = COLORS.map((c, i) => `<button class="swatch" role="radio" aria-checked="${setup.color === i}" aria-label="${c.name}" data-c="${i}">${pieceSVG(i)}</button>`).join('');
  for (const b of $('mySwatch').querySelectorAll('.swatch')) b.onclick = () => { sfx.tap(); setup.color = +b.dataset.c; saveSetup(); renderSetup(); };
  $('passRows').innerHTML = Array.from({ length: setup.passN }, (_, i) => `<div class="prow">
      <button class="swatch" data-i="${i}" aria-label="Change colour of player ${i + 1}" aria-checked="true">${pieceSVG(setup.passColors[i])}</button>
      <input id="pname${i}" maxlength="12" value="${esc(setup.names[i])}" aria-label="Name of player ${i + 1}" autocomplete="off"></div>`).join('');
  for (const b of $('passRows').querySelectorAll('.swatch')) b.onclick = () => {
    sfx.tap();
    const i = +b.dataset.i, used = setup.passColors.slice(0, setup.passN);
    let c = setup.passColors[i];
    do c = (c + 1) % 4; while (used.includes(c) && c !== setup.passColors[i]);
    const j = used.indexOf(c);
    if (j >= 0 && j !== i) setup.passColors[j] = setup.passColors[i];
    setup.passColors[i] = c; saveSetup(); renderSetup();
  };
  for (let i = 0; i < setup.passN; i++) $('pname' + i).oninput = (e) => { setup.names[i] = e.target.value.slice(0, 12); saveSetup(); };
}
$('modeBot').onclick = () => { sfx.tap(); setup.mode = 'bot'; saveSetup(); renderSetup(); };
$('modePass').onclick = () => { sfx.tap(); setup.mode = 'pass'; saveSetup(); renderSetup(); };
$('killOpt').onclick = () => { sfx.tap(); setup.kill = !setup.kill; saveSetup(); renderSetup(); };
$('startBtn').onclick = () => { unlockAudio(); sfx.tap(); startGame(buildConfig()); };

/** A game config is plain JSON so it can be saved and resumed. */
function buildConfig() {
  const rules = { ...TUNING.rules, p: setup.p, killToEnter: setup.kill };
  if (setup.mode === 'bot') {
    const n = setup.opp + 1;
    const others = [0, 1, 2, 3].filter((c) => c !== setup.color);
    let adaptive = null;
    const players = [{ kind: 'human', name: 'You', color: setup.color }];
    setup.chars.slice(0, setup.opp).forEach((ch, i) => {
      let skill = TUNING.skill.presets[setup.diff];
      let personality = ch, rating = botRating(skill, ch);
      if (setup.diff === 'adaptive') {
        const o = pickOpponent(profile, { personality: ch, rng: rand });
        skill = o.skill; rating = o.rating;
        adaptive = adaptive || { ratings: [] };
        adaptive.ratings.push(o.rating);
      }
      players.push({ kind: 'bot', name: CHARACTERS[ch].name, character: ch, personality, skill, rating, color: others[i] });
    });
    return { mode: 'bot', diff: setup.diff, n, seats: SEATS_FOR[n], players, rules, adaptive };
  }
  const n = setup.passN;
  return { mode: 'pass', n, seats: SEATS_FOR[n], rules,
    players: Array.from({ length: n }, (_, i) => ({ kind: 'human', name: (setup.names[i] || `Player ${i + 1}`).trim().slice(0, 12) || `Player ${i + 1}`, color: setup.passColors[i] })) };
}

/* ------------------------------------------------------------------ game state */
let G = null;          // current game: { cfg, s (engine state), bots, stats, token }
let paused = false, pauseWaiters = [];
const waitIfPaused = () => (paused ? new Promise((r) => pauseWaiters.push(r)) : null);
function resumeGame() { if (!paused) return; paused = false; pauseWaiters.splice(0).forEach((r) => r()); }
const speed = () => settings.speed;
async function wait(ms) {
  await sleep(reduced ? Math.min(ms, 120) : ms * speed());
  const w = waitIfPaused(); if (w) await w;
}

function serializeState(s) { return { n: s.n, seat: [...s.seat], pos: [...s.pos], kills: [...s.kills], cur: s.cur, winner: s.winner, throws: s.throws }; }
function restoreState(o) { const s = newGame(o.n, o.seat); s.pos.set(o.pos); s.kills.set(o.kills); s.cur = o.cur; s.winner = o.winner; s.throws = o.throws; return s; }
function playedMs() { return G ? G.stats.ms + (performance.now() - G.startedAt) : 0; }
function saveGame() { if (G && G.cfg.mode !== 'online' && G.s.winner === -1) store.set('save', { cfg: G.cfg, state: serializeState(G.s), stats: { ...G.stats, ms: playedMs() } }); }

function startGame(cfg, saved) {
  closeSheet();
  const s = saved ? restoreState(saved.state) : newGame(cfg.n, cfg.seats);
  G = {
    cfg, s, token: Symbol('game'),
    bots: cfg.players.map((p) => (p.kind === 'bot' ? makeBot({ type: 'skill', skill: p.skill, personality: p.personality }) : null)),
    stats: Object.assign({ rolls: { 1: 0, 2: 0, 3: 0, 4: 0, 8: 0 }, rollsBy: cfg.players.map(() => ({ 1: 0, 2: 0, 3: 0, 4: 0, 8: 0 })), timeouts: 0, ms: 0, firstPlayer: s.cur },
      saved?.stats || { throws: cfg.players.map(() => 0), caps: cfg.players.map(() => 0), lost: cfg.players.map(() => 0), eights: cfg.players.map(() => 0), fours: cfg.players.map(() => 0) }),
    startedAt: performance.now(),
    shells: [true, false, true, false],
    online: { resume: saved?.resume || null }, seq: saved?.seq ?? 0, // online rooms only (D-021)
  };
  if (saved && !saved.fresh) G.stats.resumed = true;
  paused = false;
  show('play');
  VIEW = cfg.mode === 'online' ? cfg.seats[cfg.me] : 0;
  buildBoard();
  renderPlayers();
  layoutPieces(false);
  drawShells(G.shells, false);
  $('rNum').textContent = ''; $('rTxt').textContent = '';
  updateSoundBtn();
  loop(G.token);
}

/* ------------------------------------------------------------------ board & pieces */
// Online, each player sees the board from their own seat (D-021). The engine's cells never change:
// only drawing and tapping go through the view rotation. Seat 0 is the bottom of the screen.
let VIEW = 0;
const rotCell = (cell, k) => { let r = (cell / 5) | 0, c = cell % 5; for (let i = 0; i < k; i++) [r, c] = [c, 4 - r]; return r * 5 + c; };
const cellXY = (cell) => cellCenter(VIEW ? rotCell(cell, (4 - VIEW) % 4) : cell);
const vseat = (seat) => (seat - VIEW + 4) % 4;
let pieceEls = [];
function buildBoard() {
  const seatColors = {};
  G.cfg.players.forEach((p, i) => { seatColors[vseat(G.s.seat[i])] = COLORS[p.color].base; });
  $('board').innerHTML = boardSVG(seatColors);
  $('pieces').innerHTML = '';
  pieceEls = [];
  G.cfg.players.forEach((p, pl) => {
    for (let k = 0; k < PAWNS; k++) {
      const b = document.createElement('button');
      b.className = 'piece';
      b.tabIndex = -1;
      b.innerHTML = pieceSVG(p.color);
      b.dataset.pl = pl; b.dataset.k = k;
      b.setAttribute('aria-label', `${p.name} piece ${k + 1}`);
      $('pieces').append(b);
      pieceEls[pl * PAWNS + k] = b;
    }
  });
  sizeBoard();
}
function sizeBoard() {
  const w = $('boardWrap').clientWidth || 1;
  $('boardWrap').style.setProperty('--u', (w / B.size) + 'px');
}
const unit = () => ($('boardWrap').clientWidth || 1) / B.size;

// Offsets (board units) for n pieces sharing a square.
function cluster(n) {
  const o = [[[0, 4]], [[-18, 4], [18, 4]], [[-19, -4], [19, -4], [0, 20]], [[-20, -6], [20, -6], [-20, 24], [20, 24]]][n - 1];
  if (o) return { offs: o, scale: [1, 0.84, 0.76, 0.7][n - 1] };
  const cols = n <= 9 ? 3 : 4, sp = cols === 3 ? 24 : 19, out = [];
  for (let i = 0; i < n; i++) out.push([((i % cols) - (cols - 1) / 2) * sp, (Math.floor(i / cols) - (Math.ceil(n / cols) - 1) / 2) * sp + 6]);
  return { offs: out, scale: cols === 3 ? 0.66 : 0.52 };
}
// Finished pieces sit around the home medallion on their own side.
function homeSpot(seat, i) {
  const c = cellXY(12);
  const side = [[0, 1], [-1, 0], [0, -1], [1, 0]][vseat(seat)];
  const along = (i - 1.5) * 15;
  return { x: c.x + side[0] * 30 + (side[1] ? along : 0), y: c.y + side[1] * 30 + (side[0] ? along : 0) + 6, scale: 0.5 };
}
/** Where every piece should stand now, in board units. */
function targets() {
  const s = G.s, out = [], byCell = new Map();
  for (let pl = 0; pl < s.n; pl++) {
    let h = 0;
    for (let k = 0; k < PAWNS; k++) {
      const i = pl * PAWNS + k, q = s.pos[i];
      if (q === HOME) { out[i] = homeSpot(s.seat[pl], h++); continue; }
      const cell = PATHS[s.seat[pl]][q];
      if (!byCell.has(cell)) byCell.set(cell, []);
      byCell.get(cell).push(i);
    }
  }
  for (const [cell, list] of byCell) {
    const c = cellXY(cell), { offs, scale } = cluster(list.length);
    list.forEach((i, j) => { out[i] = { x: c.x + offs[j][0], y: c.y + offs[j][1], scale }; });
  }
  return out;
}
const tf = (p, u, lift = 0, extraScale = 1) => `translate(${(p.x - 25) * u}px, ${(p.y - 58 - lift) * u}px) scale(${p.scale * extraScale})`;
function layoutPieces(animate = true, skip = -1) {
  if (!G) return;
  const t = targets(), u = unit();
  pieceEls.forEach((el, i) => {
    if (i === skip) return;
    el.style.transition = animate ? '' : 'none';
    el.style.transform = tf(t[i], u);
    el.style.zIndex = String(Math.round(t[i].y));
    if (!animate) { void el.offsetWidth; el.style.transition = ''; }
  });
}
new ResizeObserver(() => { if (G && $('play').classList.contains('on')) { sizeBoard(); layoutPieces(false); refreshGhosts(); } }).observe($('boardWrap'));

/** Hop a piece along squares, one board square at a time. */
async function hopAlong(i, cells, finalSpot) {
  const el = pieceEls[i], u = unit();
  el.classList.add('moving');
  el.style.zIndex = '2000';
  let from = currentSpot(el);
  for (let j = 0; j < cells.length; j++) {
    const last = j === cells.length - 1;
    const c = cellXY(cells[j]);
    const to = last && finalSpot ? finalSpot : { x: c.x, y: c.y + 4, scale: 0.92 };
    const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, scale: (from.scale + to.scale) / 2 };
    const d = reduced ? 1 : Math.max(110, 190 * speed());
    await el.animate([
      { transform: tf(from, u) },
      { transform: tf(mid, u, 26, 1.08), offset: 0.5 },
      { transform: tf(to, u, 0, 1), offset: 0.85 },
      { transform: tf(to, u, -2, 1) },
    ], { duration: d, easing: 'cubic-bezier(.3,.6,.4,1)' }).finished;
    el.style.transform = tf(to, u);
    sfx.hop(j);
    from = to;
  }
  el.classList.remove('moving');
}
function currentSpot(el) {
  const i = pieceEls.indexOf(el), t = targets();
  return el._spot || t[i];
}

async function flyHome(i, to) {
  // captured piece flies back to its start square in one arc with a spin
  const el = pieceEls[i], u = unit();
  const from = el._from;
  el.classList.add('moving');
  el.style.zIndex = '1900';
  const mid = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - 90, scale: 1.1 };
  await el.animate([
    { transform: tf(from, u) + ' rotate(0deg)' },
    { transform: tf(mid, u) + ' rotate(200deg)', offset: 0.5 },
    { transform: tf(to, u) + ' rotate(360deg)' },
  ], { duration: reduced ? 1 : 650, easing: 'cubic-bezier(.4,.1,.3,1)' }).finished;
  el.style.transform = tf(to, u);
  el.classList.remove('moving');
}

function sparkle(cell, color = '#fff3cf', n = 14) {
  if (reduced) return;
  const c = cellXY(cell), u = unit(), layer = $('pieces');
  for (let k = 0; k < n; k++) {
    const s = document.createElement('i');
    s.className = 'spark';
    s.style.background = color;
    s.style.left = c.x * u + 'px'; s.style.top = c.y * u + 'px';
    layer.append(s);
    const a = (k / n) * Math.PI * 2 + rand() * 0.4, r = (40 + rand() * 40) * u;
    s.animate([{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * r}px), calc(-50% + ${Math.sin(a) * r}px)) scale(.2)`, opacity: 0 }], { duration: 700 + rand() * 300, easing: 'cubic-bezier(.2,.8,.2,1)' }).finished.then(() => s.remove());
  }
}
function banner(text) {
  const b = $('banner');
  b.textContent = text;
  b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
}

/* ------------------------------------------------------------------ players strip */
// Ludo-style placement: each player sits at the corner nearest their side of the board.
// Portrait: row A above the board (left seat, top seat), row B below (you at bottom, right seat).
const SLOT = { 1: ['a', 'left'], 2: ['a', 'right'], 0: ['b', 'left'], 3: ['b', 'right'] };
function renderPlayers() {
  const s = G.s, rows = { a: { left: '', right: '' }, b: { left: '', right: '' } };
  G.cfg.players.forEach((p, i) => {
    const c = COLORS[p.color].base, seat = s.seat[i];
    const [row, side] = SLOT[vseat(seat)];
    const av = p.kind === 'bot' ? avatarSVG(p.character, p.color) : humanAvatarSVG(p.color, p.name);
    rows[row][side] = `<div class="pl ${p.kind} ${side}" id="pl${i}" style="--c:${c}">
      <div class="av">${av}</div>
      <div class="meta"><span class="nm">${esc(p.name)}${G.cfg.mode === 'online' ? ' <small class="away-tag">away</small>' : ''}${G.cfg.mode === 'bot' || G.cfg.vsBot ? `<small class="rt">${p.kind === 'bot' ? (p.rating ?? botRating(p.skill, p.personality)) : ratingTxt()}</small>` : ''}</span><span class="pips" id="pp${i}"></span></div>
      <div class="bubble" id="bb${i}"></div></div>`;
  });
  const fill = (r) => (r.left || '<div class="pl empty left"></div>') + (r.right || '<div class="pl empty right"></div>');
  $('seatsA').innerHTML = fill(rows.a);
  $('seatsB').innerHTML = fill(rows.b);
  updatePlayers();
}
function updatePlayers() {
  if (!G) return;
  const s = G.s;
  G.cfg.players.forEach((p, i) => {
    let home = 0;
    for (let k = 0; k < PAWNS; k++) if (s.pos[i * PAWNS + k] === HOME) home++;
    const pips = [0, 1, 2, 3].map((k) => `<i class="${k < home ? 'f' : ''}"></i>`).join('');
    $('pp' + i).innerHTML = pips + (s.kills[i] ? `<span class="kills" title="Captures">✕${s.kills[i]}</span>` : '');
    $('pl' + i).classList.toggle('on', i === s.cur && s.winner === -1);
    $('pl' + i).setAttribute('aria-label', `${p.name}: ${home} of 4 home, ${s.kills[i]} captures${i === s.cur ? ', playing now' : ''}`);
  });
}
function say(pl, event) {
  if (!G) return;
  const p = G.cfg.players[pl];
  if (p.kind !== 'bot') return;
  const lines = CHARACTERS[p.character].lines[event];
  if (!lines) return;
  const b = $('bb' + pl);
  if (!b) return;
  b.textContent = pickOne(lines);
  b.classList.add('show');
  clearTimeout(b._t);
  b._t = setTimeout(() => b.classList.remove('show'), 1900);
}

/* ------------------------------------------------------------------ shells */
const SHELL_UP = shellSVG(true), SHELL_DN = shellSVG(false);
let shellSpots = [];
function shellEls() {
  if ($('shells').children.length !== 4) {
    $('shells').innerHTML = [0, 1, 2, 3].map(() => `<span class="shell"><span class="f-up">${SHELL_UP}</span><span class="f-dn">${SHELL_DN}</span></span>`).join('');
  }
  return [...$('shells').children];
}
/** Pick 4 resting spots inside the cloth, not overlapping. Percent of tray box. */
function restSpots() {
  // work in pixels so spacing holds on any tray shape
  const t = $('tray'), W = t.clientWidth || 300, H = t.clientHeight || 130;
  const sw = W * 0.13, need = sw * 1.25;
  const out = [];
  for (let i = 0; i < 4; i++) {
    let best = null;
    for (let tries = 0; tries < 60; tries++) {
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand());
      const px = W / 2 + Math.cos(a) * r * (W * 0.29), py = H * 0.5 + Math.sin(a) * r * (H * 0.19);
      const dmin = Math.min(9999, ...out.map((q) => Math.hypot(q.px - px, q.py - py)));
      if (!best || dmin > best.d) best = { px, py, d: dmin };
      if (dmin > need) break;
    }
    out.push(best);
  }
  return out.map((q) => ({ x: (q.px / W) * 100, y: (q.py / H) * 100, rot: rand() * 360 }));
}
const shellTf = (p, box) => `translate(${(p.x / 100) * box.w - box.sw / 2}px, ${(p.y / 100) * box.h - box.sh / 2}px) rotate(${p.rot}deg)`;
function trayBox(els) {
  const t = $('tray');
  return { w: t.clientWidth, h: t.clientHeight, sw: els[0].clientWidth, sh: els[0].clientHeight };
}
function drawShells(sh, mark) {
  const els = shellEls();
  if (!shellSpots.length) shellSpots = restSpots();
  const box = trayBox(els);
  els.forEach((e, i) => {
    e.classList.toggle('up', !!sh[i]);
    e.classList.toggle('count', !!mark && (sh.every((x) => !x) || sh[i]));
    e.style.transform = shellTf(shellSpots[i], box);
  });
}
new ResizeObserver(() => { if (G) drawShells(G.shells, false); }).observe($('tray'));

async function throwShells(sh) {
  const els = shellEls(), box = trayBox(els);
  const spots = restSpots();
  els.forEach((e) => e.classList.remove('count'));
  sfx.throw(0.75 * speed() + 0.2);
  haptic(12);
  const base = reduced ? 1 : Math.max(520, 900 * speed());
  const anims = els.map((e, i) => {
    const end = spots[i];
    const start = { x: 50 + (i - 1.5) * 8, y: 135, rot: rand() * 360 };
    const apex = { x: (start.x + end.x) / 2 + (rand() - 0.5) * 20, y: -30 - rand() * 30, rot: start.rot + 300 + rand() * 300 };
    const bounce = { x: end.x + (rand() - 0.5) * 4, y: end.y - 6, rot: end.rot - 15 };
    const dur = base * (0.85 + rand() * 0.3), delay = i * 45;
    // flip faces while in the air, land on the real face
    let flips = 0;
    const iv = setInterval(() => { e.classList.toggle('up', flips++ % 2 === 0); }, 70);
    setTimeout(() => { clearInterval(iv); e.classList.toggle('up', sh[i]); }, delay + dur * 0.6);
    setTimeout(() => sfx.land(), delay + dur * 0.62);
    setTimeout(() => sfx.land(), delay + dur * 0.86);
    const a = e.animate([
      { transform: shellTf(start, box) + ' scale(1.25)', offset: 0 },
      { transform: shellTf(apex, box) + ' scale(1.45)', offset: 0.32 },
      { transform: shellTf(end, box), offset: 0.62 },
      { transform: shellTf(bounce, box), offset: 0.76 },
      { transform: shellTf(end, box), offset: 0.88 },
      { transform: shellTf({ ...end, rot: end.rot + 4 }, box), offset: 0.94 },
      { transform: shellTf(end, box), offset: 1 },
    ], { duration: dur, delay, easing: 'cubic-bezier(.25,.6,.3,1)', fill: 'backwards' });
    e.style.transform = shellTf(end, box);
    return a.finished;
  });
  await Promise.all(anims);
  shellSpots = spots;
  drawShells(sh, true);
}

/* ------------------------------------------------------------------ turn timer */
// A ring round the active player's avatar drains over TUNING.pacing.turnSeconds.
// What happens when it runs out is TUNING.pacing.onTimeout: 'nudge' (ring pulses red,
// a buzz and a chime; nothing is played for you) or 'auto' (Ludo-style: the game
// throws or moves for you).
let timer = null;
function startTimer(pl, onExpire) {
  stopTimer();
  const secs = G?.cfg.mode === 'online' ? TUNING.online.turnSeconds : TUNING.pacing.turnSeconds;
  const el = $('pl' + pl);
  if (!secs || !el) return;
  const T = { el, left: secs * 1000, last: performance.now(), raf: 0, fired: false };
  const tick = (now) => {
    const dt = now - T.last; T.last = now;
    if (!paused && !openSheetId && !document.hidden) T.left -= dt;
    const f = Math.max(0, T.left / (secs * 1000));
    el.style.setProperty('--t', f.toFixed(4));
    el.classList.toggle('hurry', f > 0 && f < 0.3);
    if (f === 0 && !T.fired) {
      T.fired = true;
      el.classList.remove('hurry');
      el.classList.add('late');
      onExpire();
      return;
    }
    T.raf = requestAnimationFrame(tick);
  };
  T.raf = requestAnimationFrame(tick);
  timer = T;
}
function stopTimer() {
  if (!timer) return;
  cancelAnimationFrame(timer.raf);
  timer.el.classList.remove('hurry', 'late');
  timer.el.style.setProperty('--t', '1');
  timer = null;
}
function onTimeout(kind, pl, roll, moves) {
  if (!G) return;
  if (G) G.stats.timeouts++;
  if (G?.cfg.mode === 'online') { if (G.cfg.players[pl].name === 'You') { sfx.turn(); haptic([30, 60, 30]); toast('Your turn: the room plays for you soon'); } return; }
  if (TUNING.pacing.onTimeout === 'auto') {
    if (kind === 'throw') doThrowInput();
    else choose(makeBot({ type: 'heuristic' }).choose(G.s, G.cfg.rules, roll, moves, rand));
  } else {
    sfx.turn(); haptic([30, 60, 30]);
    toast(G.cfg.players[pl].name === 'You' ? 'Your turn' : `${G.cfg.players[pl].name}, your turn`);
  }
}

/* ------------------------------------------------------------------ input */
let pendingThrow = null, pendingMove = null;
function setTray(ready, label, color) {
  const t = $('tray');
  t.classList.toggle('ready', ready);
  t.disabled = !ready;
  t.style.setProperty('--c', color);
  $('trayLabel').innerHTML = label;
  $('trayLabel').style.setProperty('--c', color);
}
function doThrowInput() {
  unlockAudio();
  if (pendingThrow && !paused) { const r = pendingThrow; pendingThrow = null; r(); }
}
$('tray').addEventListener('click', doThrowInput);
// swipe up on the tray also throws
let swipeY = null;
$('tray').addEventListener('pointerdown', (e) => { swipeY = e.clientY; });
$('tray').addEventListener('pointerup', (e) => { if (swipeY !== null && swipeY - e.clientY > 30) doThrowInput(); swipeY = null; });
document.addEventListener('keydown', (e) => {
  if (!$('play').classList.contains('on') || openSheetId) return;
  if ((e.key === ' ' || e.key === 'Enter') && pendingThrow && document.activeElement?.closest?.('.piece, .ghost-t') == null) { e.preventDefault(); doThrowInput(); }
  if (pendingMove && /^[1-4]$/.test(e.key)) {
    const o = currentOptions[+e.key - 1];
    if (o) { e.preventDefault(); choose(o.k); }
  }
});

let currentOptions = [];
function choose(k) {
  if (pendingMove && !paused) { const r = pendingMove; pendingMove = null; r(k); }
}
/** Highlight movable pieces and show ghost destinations. */
function showOptions(pl, roll, moves) {
  const s = G.s, color = COLORS[G.cfg.players[pl].color].base;
  currentOptions = moves.map((k) => {
    const from = s.pos[pl * PAWNS + k];
    const steps = stepCells(pl, from, roll);
    const to = destPos(pl, from, roll);
    const cell = to === HOME ? 12 : PATHS[s.seat[pl]][to];
    let cap = false;
    if (to < HOME && !SAFE[cell]) for (let o = 0; o < s.n; o++) if (o !== pl) for (let j = o * PAWNS; j < o * PAWNS + PAWNS; j++) if (s.pos[j] === POS_OF[s.seat[o]][cell] && s.pos[j] < HOME) cap = true;
    return { k, from, to, cell, steps, cap, home: to === HOME };
  });
  // all pieces of this player on a movable square can be tapped
  for (let k = 0; k < PAWNS; k++) {
    const el = pieceEls[pl * PAWNS + k];
    const opt = currentOptions.find((o) => o.from === s.pos[pl * PAWNS + k] && s.pos[pl * PAWNS + k] !== HOME);
    el.classList.toggle('can', !!opt);
    if (opt) el.style.zIndex = String(1000 + Math.round(parseFloat(el.style.zIndex) || 0));
    el.tabIndex = opt ? 0 : -1;
    el._opt = opt || null;
  }
  $('ghosts').style.setProperty('--c', color);
  refreshGhosts();
}
function refreshGhosts() {
  // Destinations are previews only (shown on hover, focus or press), never tap targets:
  // tapping a destination that two pieces could reach was ambiguous. Like Ludo, you tap the piece.
  $('ghosts').innerHTML = '';
  $('boardWrap').classList.toggle('pickable', !!pendingMove);
}
let hotOpt = null;
function hot(o, on) {
  if (!o) return;
  if (!on && hotOpt !== o) return;
  hotOpt = on ? o : null;
  const u = unit(), g = $('ghosts');
  g.innerHTML = '';
  for (const el of pieceEls) el.classList.toggle('lift', on && el._opt === o);
  if (!on) return;
  const c = cellXY(o.cell), ring = document.createElement('i');
  ring.className = 'ghost-t hot' + (o.cap ? ' cap' : '') + (o.home ? ' homeT' : '');
  ring.style.left = c.x * u + 'px'; ring.style.top = c.y * u + 'px';
  g.append(ring);
  o.steps.slice(0, -1).forEach((cell, j) => {
    const p = cellXY(cell), t = document.createElement('i');
    t.className = 'trail';
    t.style.left = p.x * u + 'px'; t.style.top = (p.y + 4) * u + 'px';
    g.append(t);
    setTimeout(() => t.classList.add('show'), j * 30);
  });
}
function clearOptions() {
  currentOptions = [];
  for (const el of pieceEls) { el.classList.remove('can', 'lift'); el.tabIndex = -1; el._opt = null; }
  layoutPieces(true);
  $('ghosts').innerHTML = '';
  hotOpt = null;
  $('boardWrap').classList.remove('pickable');
}
/** Which board square is under a pointer event (or -1). */
function cellAt(e) {
  const r = $('boardWrap').getBoundingClientRect(), u = r.width / B.size;
  const x = (e.clientX - r.left) / u - B.pad, y = (e.clientY - r.top) / u - B.pad;
  if (x < 0 || y < 0 || x >= 5 * B.cell || y >= 5 * B.cell) return -1;
  const cell = ((y / B.cell) | 0) * 5 + ((x / B.cell) | 0);
  return VIEW ? rotCell(cell, VIEW) : cell;
}
// Tap a movable piece, or anywhere on the square it stands on. Never its destination.
function optionFor(e) {
  const el = e.target.closest('.piece');
  if (el && el._opt) return el._opt;
  const cell = cellAt(e);
  return currentOptions.find((o) => o.from !== HOME && PATHS[G.s.seat[G.s.cur]][o.from] === cell) || null;
}
$('boardWrap').addEventListener('click', (e) => {
  if (!pendingMove) return;
  const o = optionFor(e);
  if (o) { sfx.tap(); choose(o.k); }
});
$('boardWrap').addEventListener('pointerdown', (e) => { if (pendingMove && e.pointerType !== 'mouse') { const o = optionFor(e); if (o) hot(o, true); } });
$('boardWrap').addEventListener('pointermove', (e) => {
  if (!pendingMove || e.pointerType !== 'mouse') return;
  const o = optionFor(e);
  if (o !== hotOpt) { if (hotOpt) hot(hotOpt, false); if (o) hot(o, true); }
});
$('boardWrap').addEventListener('pointerleave', () => { if (hotOpt) hot(hotOpt, false); });
$('pieces').addEventListener('focusin', (e) => { const el = e.target.closest('.piece'); if (el && el._opt) hot(el._opt, true); });
$('pieces').addEventListener('focusout', (e) => { const el = e.target.closest('.piece'); if (el && el._opt) hot(el._opt, false); });
$('pieces').addEventListener('focusin', (e) => { const el = e.target.closest('.piece'); if (el && el._opt) hot(el._opt, true); });
$('pieces').addEventListener('focusout', (e) => { const el = e.target.closest('.piece'); if (el && el._opt) hot(el._opt, false); });
$('pieces').addEventListener('keydown', (e) => {
  const el = e.target.closest('.piece');
  if (el && el._opt && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); choose(el._opt.k); }
});

/* path helpers (mirror engine.target, one step at a time, for animation) */
function locked(pl) { return G.cfg.rules.killToEnter && G.s.kills[pl] === 0; }
function destPos(pl, from, roll) {
  const to = from + roll;
  return to > LAST_OUTER && locked(pl) ? to - (LAST_OUTER + 1) : to;
}
function stepCells(pl, from, roll) {
  const seat = G.s.seat[pl], out = [];
  let q = from;
  for (let i = 0; i < roll; i++) {
    q = q === LAST_OUTER && locked(pl) ? 0 : q + 1;
    out.push(PATHS[seat][q]);
  }
  return out;
}

/* ------------------------------------------------------------------ tips */
const TIPS = {
  throw: 'Tap the brass plate (or swipe up) to throw the four cowries. Count the shells that land mouth up.',
  move: 'Tap a glowing piece to move it. Hold or hover to see where it lands.',
  locked: 'You need to capture a piece before entering the inner ring. Until then, this piece goes round the outer ring again.',
  safe: 'Crossed squares are safe. Nobody can be captured on them.',
  again: 'A 4 or an 8 (all shells mouth down) gives you another throw. So does a capture.',
};
let coachResolve = null;
function tip(key) {
  if (!settings.tips || settings.tipsSeen[key] || G.cfg.players[G.s.cur].kind !== 'human') return;
  settings.tipsSeen[key] = true; saveSettings();
  $('coachTxt').textContent = TIPS[key];
  $('coach').hidden = false;
}
$('coachOk').onclick = () => { sfx.tap(); $('coach').hidden = true; };

/* ------------------------------------------------------------------ the turn loop */
async function loop(token) {
  const live = () => G && G.token === token;
  const s = G.s;
  while (live() && s.winner === -1) {
    const pl = s.cur, P = G.cfg.players[pl], color = COLORS[P.color].base;
    updatePlayers();
    updateLock(pl);
    const human = P.kind === 'human';
    // ---- throw (online: the room throws; we only ask it to, on our turn)
    const online = G.cfg.mode === 'online', mine = online && pl === G.cfg.me;
    let ev = null;
    if (online) {
      if (G.online.resume) { ev = G.online.resume; G.online.resume = null; }
      else {
        if (mine) {
          setTray(true, `<i></i><b>Your throw</b>`, color);
          $('trayHint').textContent = 'Tap to throw';
          sfx.turn(); tip('throw');
          pendingThrow = () => { if (!NET?.send({ t: 'throw' })) toast('Reconnecting…'); };
        } else {
          setTray(false, `<i></i><b>${esc(P.name)}</b>is throwing…`, color);
        }
        if (P.kind !== 'bot') startTimer(pl, () => onTimeout('throw', pl));
        ev = await NET.next();
        if (!live()) return;
        pendingThrow = null; stopTimer();
        $('coach').hidden = true;
        if (ev.t !== 'threw' || ev.pl !== pl) { resync(); return; }
      }
    } else if (human) {
      setTray(true, `<i></i><b>${esc(P.name === 'You' ? 'Your throw' : P.name + "'s throw")}</b>`, color);
      $('trayHint').textContent = 'Tap to throw';
      if (G.cfg.mode === 'pass' || P.name === 'You') sfx.turn();
      tip('throw');
      startTimer(pl, () => onTimeout('throw', pl));
      await new Promise((r) => { pendingThrow = r; });
      stopTimer();
      if (!live()) return;
      $('coach').hidden = true;
    } else {
      setTray(false, `<i></i><b>${esc(P.name)}</b>is throwing…`, color);
      await wait(TUNING.pacing.think + rand() * TUNING.pacing.thinkJitter);
      if (!live()) return;
    }
    setTray(false, $('trayLabel').innerHTML, color);
    const sh = ev ? ev.shells : [0, 1, 2, 3].map(() => rand() < G.cfg.rules.p);
    const up = sh.filter(Boolean).length, roll = up || 8;
    G.shells = sh;
    $('rNum').textContent = ''; $('rTxt').textContent = '';
    await throwShells(sh);
    if (!live()) return;
    if (!ev?.resumed) s.throws++;
    G.stats.throws[pl]++;
    G.stats.rolls[roll] = (G.stats.rolls[roll] || 0) + 1;
    G.stats.rollsBy[pl][roll] = (G.stats.rollsBy[pl][roll] || 0) + 1;
    if (roll === 8) G.stats.eights[pl]++;
    if (roll === 4) G.stats.fours[pl]++;
    const rn = $('rNum');
    rn.textContent = roll; rn.classList.remove('pop'); void rn.offsetWidth; rn.classList.add('pop');
    const again = extraThrow(roll);
    $('rTxt').textContent = roll === 8 ? 'Ashta! All four mouth down' : `${up} mouth up`;
    $('rTxt').classList.toggle('hot', again);
    if (roll === 8) { say(pl, 'eight'); haptic(20); }
    if (again) { sfx.again(); tip('again'); }
    await wait(TUNING.pacing.afterThrow);
    if (!live()) return;

    // ---- move
    const moves = ev ? ev.moves : legalMoves(s, G.cfg.rules, roll);
    let captured = 0;
    if (!moves.length) {
      sfx.nope();
      toast(`${P.name === 'You' ? 'No move for you' : 'No move for ' + P.name} with a ${roll}`);
      await wait(900);
    } else {
      let k;
      const uniq = moves.length;
      let mv = null;
      if (online) {
        if (mine) {
          showOptions(pl, roll, moves);
          setTray(false, `<i></i><b>Your move</b>· ${roll} ${roll === 1 ? 'square' : 'squares'}`, color);
          tip('move');
          pendingMove = (kk) => { if (!NET?.send({ t: 'move', k: kk })) toast('Reconnecting…'); };
          refreshGhosts();
          if (moves.length === 1 && settings.auto) setTimeout(() => choose(moves[0]), reduced ? 100 : 650 * speed() + 150);
        } else setTray(false, `<i></i><b>${esc(P.name)}</b>is moving · ${roll}`, color);
        if (P.kind !== 'bot') startTimer(pl, () => onTimeout('move', pl, roll, moves));
        mv = await NET.next();
        if (!live()) return;
        pendingMove = null; stopTimer();
        if (mine) { clearOptions(); $('coach').hidden = true; }
        if (mv.t !== 'moved' || mv.pl !== pl) { resync(); return; }
        k = mv.k;
      } else if (human) {
        showOptions(pl, roll, moves);
        setTray(false, `<i></i><b>${esc(P.name === 'You' ? 'Your move' : P.name + "'s move")}</b>· ${roll} ${roll === 1 ? 'square' : 'squares'}`, color);
        tip('move');
        startTimer(pl, () => onTimeout('move', pl, roll, moves));
        if (uniq === 1 && settings.auto) {
          const p = new Promise((r) => { pendingMove = r; });
          setTimeout(() => choose(moves[0]), reduced ? 100 : 650 * speed() + 150);
          refreshGhosts();
          k = await p;
        } else {
          const p = new Promise((r) => { pendingMove = r; });
          refreshGhosts();
          k = await p;
        }
        stopTimer();
        if (!live()) return;
        clearOptions();
        $('coach').hidden = true;
      } else {
        await wait(250 + rand() * 250);
        k = moves.length === 1 ? moves[0] : G.bots[pl].choose(s, G.cfg.rules, roll, moves, rand);
      }
      captured = await animateMove(pl, k, roll);
      if (!live()) return;
      // The room's positions are the truth: if ours differ (should never happen), rebuild from the room.
      if (mv && mv.pos.some((x, j) => x !== s.pos[j])) { resync(); return; }
      if (mv) G.seq = mv.seq;
    }
    updatePlayers();
    if (hasWon(s, pl)) { s.winner = pl; break; }
    if (online && ev.seq != null) G.seq = Math.max(G.seq, ev.seq);
    if (!(again || (captured && G.cfg.rules.captureBonus))) s.cur = (s.cur + 1) % s.n;
    else if (moves.length || again) banner(captured ? 'Capture! Throw again' : 'Throw again');
    saveGame();
    await wait(again || captured ? 450 : 250);
  }
  if (live()) finish();
}

function updateLock(pl) {
  const P = G.cfg.players[pl];
  $('lockChip').hidden = !(P.kind === 'human' && locked(pl));
}

async function animateMove(pl, k, roll) {
  const g = G; // the game may be left while this animates
  const s = g.s, i = pl * PAWNS + k, from = s.pos[i];
  const steps = stepCells(pl, from, roll);
  const wraps = locked(pl) && from + roll > LAST_OUTER;
  // apply in the engine first, then animate toward the new layout
  const before = targets();
  pieceEls.forEach((el, j) => { el._from = before[j]; el._spot = before[j]; });
  const victims = [];
  const preKills = s.kills[pl];
  const prePos = s.pos.slice();
  const captured = movePawn(s, g.cfg.rules, k, roll);
  for (let j = 0; j < s.pos.length; j++) if (j !== i && prePos[j] !== s.pos[j]) victims.push(j);
  const after = targets();
  // others on the departure square re-cluster immediately
  pieceEls.forEach((el, j) => { if (j !== i && !victims.includes(j)) { el.style.transform = tf(after[j], unit()); el.style.zIndex = String(Math.round(after[j].y)); } });
  await hopAlong(i, steps, after[i]);
  pieceEls.forEach((el) => { el._spot = null; });
  const dest = s.pos[i];
  if (captured) {
    g.stats.caps[pl] += captured;
    sfx.capture(); haptic([20, 40, 30]);
    $('boardWrap').classList.remove('shake'); void $('boardWrap').offsetWidth; $('boardWrap').classList.add('shake');
    sparkle(steps[steps.length - 1], '#ff7a90', 16);
    await Promise.all(victims.map((j) => { g.stats.lost[(j / PAWNS) | 0]++; return flyHome(j, after[j]); }));
    say(pl, 'capture');
    victims.forEach((j) => say((j / PAWNS) | 0, 'captured'));
    if (preKills === 0 && g.cfg.rules.killToEnter && g.cfg.players[pl].kind === 'human') toast('Inner ring open!');
  } else if (dest < HOME && SAFE[PATHS[s.seat[pl]][dest]] && dest > 0) tip('safe');
  if (dest === HOME) { sfx.home(); haptic(25); sparkle(12, '#fff3cf', 18); say(pl, 'home'); }
  if (wraps && g.cfg.players[pl].kind === 'human') { tip('locked'); if (settings.tipsSeen.locked) toast('Round again: capture first to enter'); }
  layoutPieces(true);
  return captured;
}

/* ------------------------------------------------------------------ end of game */
function finish() {
  const s = G.s, w = s.winner, W = G.cfg.players[w];
  store.del('save');
  updatePlayers();
  setTray(false, '', '#000');
  const youWon = G.cfg.mode === 'bot' ? w === 0 : G.cfg.mode === 'online' ? w === G.cfg.me : true;
  let levelHtml = '';
  if (G.cfg.mode === 'bot' || G.cfg.vsBot) {
    // Every game against the computer is rated (D-013), including a quick match filled with a computer player (D-023).
    const meI = G.cfg.mode === 'bot' ? 0 : G.cfg.me;
    const before = profile.rating, wasProv = isProvisional(profile);
    G.ratingBefore = before;
    if (!profile.history.length) store.set('ratingStart', before);
    const bots = G.cfg.players.filter((p) => p.kind === 'bot');
    const opp = bots.reduce((a, p) => a + (p.rating ?? botRating(p.skill, p.personality)), 0) / bots.length;
    recordGame(profile, { botRating: opp, won: w === meI, players: s.n });
    saveProfile();
    const d = profile.rating - before;
    levelHtml = `<div class="lv"><span class="from">${before}</span><span class="arr">→</span><b id="rtNow" data-from="${before}" data-to="${profile.rating}">${before}</b><span class="delta ${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${d > 0 ? '+' : d < 0 ? '−' : '±'}${Math.abs(d)}</span></div>
      ${sparkSVG(ratingHistory())}
      <p class="rnote">${isProvisional(profile) ? `Provisional rating: settles after ${TUNING.adaptive.provisionalGames} games` : wasProv ? 'Your rating is now established' : `Best ${profile.best}`} · vs ${bots.length > 1 ? 'average ' : ''}${Math.round(opp)}</p>`;
  }
  sendStats(w, youWon, levelHtml ? G.ratingBefore : null);
  const stats = store.get('stats', []);
  stats.push({ t: Date.now(), mode: G.cfg.mode, diff: G.cfg.diff, n: s.n, winner: W.kind === 'human' ? 'human' : W.character, throws: s.throws, caps: G.stats.caps, rating: profile.rating });
  store.set('stats', stats.slice(-100));

  $('finAvatar').innerHTML = W.kind === 'bot' ? avatarSVG(W.character, W.color) : humanAvatarSVG(W.color, W.name === 'You' ? 'You' : W.name);
  $('finH').textContent = G.cfg.mode !== 'pass' ? (youWon ? 'You win!' : `${W.name} wins`) : `${W.name} wins!`;
  $('finSub').textContent = W.kind === 'bot' ? `“${pickOne(CHARACTERS[W.character].lines.win)}”` : 'All four pieces home.';
  $('finLevel').hidden = !levelHtml;
  $('finLevel').innerHTML = levelHtml;
  const me = G.cfg.mode === 'bot' ? 0 : G.cfg.mode === 'online' ? G.cfg.me : w;
  $('rematchBtn').textContent = G.cfg.mode === 'online' ? (G.cfg.quick ? 'Find another match' : 'Back to the room') : 'Play again';
  $('finStats').innerHTML = [
    [s.throws, 'throws'], [G.stats.caps[me], 'captures'], [G.stats.lost[me], 'lost'], [G.stats.eights[me] + G.stats.fours[me], '4s and 8s'],
  ].map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('');
  setTimeout(() => {
    openSheet('final');
    if (youWon) { sfx.win(); petals(); } else sfx.lose();
    if (W.kind === 'bot') say(w, 'win');
    const rt = $('rtNow');
    if (rt) {
      const a = +rt.dataset.from, b = +rt.dataset.to, t0 = performance.now(), dur = reduced ? 1 : 1100;
      const step = (now) => { const k = Math.min(1, (now - t0) / dur), e = 1 - (1 - k) ** 3; rt.textContent = Math.round(a + (b - a) * e); if (k < 1) requestAnimationFrame(step); };
      setTimeout(() => requestAnimationFrame(step), 350);
    }
  }, 700);
}
$('rematchBtn').onclick = () => {
  sfx.tap(); stopPetals();
  if (G?.cfg.mode === 'online' && G.cfg.quick) { closeSheet(); G = null; leaveRoom(); findMatch(); return; }
  if (G?.cfg.mode === 'online') { closeSheet(); G = null; if (ROOM?.host === MYPID) NET?.send({ t: 'again' }); showLobby(); return; }
  const cfg = G.cfg.mode === 'bot' ? buildConfig() : G.cfg; startGame(cfg); };
$('homeBtn').onclick = () => { sfx.tap(); stopPetals(); closeSheet(); if (G?.cfg.mode === 'online') leaveRoom(); G = null; show('home'); };

/** One anonymous summary of the finished game (D-014). */
function sendStats(w, youWon, ratingBefore) {
  const s = G.s, c = G.cfg, st = G.stats;
  const per = c.players.map((p, i) => ({ kind: c.mode === 'online' && p.kind !== 'bot' ? (i === c.me ? 'human' : 'remote') : p.kind, pers: p.personality, skill: p.skill, rating: p.rating, throws: st.throws[i], rolls: st.rollsBy?.[i] ?? null, caps: st.caps[i], lost: st.lost[i], home: [...s.pos.slice(i * PAWNS, i * PAWNS + PAWNS)].filter((x) => x === HOME).length }));
  Stats.recordGame({
    mode: c.mode, diff: c.diff ?? null, n: s.n, p: c.rules.p, kill: c.rules.killToEnter,
    winner: w, won: c.mode === 'pass' ? null : youWon, firstPlayer: st.firstPlayer,
    ratingBefore, ratingAfter: ratingBefore != null ? profile.rating : null, gamesPlayed: profile.games, provisional: isProvisional(profile),
    throws: s.throws, secs: Math.round(playedMs() / 1000), timeouts: st.timeouts, rolls: st.rolls,
    resumed: !!st.resumed, players: per,
  });
}

/* marigold and rose petals */
let petalRAF = 0;
function petals() {
  if (reduced) return;
  const cv = $('petals'), ctx = cv.getContext('2d'), dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
  const cols = ['#f3a21b', '#ffc93c', '#ff8a1f', '#e8336f', '#ffd36b', '#fff3cf'];
  const ps = Array.from({ length: 150 }, () => ({ x: rand() * cv.width, y: (rand() * 0.45 - 0.35) * cv.height, vx: (rand() - 0.5) * 1.2 * dpr, vy: (1.2 + rand() * 2.2) * dpr, r: (5 + rand() * 7) * dpr, a: rand() * 6, va: (rand() - 0.5) * 0.12, c: pickOne(cols), w: rand() * 6 }));
  const t0 = performance.now();
  cancelAnimationFrame(petalRAF);
  const draw = (t) => {
    ctx.clearRect(0, 0, cv.width, cv.height);
    for (const p of ps) {
      p.x += p.vx + Math.sin((t / 600) + p.w) * 0.6 * dpr; p.y += p.vy; p.a += p.va;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.scale(1, 0.55 + 0.45 * Math.sin(t / 300 + p.w));
      ctx.fillStyle = p.c; ctx.beginPath(); ctx.ellipse(0, 0, p.r, p.r * 0.55, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff40'; ctx.beginPath(); ctx.ellipse(-p.r * 0.3, -p.r * 0.1, p.r * 0.35, p.r * 0.18, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    if (t - t0 < 6000) petalRAF = requestAnimationFrame(draw); else ctx.clearRect(0, 0, cv.width, cv.height);
  };
  petalRAF = requestAnimationFrame(draw);
}
function stopPetals() { cancelAnimationFrame(petalRAF); const cv = $('petals'); cv.getContext('2d').clearRect(0, 0, cv.width, cv.height); }

/* ------------------------------------------------------------------ pause, settings */
$('pauseBtn').onclick = () => { sfx.tap(); paused = true; $('restartBtn').hidden = G?.cfg.mode === 'online'; openSheet('pause'); };
$('restartBtn').onclick = () => { sfx.tap(); const cfg = G.cfg.mode === 'bot' ? buildConfig() : G.cfg; startGame(cfg); };
$('quitBtn').onclick = () => { sfx.tap(); saveGame(); stopTimer(); closeSheet(); if (G?.cfg.mode === 'online') leaveRoom(); G = null; pendingThrow = pendingMove = null; show('home'); };
function updateSoundBtn() {
  $('soundBtn').innerHTML = settings.sound
    ? '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4zM16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    : '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4zM17 9l5 6M22 9l-5 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  $('soundBtn').setAttribute('aria-label', settings.sound ? 'Sound on' : 'Sound off');
}
$('soundBtn').onclick = () => { settings.sound = !settings.sound; setSound(settings.sound); saveSettings(); updateSoundBtn(); unlockAudio(); sfx.tap(); };
function renderSettings() {
  const sw = (id, v) => $(id).setAttribute('aria-checked', String(!!v));
  sw('sSound', settings.sound); sw('sHaptic', settings.haptic); sw('sAuto', settings.auto); sw('sTips', settings.tips); sw('sStats', settings.shareStats);
  $('statsId').textContent = 'Stats ID: ' + Stats.installId().slice(0, 8);
  $('forgetStats').textContent = 'Delete'; $('forgetStats').dataset.sure = '';
  for (const b of $('sSpeed').querySelectorAll('button')) {
    b.setAttribute('aria-pressed', String(+b.dataset.v === settings.speed));
    b.onclick = () => { sfx.tap(); settings.speed = +b.dataset.v; saveSettings(); renderSettings(); };
  }
  $('lvlNow').textContent = profile.games ? `${profile.rating}${isProvisional(profile) ? ' (provisional)' : ''} after ${profile.games} game${profile.games === 1 ? '' : 's'} · best ${profile.best}` : 'No games yet';
  $('ratingSpark').innerHTML = sparkSVG(ratingHistory(), 300, 56);
  $('resetLvl').textContent = 'Reset';
}
const toggle = (id, key, after) => { $(id).onclick = () => { settings[key] = !settings[key]; saveSettings(); after && after(); renderSettings(); sfx.tap(); }; };
toggle('sSound', 'sound', () => { setSound(settings.sound); updateSoundBtn(); });
toggle('sHaptic', 'haptic', () => haptic(15));
toggle('sAuto', 'auto');
toggle('sTips', 'tips', () => { if (settings.tips) settings.tipsSeen = {}; });
toggle('sStats', 'shareStats', () => { if (!settings.shareStats) Stats.clearQueue(); else Stats.flush(); });
$('forgetStats').onclick = async () => {
  const b = $('forgetStats');
  if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Sure?'; return; }
  b.disabled = true; b.textContent = 'Deleting…';
  const ok = await Stats.forgetMe();
  b.disabled = false; b.dataset.sure = ''; b.textContent = 'Delete';
  toast(ok ? 'Your game stats were deleted' : 'Could not reach the server. Try again when online.');
};
$('resetLvl').onclick = () => {
  const b = $('resetLvl');
  if (b.textContent === 'Reset') { b.textContent = 'Sure?'; return; }
  profile = newProfile(); store.set('ratingStart', null); saveProfile(); renderSettings(); toast('Rating reset to ' + profile.rating);
};

/* ------------------------------------------------------------------ how to play */
function renderHowto() {
  const o = throwOdds(0.4);
  const mini = (cells, extra = '') => `<svg viewBox="0 0 560 560" width="150" height="150">${boardSVG({ 0: COLORS[0].base }).replace(/<\/?svg[^>]*>/g, '')}${cells}${extra}</svg>`;
  const at = (cell, ci, dx = 0) => { const c = cellCenter(cell); return `<g transform="translate(${c.x - 25 + dx} ${c.y - 60}) scale(1)">${pieceSVG(ci).replace(/<\/?svg[^>]*>/g, '')}</g>`; };
  const path = PATHS[0].map((cell, i) => { const c = cellCenter(cell); return `${i ? 'L' : 'M'}${c.x} ${c.y}`; }).join('');
  const cards = [
    { h: 'Throw the cowries', p: 'Count the shells that land mouth up: that\'s your move. None up counts as 8. A 4 or an 8 gives another throw.',
      pic: `<div class="oddsbars">${THROWS.map((v) => `<div><b>${v}</b><span style="width:${(o[v] * 100 / 0.35) * 100 / 100}%"></span><em>${Math.round(o[v] * 100)}%</em></div>`).join('')}</div>` },
    { h: 'Race round the board', p: 'Start on your crossed square, go once round the outside, then wind the inner ring the other way to the centre.',
      pic: mini('', `<path d="${path}" fill="none" stroke="#7ee0d6" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="2 16" opacity=".95"/>${at(22, 0)}`) },
    { h: 'Capture', p: 'Land on a rival on a plain square to send it back to its start, and throw again. Crossed squares are safe for everyone.',
      pic: mini(at(23, 1) + at(22, 0, 0), `<path d="M300 520 Q 360 470 380 525" fill="none" stroke="#ff7a90" stroke-width="6" stroke-dasharray="8 6" marker-end=""/>`) },
    { h: 'Open the inner ring', p: 'You must capture at least once before any piece can enter the inner ring. Until then, pieces keep circling the outside.',
      pic: mini(at(16, 0) + at(11, 0), `<rect x="136" y="136" width="288" height="288" fill="#000" opacity=".35"/>`) },
    { h: 'Bring all four home', p: 'Reaching the centre needs the exact count. First player with all four pieces home wins.',
      pic: mini([0, 1, 2, 3].map((i) => { const c = cellCenter(12); return `<g transform="translate(${c.x - 37 + (i % 2) * 24} ${c.y - 62 + Math.floor(i / 2) * 22}) scale(.55)">${pieceSVG(0).replace(/<\/?svg[^>]*>/g, '')}</g>`; }).join('')) },
  ];
  $('cards').innerHTML = cards.map((c) => `<article class="card"><div class="pic">${c.pic}</div><h3>${c.h}</h3><p>${c.p}</p></article>`).join('');
  $('cDots').innerHTML = cards.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('');
  const go = (d) => { const w = $('cards').clientWidth + 12, i = Math.round($('cards').scrollLeft / w); $('cards').scrollTo({ left: Math.max(0, Math.min(cards.length - 1, i + d)) * w, behavior: 'smooth' }); };
  $('cPrev').onclick = () => go(-1); $('cNext').onclick = () => go(1);
  $('cards').onkeydown = (e) => { if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); };
  $('cards').onscroll = () => { const i = Math.round($('cards').scrollLeft / ($('cards').clientWidth + 12)); [...$('cDots').children].forEach((d, j) => d.classList.toggle('on', j === i)); };
}

/* ------------------------------------------------------------------ online rooms (D-021) */
let NET = null, ROOM = null, MYPID = null;
const online = Object.assign({ name: '', color: 0, p: 0.4, kill: true }, store.get('online', {}));
let MATCH = null, matchT = 0;
const saveOnline = () => store.set('online', online);
const ERRORS = {
  full: 'That room is full (4 players).', started: 'That game has already started.', 'no-room': 'No room with that code. Check it and try again.',
  'need-two': 'You need at least 2 players to start.', 'not-host': 'Only the room’s host can do that.', color: 'Someone already has that colour.',
  'create-failed': 'Could not create a room. Check your connection.', busy: 'Could not create a room. Try again.',
  quick: 'Quick match rooms start by themselves.',
};
const setUrlRoom = (code) => { try { const u = new URL(location.href); if (code) u.searchParams.set('room', code); else u.searchParams.delete('room'); history.replaceState(null, '', u); } catch { /* ignore */ } };
const inviteLink = (code) => `${serverBase()}/?room=${code}`;

const panel = (id) => { for (const k of ['onStart', 'onQueue', 'onLobby']) $(k).hidden = k !== id; };
function openOnline(code) {
  if (NET && ROOM) { showLobby(); return; }
  if (MATCH) { show('online'); panel('onQueue'); return; }
  show('online');
  panel('onStart');
  if (code) $('onCode').value = code;
  renderOnlineStart();
}
function renderOnlineStart() {
  $('onName').value = online.name;
  $('onSwatch').innerHTML = COLORS.map((c, i) => `<button class="swatch" role="radio" aria-checked="${online.color === i}" aria-label="${c.name}" data-c="${i}">${pieceSVG(i)}</button>`).join('');
  for (const b of $('onSwatch').querySelectorAll('.swatch')) b.onclick = () => { sfx.tap(); online.color = +b.dataset.c; saveOnline(); renderOnlineStart(); };
  for (const b of $('onShell').querySelectorAll('button')) { b.setAttribute('aria-pressed', String(+b.dataset.v === online.p)); b.onclick = () => { sfx.tap(); online.p = +b.dataset.v; saveOnline(); renderOnlineStart(); }; }
  $('onKill').setAttribute('aria-checked', String(online.kill));
}

/* quick match (D-022) */
$('qmFind').onclick = () => { unlockAudio(); sfx.tap(); if (needName()) return; findMatch(); };
$('qmCancel').onclick = () => { sfx.tap(); stopMatch(); openOnline(); };
function findMatch() {
  stopMatch();
  show('online'); panel('onQueue');
  $('qmShells').innerHTML = [true, false, true, false].map((up) => `<span>${shellSVG(up)}</span>`).join('');
  $('qmTitle').textContent = 'Looking for a player…';
  $('qmHint').textContent = 'Connecting…';
  // Quick match is one on one. If nobody turns up, the server seats a computer player at your level (D-023).
  let fillAt = Date.now() + TUNING.online.matchFillSeconds * 1000;
  const hint = () => {
    const secs = Math.max(0, Math.ceil((fillAt - Date.now()) / 1000));
    $('qmHint').textContent = secs > 0 ? `If nobody is free in ${secs}s, you'll play a computer opponent at your level.` : 'Finding you a computer opponent at your level…';
  };
  matchT = setInterval(() => { if (MATCH?.ws?.readyState === 1) hint(); }, 1000);
  MATCH = new MatchLink({ rating: profile.rating, streak: profile.streak }, {
    queue: (m) => { if (m.fillIn != null) fillAt = Date.now() + m.fillIn; hint(); },
    status: (st) => { if (st === 'reconnecting') $('qmHint').textContent = 'Connection lost. Reconnecting…'; },
    matched: (code, bot) => { clearInterval(matchT); MATCH = null; sfx.again(); haptic(30); $('qmTitle').textContent = bot ? 'Computer opponent ready' : 'Match found!'; joinRoom(code, true); },
  });
}
function stopMatch() { clearInterval(matchT); MATCH?.cancel(); MATCH = null; }
$('onName').oninput = (e) => { online.name = e.target.value.slice(0, 14); saveOnline(); };
$('onCode').oninput = (e) => { e.target.value = cleanCode(e.target.value); $('onMsg').textContent = ''; };
$('onCode').onkeydown = (e) => { if (e.key === 'Enter') $('onJoin').click(); };
$('onKill').onclick = () => { sfx.tap(); online.kill = !online.kill; saveOnline(); renderOnlineStart(); };
const needName = () => { if (online.name.trim()) return false; $('onMsg').textContent = 'Type your name first, so friends know who you are.'; $('onName').focus(); return true; };
$('onCreate').onclick = async () => {
  unlockAudio(); sfx.tap();
  if (needName()) return;
  $('onCreate').disabled = true; $('onMsg').textContent = '';
  try { joinRoom(await createRoom({ p: online.p, kill: online.kill })); }
  catch (e) { $('onMsg').textContent = ERRORS[e.message] || ERRORS['create-failed']; }
  $('onCreate').disabled = false;
};
$('onJoin').onclick = async () => {
  unlockAudio(); sfx.tap();
  const code = cleanCode($('onCode').value);
  if (!CODE_RE.test(code)) { $('onMsg').textContent = 'A room code is 5 letters or numbers.'; return; }
  if (needName()) return;
  $('onJoin').disabled = true;
  const ok = await roomExists(code);
  $('onJoin').disabled = false;
  if (ok === false) { $('onMsg').textContent = ERRORS['no-room']; return; }
  if (ok === null) { $('onMsg').textContent = 'Could not reach the game server. Check your connection.'; return; }
  joinRoom(code);
};
$('onBack').onclick = () => { sfx.tap(); stopMatch(); if (NET && $('onStart').hidden) leaveRoom(); show('home'); };
$('lbLeave').onclick = () => { sfx.tap(); leaveRoom(); openOnline(); };
$('lbStart').onclick = () => {
  unlockAudio(); sfx.tap();
  if (ROOM?.phase === 'done') NET?.send({ t: 'again' });
  else NET?.send({ t: 'start' });
};
$('lbShare').onclick = async () => {
  sfx.tap();
  const code = ROOM?.code, url = inviteLink(code), text = `Play Ishto with me! Room ${code}`;
  try {
    if (navigator.share) { await navigator.share({ title: 'Ishto', text, url }); return; }
    await navigator.clipboard.writeText(`${text}: ${url}`); toast('Invite link copied');
  } catch { toast(`Room code: ${code}`); }
};

function joinRoom(code, quick = false) {
  NET?.close();
  ROOM = null; MYPID = null;
  setUrlRoom(code);
  NET = new RoomLink(code, { name: online.name.trim(), color: online.color }, {
    you: (pid) => { MYPID = pid; },
    room: onRoom,
    presence: (m) => { const p = ROOM?.players.find((x) => x.pid === m.pid); if (p) { p.on = m.on; markAway(); if (!$('onLobby').hidden) renderLobby(); } },
    error: (code) => {
      if (code === 'match-lost') { NET?.close(); NET = null; ROOM = null; setUrlRoom(null); toast('A player didn’t arrive. Searching again…', 2600); findMatch(); return; }
      if (code === 'started' || code === 'full') { NET?.close(); NET = null; ROOM = null; setUrlRoom(null); openOnline(); }
      const msg = ERRORS[code];
      if (msg) { if (!$('onStart').hidden) $('onMsg').textContent = msg; else toast(msg, 2600); }
    },
    status: (st) => {
      if (st === 'reconnecting' && G?.cfg.mode === 'online') toast('Connection lost. Reconnecting…', 2500);
      if (st === 'replaced') { toast('This room is open on another screen', 3000); NET = null; ROOM = null; if (G?.cfg.mode === 'online') { G = null; } openOnline(); }
      if (st === 'gone') { toast('That room has closed', 2600); NET = null; ROOM = null; setUrlRoom(null); if (G?.cfg.mode === 'online') G = null; openOnline(); }
      if (!$('onLobby').hidden) renderLobby();
    },
  });
  if (quick) { setUrlRoom(null); return; } // straight into the game when everyone has arrived
  showLobby();
}
function leaveRoom() {
  NET?.leave(); NET = null; ROOM = null; MYPID = null;
  setUrlRoom(null);
}
function showLobby() {
  show('online');
  if (ROOM?.quick && ROOM.phase === 'lobby') { panel('onQueue'); $('qmTitle').textContent = 'Match found!'; $('qmHint').textContent = 'Waiting for everyone to arrive…'; return; }
  panel('onLobby');
  renderLobby();
}
function renderLobby() {
  const R = ROOM;
  $('lbCode').textContent = R?.code || NET?.code || '·····';
  const players = R?.players || [];
  $('lbCount').textContent = R ? `${players.length} of 4` : '';
  $('lbPlayers').innerHTML = players.map((p) => `<div class="lp ${p.on ? '' : 'off'}">${pieceSVG(p.color)}<span><b>${esc(p.name)}${p.pid === MYPID ? ' (you)' : ''}</b><br><small>${p.pid === R.host ? 'Host' : 'Player'}${p.on ? '' : ' · away'}</small></span><span></span></div>`).join('')
    + (R && players.length < 4 && R.phase === 'lobby' ? `<div class="lp wait">${players.length < 2 ? 'Waiting for a friend to join…' : 'Room for more players'}</div>` : '');
  const mine = players.find((p) => p.pid === MYPID);
  const used = new Set(players.filter((p) => p !== mine).map((p) => p.color));
  $('lbSwatch').innerHTML = COLORS.map((c, i) => `<button class="swatch" role="radio" aria-checked="${mine?.color === i}" aria-label="${c.name}" data-c="${i}" ${used.has(i) ? 'disabled style="opacity:.25"' : ''}>${pieceSVG(i)}</button>`).join('');
  for (const b of $('lbSwatch').querySelectorAll('.swatch')) b.onclick = () => { if (b.disabled) return; sfx.tap(); online.color = +b.dataset.c; saveOnline(); NET?.send({ t: 'color', c: +b.dataset.c }); };
  const host = R && R.host === MYPID && !R.quick;
  for (const id of ['lbRoomCard', 'lbColourH', 'lbSwatch']) $(id).hidden = !!R?.quick;
  $('lbRules').textContent = R ? `Shells: ${R.rules.p === 0.5 ? 'fair 50/50' : 'realistic'} · ${R.rules.killToEnter ? 'capture before the inner ring' : 'inner ring always open'}` : '';
  const conn = NET?.state;
  $('lbHint').textContent = !R ? (conn === 'reconnecting' ? 'Reconnecting…' : 'Connecting…')
    : R.quick && R.phase === 'done' ? 'Game over. Find another match from the Play online screen.'
    : R.phase === 'done' ? (host ? 'Game over. Start a new game when everyone is back.' : 'Game over. Waiting for the host to start again.')
    : host ? (players.length < 2 ? 'Share the code. You can start once a friend joins.' : 'Everyone in? Start when ready.')
    : 'Waiting for the host to start the game.';
  $('lbStart').hidden = !host;
  $('lbStart').textContent = R?.phase === 'done' ? 'New game' : 'Start game';
  $('lbStart').disabled = !host || (R.phase === 'lobby' && players.length < 2);
}
function markAway() {
  if (G?.cfg.mode !== 'online' || !ROOM) return;
  G.cfg.players.forEach((p, i) => { const r = ROOM.players.find((x) => x.pid === p.pid); $('pl' + i)?.classList.toggle('away', !!r && (!r.on || r.left)); });
}

function onRoom(R) {
  ROOM = R;
  if (R.phase === 'play') {
    const inSync = G?.cfg.mode === 'online' && G.cfg.code === R.code && G.cfg.gameNo === R.games && NET.lastSeq === R.seq;
    if (!inSync) startOnline(R);
    else markAway();
    return;
  }
  if (R.phase === 'done' && G?.cfg.mode === 'online' && G.s.winner === -1) {
    // We missed the end (reconnected after it): show the final positions.
    startOnline(R); return;
  }
  if (G?.cfg.mode === 'online' && R.phase === 'lobby') { G = null; closeSheet(); stopPetals(); }
  if (!G) showLobby();
}

/** Start (or rebuild after a reconnect) the room's game from its snapshot. */
function startOnline(R) {
  const me = R.players.findIndex((p) => p.pid === MYPID);
  if (me < 0) return;
  const players = R.players.map((p, i) => p.bot && CHARACTERS[p.bot.character]
    ? { kind: 'bot', name: CHARACTERS[p.bot.character].name, character: p.bot.character, personality: p.bot.character, skill: p.bot.skill, rating: p.bot.rating, color: p.color, pid: p.pid }
    : { kind: i === me ? 'human' : 'remote', name: i === me ? 'You' : p.name, color: p.color, pid: p.pid });
  const others = players.filter((_, i) => i !== me);
  const cfg = { mode: 'online', quick: !!R.quick, vsBot: others.length > 0 && others.every((p) => p.kind === 'bot'), code: R.code, gameNo: R.games, me, n: R.game.n, seats: R.game.seat, rules: R.rules, players };
  NET.clearEvents();
  NET.lastSeq = R.seq;
  const fresh = R.game.throws === 0 && R.step === 'throw';
  const resume = R.step === 'move' ? { t: 'threw', pl: R.game.cur, shells: R.shells, roll: R.roll, moves: R.moves, seq: R.seq, resumed: true } : null;
  startGame(cfg, fresh ? { state: R.game, seq: R.seq, fresh: true } : { state: R.game, seq: R.seq, resume });
  if (fresh) banner(`${R.game.cur === me ? 'You throw' : R.players[R.game.cur].name + ' throws'} first`);
  markAway();
  if (R.phase === 'done' && R.game.winner >= 0) { G.token = Symbol('done'); stopTimer(); pendingThrow = pendingMove = null; G.s.winner = R.game.winner; finish(); }
}
function resync() {
  if (!G) return;
  G.token = Symbol('resync');
  if (NET) { NET.lastSeq = -1; NET.send({ t: 'sync' }); }
}

/* ------------------------------------------------------------------ start */
document.addEventListener('visibilitychange', () => { if (document.hidden) saveGame(); });
show('home');
{ const rc = cleanCode(new URLSearchParams(location.search).get('room')); if (CODE_RE.test(rc)) { store.set('seenHowto', true); openOnline(rc); if (online.name.trim()) $('onJoin').click(); } }
if (!store.get('seenHowto', false)) { store.set('seenHowto', true); setTimeout(() => openSheet('howto'), 600); }
// Android back button (app only): close a sheet, pause a game, or step back to home.
onBackButton(() => {
  if (openSheetId === 'final') { $('homeBtn').click(); return true; }
  if (openSheetId) { sfx.tap(); closeSheet(); return true; }
  const on = document.querySelector('.screen.on')?.id;
  if (on === 'play') { $('pauseBtn').click(); return true; }
  if (on === 'online') { $('onBack').click(); return true; }
  if (on && on !== 'home') { sfx.tap(); show('home'); return true; }
  return false;
});
if (isNative) console.info(`[ishto] ready on ${platform}`);  // the Android CI smoke test looks for this line
window.__ishto = { get G() { return G; }, get options() { return currentOptions; }, get room() { return ROOM; }, startGame, buildConfig, setup, settings, choose, doThrowInput, petals };
try { screen.orientation?.lock?.('portrait').catch(() => {}); } catch {}
