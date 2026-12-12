// Turns raw game records (game/stats.js) into the numbers we tune from.
// Runs in the ops Worker (server/, the /admin page's numbers) and in Node (sim/ops-report.js, tests).
import { throwOdds, THROWS } from './engine.js';
import { firstChance } from './adaptive.js';

/** Rows with the game record nested under `data` ({id, iid, app, plat, created_at, data}) or flat records -> flat records. */
export function normalize(rows) {
  return rows.map((r) => (r.data && typeof r.data === 'object' ? { ...r.data, id: r.id, iid: r.iid, app: r.app, plat: r.plat, ts: r.data.ts || r.created_at } : r))
    .filter((r) => r && r.v >= 1 && Array.isArray(r.players));
}

/** Wilson 95% interval for k successes in n. */
export function wilson(k, n, z = 1.96) {
  if (!n) return [0, 0];
  const p = k / n, d = 1 + (z * z) / n, c = p + (z * z) / (2 * n), m = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [(c - m) / d, (c + m) / d];
}
const logit = (p) => 400 * Math.log10(p / (1 - p));
const clampP = (p) => Math.min(0.97, Math.max(0.03, p));
const median = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

/** Chance the human was expected to win this game, from ratings (null if unknown). */
export function expectedWin(r) {
  if (r.mode !== 'bot' || r.ratingBefore == null) return null;
  const bots = r.players.filter((p) => p.kind === 'bot' && p.rating != null);
  if (!bots.length) return null;
  return firstChance(r.ratingBefore, mean(bots.map((b) => b.rating)), r.n);
}

/** Upper tail of chi-square with df degrees of freedom (Wilson-Hilferty approximation). */
function chiP(x, df) {
  if (x <= 0) return 1;
  const z = (Math.cbrt(x / df) - (1 - 2 / (9 * df))) / Math.sqrt(2 / (9 * df));
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const nd = Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI);
  const tail = nd * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? tail : 1 - tail;
}

function rateRow(label, games, extra = {}) {
  const k = games.filter((g) => g.won).length, n = games.length;
  const rate = n ? k / n : 0;
  // Compare with the ratings' prediction only for settled players: a provisional rating
  // lags the player's real strength and would make every bot look mis-rated.
  const est = games.filter((g) => g.gamesPlayed > 10 && expectedWin(g) != null);
  const exp = est.length ? mean(est.map(expectedWin)) : null;
  const estRate = est.length ? est.filter((g) => g.won).length / est.length : null;
  // Rating shift that would bring the model in line with what players actually got:
  // positive = players win more than the ratings predict (bots in this group are weaker than rated).
  const shift = exp != null && est.length >= 30 ? Math.round(logit(clampP(estRate)) - logit(clampP(exp))) : null;
  return { label, n, wins: k, rate, ci: wilson(k, n), expected: exp, settledRate: estRate, settledN: est.length, shift, ...extra };
}

/**
 * Everything the admin page shows. opts.targetWin is the adaptive target (TUNING.adaptive.targetWin).
 */
