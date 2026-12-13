// One place for every number you might want to retune after launch.
//
// The game loads `tuning.json` (repo root, served by GitHub Pages) at start-up and
// calls applyTuning(). Anything missing from the JSON keeps the default below, so
// the file can hold just the values you want to change. No code change, no rebuild:
// edit tuning.json, push, and players get it on their next load.
//
// node sim/export-tuning.js writes the current full set to tuning.json.
import { WEIGHTS } from './weights.js';
import { PERSONALITIES } from './skill.js';
import { CALIBRATION } from './calibration.js';
import { DEFAULT_RULES } from './engine.js';

export const TUNING = {
  version: 1,
  // Rules used for new games (players can still change shells and the capture rule in settings).
  rules: { ...DEFAULT_RULES },
  // How the skill knob weakens the bot (see src/skill.js).
  skill: {
    heuristicTop: 80,      // level at which the bot always plays its top-scored move
    tempBase: 0.25,        // softmax temperature just below heuristicTop
    tempScale: 30,         // extra temperature at level 0
    randomPickMax: 0.6,    // chance of a purely random move at level 0
    searchDepth: 2,        // expert lookahead in throws
    presets: { easy: 20, medium: 50, hard: 80, expert: 100 },
  },
  // Quiet matching (see src/adaptive.js).
  adaptive: {
    targetWin: 0.55,       // player's intended chance to win a 2-player game
    jitter: 40,            // random rating spread between games
    startSkill: 45,        // (old) public skill a new player was assumed to have; used only if startRating is unset
    startRating: 1200,     // displayed rating a new player starts at (chess.com style, D-013)
    provisionalGames: 10,  // rating is marked provisional and moves fast for this many games
    kStart: 80, kMin: 32, kDecay: 5,   // rating step size: fast while provisional, then steady (about ±16 a game)
    multiFactor: 1,        // extra step size in 3-4 player games
    lossStreakEase: 40,    // rating eased per loss beyond 2 in a row
    winStreakPush: 30,     // rating pushed per win beyond 2 in a row
    rubberBand: 300,       // pull toward targetWin from the last 10 results
  },
  // Online rooms (web/src/room.ts, game/online.js; D-021). The room server bundles these at deploy.
  online: {
    server: 'https://ishto.keval-dhol08.workers.dev', // the ishto Worker; same origin when the game is served there
    turnSeconds: 20,       // the player's timer ring for each throw and move
    graceSeconds: 6,       // extra time the server waits (animations, slow phones) before playing for them
    awaySeconds: 5,        // a disconnected player's turn is played after this long (they may come back)
    leftSeconds: 1.2,      // a player who left the game: their turns are played quickly
    maxPlayers: 4,
    matchJoinSeconds: 15,  // quick match: once matched, players have this long to arrive before the room starts without them
    matchFillSeconds: 30,  // quick match: after this long with nobody found, play a computer opponent at your level (D-023)
    botThink: { throw: 1700, move: 1300, jitter: 700 }, // a computer player's pause before each throw and move, ms (covers the other screen's animations)
    idleHours: 24,         // an untouched room is deleted after this long
  },
  // Bot pacing in the game UI, milliseconds.
  // Anonymous game stats sent to the ops Worker (D-014, D-015, D-019, game/stats.js, server/).
  stats: {
    enabled: true,                                          // players can still switch it off in Settings
    endpoint: 'https://ishto-ops.keval-dhol08.workers.dev', // the ishto-ops Cloudflare Worker
    appVersion: '1.0.0',                                    // bump with each release
    // The admin page's difficulty verdict: the player's win rate we aim for at each difficulty,
    // and how far off it may be before the page calls it too hard or too easy. Used by the Worker
    // (bundled at deploy), so changing these needs an ops deploy, not a game release.
    targets: { adaptive: 0.55, easy: 0.75, medium: 0.55, hard: 0.40, expert: 0.30 },
    tolerance: 0.07,
    minGames: 30,                                           // fewer games than this = "not enough games yet"
  },
  pacing: {
    think: 650, thinkJitter: 450, afterThrow: 420,
    turnSeconds: 15,       // turn timer ring for human players (0 = no timer)
    onTimeout: 'nudge',    // 'nudge' = pulse, buzz and remind; 'auto' = throw/move for the player (Ludo style)
  },
};

const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x) && !ArrayBuffer.isView(x);
function merge(dst, src) {
  for (const [k, v] of Object.entries(src)) {
    if (isObj(v) && isObj(dst[k])) merge(dst[k], v);
    else dst[k] = v;
  }
}

/**
 * Apply a tuning object (parsed tuning.json). Returns a list of what changed.
 * Shape: { rules, skill, adaptive, pacing, weights: {tuned2:[9], tuned4:[9]},
 *          personalities: {name: {feature: multiplier}}, calibration: {...} }
 */
export function applyTuning(json) {
  if (!json || typeof json !== 'object') return [];
  const changed = [];
  for (const key of ['rules', 'skill', 'adaptive', 'pacing', 'stats', 'online']) {
    if (json[key]) { merge(TUNING[key], json[key]); changed.push(key); }
  }
  if (json.weights) {
    for (const [name, arr] of Object.entries(json.weights)) {
      if (!Array.isArray(arr) || arr.length !== 9 || arr.some((x) => typeof x !== 'number')) continue;
      if (WEIGHTS[name] && ArrayBuffer.isView(WEIGHTS[name])) WEIGHTS[name].set(arr);
      else WEIGHTS[name] = Float64Array.from(arr);
      changed.push('weights.' + name);
    }
    WEIGHTS.tuned.two = WEIGHTS.tuned2;
    WEIGHTS.tuned.multi = WEIGHTS.tuned4;
  }
  if (json.personalities) {
    for (const [name, mult] of Object.entries(json.personalities)) {
      if (isObj(mult)) { PERSONALITIES[name] = { ...mult }; changed.push('personalities.' + name); }
    }
  }
  if (json.calibration && Array.isArray(json.calibration.table) && Array.isArray(json.calibration.skillToLevel)) {
    Object.assign(CALIBRATION, json.calibration);
    changed.push('calibration');
  }
  return changed;
}

/** The full current tuning as plain JSON (what export-tuning writes). */
export function exportTuning() {
  return {
    version: TUNING.version,
    rules: TUNING.rules,
    skill: TUNING.skill,
    adaptive: TUNING.adaptive,
    pacing: TUNING.pacing,
    online: TUNING.online,
    stats: TUNING.stats,
    weights: { tuned2: Array.from(WEIGHTS.tuned2), tuned4: Array.from(WEIGHTS.tuned4) },
    personalities: PERSONALITIES,
    calibration: { table: CALIBRATION.table, skillToLevel: CALIBRATION.skillToLevel, personalities: CALIBRATION.personalities },
  };
}