export function aggregate(records, { targetWin = 0.55 } = {}) {
  const all = records;
  const bot = all.filter((r) => r.mode === 'bot');
  const installs = new Map();
  for (const r of all) { if (!installs.has(r.iid)) installs.set(r.iid, []); installs.get(r.iid).push(r); }
  for (const list of installs.values()) list.sort((a, b) => String(a.ts).localeCompare(String(b.ts)));

  // ---- overview
  const perInstall = [...installs.values()].map((l) => l.length);
  const bands = [[1, 1], [2, 4], [5, 9], [10, 24], [25, Infinity]];
  const overview = {
    games: all.length, installs: installs.size, botGames: bot.length, passGames: all.length - bot.length,
    medianSecs: median(all.map((r) => r.secs).filter((x) => x > 0)), medianThrows: median(all.map((r) => r.throws)),
    gamesPerInstall: bands.map(([a, b]) => ({ label: b === Infinity ? `${a}+` : a === b ? `${a}` : `${a}–${b}`, n: perInstall.filter((x) => x >= a && x <= b).length })),
    resumedShare: all.length ? all.filter((r) => r.resumed).length / all.length : 0,
    timeoutsPerGame: mean(all.map((r) => r.timeouts || 0)),
    platforms: count(all, (r) => r.plat), versions: count(all, (r) => r.app),
    first: all.length ? all.reduce((a, r) => (String(r.ts) < a ? String(r.ts) : a), '9') : null,
    last: all.length ? all.reduce((a, r) => (String(r.ts) > a ? String(r.ts) : a), '') : null,
  };

  // ---- human win rate by difficulty and by table size
  const diffs = ['adaptive', 'easy', 'medium', 'hard', 'expert'];
  const byDiff = diffs.map((d) => rateRow(d, bot.filter((r) => r.diff === d))).filter((x) => x.n);
  const byPlayers = [2, 3, 4].map((n) => rateRow(`${n} players`, bot.filter((r) => r.n === n), { fair: 1 / n })).filter((x) => x.n);
  const byPersonality = ['balanced', 'camper', 'runner', 'hunter'].map((p) => rateRow(p, bot.filter((r) => r.n === 2 && r.players[1]?.pers === p))).filter((x) => x.n);

  // ---- calibration: predicted vs actual, in 10-point buckets of expected win chance
  const calib = [];
  for (let b = 0; b < 10; b++) {
    const g = bot.filter((r) => { const e = expectedWin(r); return e != null && e >= b / 10 && e < (b + 1) / 10; });
    if (g.length) calib.push({ lo: b / 10, hi: (b + 1) / 10, n: g.length, expected: mean(g.map(expectedWin)), rate: g.filter((r) => r.won).length / g.length, ci: wilson(g.filter((r) => r.won).length, g.length) });
  }
  const brier = mean(bot.map((r) => { const e = expectedWin(r); return e == null ? null : (e - (r.won ? 1 : 0)) ** 2; }).filter((x) => x != null));

  // ---- adaptive matching: does each player settle near the target?
  const adaptivePlayers = [];
  for (const [iid, list] of installs) {
    const a = list.filter((r) => r.mode === 'bot' && r.diff === 'adaptive');
    if (a.length < 10) continue;
    const settled = a.slice(10);
    let run = 0, worst = 0;
    for (const r of a) { run = r.won ? 0 : run + 1; worst = Math.max(worst, run); }
    adaptivePlayers.push({ iid, games: a.length, rate: settled.length ? settled.filter((r) => r.won).length / settled.length : null, worstRun: worst, rating: a[a.length - 1].ratingAfter });
  }
  const settledRates = adaptivePlayers.map((p) => p.rate).filter((x) => x != null);
  const adaptive = {
    target: targetWin,
    overall: rateRow('adaptive', bot.filter((r) => r.diff === 'adaptive')),
    players: adaptivePlayers.length,
    rateBands: [[0, 0.35], [0.35, 0.45], [0.45, 0.5], [0.5, 0.6], [0.6, 0.7], [0.7, 1.01]].map(([lo, hi]) => ({ label: `${Math.round(lo * 100)}–${Math.min(100, Math.round(hi * 100))}%`, n: settledRates.filter((x) => x >= lo && x < hi).length })),
    medianWorstRun: median(adaptivePlayers.map((p) => p.worstRun)),
    worstRunOver7: adaptivePlayers.filter((p) => p.worstRun > 7).length,
  };

  // ---- ratings
  const latest = [...installs.values()].map((l) => [...l].reverse().find((r) => r.ratingAfter != null)?.ratingAfter).filter((x) => x != null);
  const ratingHist = [];
  for (let lo = 800; lo < 1700; lo += 50) ratingHist.push({ label: String(lo), n: latest.filter((x) => x >= lo && x < lo + 50).length });
  const drift = [[1, 1], [2, 5], [6, 10], [11, 20], [21, 50], [51, Infinity]].map(([a, b]) => {
    const g = bot.filter((r) => r.gamesPlayed >= a && r.gamesPlayed <= b && r.ratingAfter != null);
    return { label: b === Infinity ? `${a}+` : a === b ? `game ${a}` : `${a}–${b}`, n: g.length, mean: Math.round(mean(g.map((r) => r.ratingAfter))) };
  }).filter((x) => x.n);

  // ---- game length
  const lengthBands = [[0, 30], [30, 50], [50, 70], [70, 100], [100, 150], [150, Infinity]].map(([a, b]) => ({ label: b === Infinity ? `${a}+` : `${a}–${b}`, n: all.filter((r) => r.throws >= a && r.throws < b).length }));
  const minutes = [[0, 3], [3, 6], [6, 10], [10, 15], [15, 25], [25, Infinity]].map(([a, b]) => ({ label: b === Infinity ? `${a}+ min` : `${a}–${b} min`, n: all.filter((r) => r.secs / 60 >= a && r.secs / 60 < b).length }));

  // ---- first-player advantage
  const firstAdv = [2, 3, 4].map((n) => { const g = all.filter((r) => r.n === n && r.firstPlayer != null); const k = g.filter((r) => r.winner === r.firstPlayer).length; return { label: `${n} players`, n: g.length, rate: g.length ? k / g.length : 0, ci: wilson(k, g.length), fair: 1 / n }; }).filter((x) => x.n);

  // ---- shells: are the throws what the odds say? (proves no rigging)
  const shells = [];
  for (const p of [...new Set(all.map((r) => r.p))].sort()) {
    const g = all.filter((r) => r.p === p && r.rolls);
    const counts = THROWS.map((t) => g.reduce((a, r) => a + (r.rolls[t] || 0), 0));
    const total = counts.reduce((a, b) => a + b, 0);
    if (!total) continue;
    const odds = throwOdds(p);
    const exp = THROWS.map((t) => odds[t] * total);
    const chi = counts.reduce((a, c, i) => a + (c - exp[i]) ** 2 / exp[i], 0);
    shells.push({ p, total, rows: THROWS.map((t, i) => ({ t, seen: counts[i] / total, expected: odds[t] })), chi, pValue: chiP(chi, THROWS.length - 1) });
  }

  // ---- captures and pace
  const capsPerGame = mean(all.map((r) => r.players.reduce((a, p) => a + (p.caps || 0), 0)));

  return { overview, byDiff, byPlayers, byPersonality, calib, brier, adaptive, ratingHist, drift, lengthBands, minutes, firstAdv, shells, capsPerGame };
}

function count(arr, f) {
  const m = {};
  for (const x of arr) { const k = f(x) ?? 'unknown'; m[k] = (m[k] || 0) + 1; }
  return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([label, n]) => ({ label, n }));
}

/**
 * Plain-language tuning suggestions from the numbers. Each has a level (ok / watch / act)
 * and, where it makes sense, the tuning.json change to try.
 */
export function suggestions(A) {
  const out = [];
  const min = 200;
  const ad = A.adaptive.overall;
  if (ad.n >= min) {
    const gap = ad.rate - A.adaptive.target;
    if (Math.abs(gap) < 0.03) out.push({ level: 'ok', text: `Adaptive games: players win ${(ad.rate * 100).toFixed(1)}%, on target (${(A.adaptive.target * 100).toFixed(0)}%).` });
    else out.push({ level: Math.abs(gap) > 0.06 ? 'act' : 'watch', text: `Adaptive games: players win ${(ad.rate * 100).toFixed(1)}% vs the ${(A.adaptive.target * 100).toFixed(0)}% target (${ad.n} games).`, change: { adaptive: { targetWin: +(A.adaptive.target - gap / 2).toFixed(3) } }, why: gap > 0 ? 'Players win too often; aim the matching a little harder.' : 'Players lose too often; aim the matching a little easier.' });
  } else out.push({ level: 'watch', text: `Only ${ad.n} adaptive games so far; wait for ${min}+ before retuning.` });
  for (const d of A.byDiff) {
    if (d.label === 'adaptive' || d.shift == null || d.settledN < min) continue;
    if (Math.abs(d.shift) >= 40) out.push({ level: Math.abs(d.shift) >= 80 ? 'act' : 'watch', text: `${cap(d.label)}: settled players win ${(d.settledRate * 100).toFixed(1)}% but ratings predicted ${(d.expected * 100).toFixed(1)}% (${d.settledN} games). The ${d.label} bot plays about ${Math.abs(d.shift)} rating points ${d.shift > 0 ? 'weaker' : 'stronger'} than its rating.`, why: 'Re-run sim/calibrate.js, or raise/lower this difficulty\'s skill preset in tuning.json.' });
  }
  for (const p of A.byPersonality) if (p.shift != null && p.settledN >= min && Math.abs(p.shift) >= 40) out.push({ level: 'watch', text: `${cap(p.label)} is about ${Math.abs(p.shift)} points ${p.shift > 0 ? 'weaker' : 'stronger'} against people than its rating offset says (${p.settledN} games).`, why: 'Adjust calibration.personalities in tuning.json.' });
  for (const s of A.shells) {
    if (s.total < 2000) continue;
    out.push(s.pValue < 0.001 ? { level: 'act', text: `Shell throws at p=${s.p} don't match the odds (chi-square p=${s.pValue.toExponential(1)} over ${s.total} throws). Check the random number code.` } : { level: 'ok', text: `Shell throws at p=${s.p} match the odds (${s.total} throws).` });
  }
  if (A.adaptive.players >= 20 && A.adaptive.worstRunOver7 / A.adaptive.players > 0.1) out.push({ level: 'watch', text: `${A.adaptive.worstRunOver7} of ${A.adaptive.players} regular players had a losing run over 7 games.`, change: { adaptive: { lossStreakEase: 60 } }, why: 'Ease off sooner after losses.' });
  return out;
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);
