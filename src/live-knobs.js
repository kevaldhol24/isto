// Every number the /admin page can change live (D-018), with its limits and a plain-language note.
// Shared by the ops Worker (checks a config before publishing) and, through its API, the admin page.
// The game itself applies a published config with applyTuning() on top of tuning.json.
// Never the shells or the rules: those change only with a code release (D-003).

export const KNOBS = [
  // Difficulty
  { path: 'skill.presets.easy', group: 'Difficulty levels', label: 'Easy', min: 0, max: 100, step: 1, note: 'Bot skill (0–100) for the Easy button.' },
  { path: 'skill.presets.medium', group: 'Difficulty levels', label: 'Medium', min: 0, max: 100, step: 1, note: 'Bot skill for Medium.' },
  { path: 'skill.presets.hard', group: 'Difficulty levels', label: 'Hard', min: 0, max: 100, step: 1, note: 'Bot skill for Hard.' },
  { path: 'skill.presets.expert', group: 'Difficulty levels', label: 'Expert', min: 0, max: 100, step: 1, note: 'Bot skill for Expert. 100 = two-throw lookahead.' },
  { path: 'skill.heuristicTop', group: 'How bots make mistakes', label: 'Clean play from skill', min: 50, max: 100, step: 1, note: 'At and above this skill the bot always plays its best-scored move.' },
  { path: 'skill.tempBase', group: 'How bots make mistakes', label: 'Small-mistake rate', min: 0, max: 2, step: 0.01, note: 'How loosely a nearly-top bot picks among good moves.' },
  { path: 'skill.tempScale', group: 'How bots make mistakes', label: 'Mistake growth', min: 0, max: 100, step: 1, note: 'How fast mistakes grow as skill drops.' },
  { path: 'skill.randomPickMax', group: 'How bots make mistakes', label: 'Random moves at skill 0', min: 0, max: 1, step: 0.01, note: 'Chance of a purely random move for the weakest bot.' },
  { path: 'skill.searchDepth', group: 'How bots make mistakes', label: 'Expert lookahead', min: 1, max: 2, step: 1, note: 'Throws the Expert bot looks ahead. 2 is strongest; 1 is faster.' },
  // Quiet matching
  { path: 'adaptive.targetWin', group: 'Just right matching', label: 'Player win target', min: 0.4, max: 0.75, step: 0.01, fmt: 'pct', note: 'How often players should win Just right games. 0.55 = 55%.' },
  { path: 'adaptive.jitter', group: 'Just right matching', label: 'Variety', min: 0, max: 150, step: 5, note: 'Random rating spread between games, so every game feels a bit different.' },
  { path: 'adaptive.lossStreakEase', group: 'Just right matching', label: 'Ease after losses', min: 0, max: 150, step: 5, note: 'Rating points the bot drops for each loss beyond 2 in a row.' },
  { path: 'adaptive.winStreakPush', group: 'Just right matching', label: 'Push after wins', min: 0, max: 150, step: 5, note: 'Rating points the bot gains for each win beyond 2 in a row.' },
  { path: 'adaptive.rubberBand', group: 'Just right matching', label: 'Pull to target', min: 0, max: 800, step: 10, note: 'How hard the last 10 results pull the bot back toward the target.' },
  // Rating
  { path: 'adaptive.startRating', group: 'Rating', label: 'Starting rating', min: 600, max: 1800, step: 10, note: 'Where new players start.' },
  { path: 'adaptive.provisionalGames', group: 'Rating', label: 'Provisional games', min: 0, max: 50, step: 1, note: 'Games shown with a "?" while the rating settles.' },
  { path: 'adaptive.kStart', group: 'Rating', label: 'First-game step', min: 8, max: 200, step: 1, note: 'Biggest rating change, in the first game.' },
  { path: 'adaptive.kMin', group: 'Rating', label: 'Settled step', min: 4, max: 100, step: 1, note: 'Rating change size once settled.' },
  { path: 'adaptive.kDecay', group: 'Rating', label: 'Step shrink per game', min: 0, max: 40, step: 1, note: 'How fast the step shrinks from first-game to settled.' },
  { path: 'adaptive.multiFactor', group: 'Rating', label: '3–4 player games', min: 0.5, max: 2, step: 0.05, note: 'Rating change multiplier for games with 2 or 3 bots.' },
  // Pace
  { path: 'pacing.turnSeconds', group: 'Pace', label: 'Turn timer (seconds)', min: 0, max: 60, step: 1, note: '0 = no timer ring.' },
  { path: 'pacing.onTimeout', group: 'Pace', label: 'When the timer runs out', options: [['nudge', 'Nudge only'], ['auto', 'Play for them']], note: 'Nudge: buzz and remind. Play for them: throws or moves automatically.' },
  { path: 'pacing.think', group: 'Pace', label: 'Bot thinking time (ms)', min: 0, max: 3000, step: 50, note: 'Pause before a bot moves.' },
  { path: 'pacing.thinkJitter', group: 'Pace', label: 'Thinking time spread (ms)', min: 0, max: 3000, step: 50, note: 'Random extra pause, so bots feel human.' },
  { path: 'pacing.afterThrow', group: 'Pace', label: 'Pause after a throw (ms)', min: 0, max: 3000, step: 50, note: 'Time to read the shells.' },
];

/** Keys changed as raw JSON in the Advanced view (bot evaluation weights, personalities, calibration). */
export const ADVANCED_KEYS = ['weights', 'personalities', 'calibration'];

export const getPath = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
export function setPath(obj, path, v) {
  const ks = path.split('.'); let o = obj;
  for (const k of ks.slice(0, -1)) o = o[k] = o[k] && typeof o[k] === 'object' ? o[k] : {};
  o[ks[ks.length - 1]] = v;
  return obj;
}
const leaves = (obj, pre = '') => Object.entries(obj).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? leaves(v, pre + k + '.') : [[pre + k, v]]));

/**
 * Checks live tuning values: knobs within limits, advanced blocks well-formed, nothing else.
 * Returns the cleaned values and plain-language problems (nothing is published while there are problems).
 */
export function checkLive(raw) {
  const problems = [];
  const values = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { values, problems: ['The config must be a JSON object.'] };
  if (JSON.stringify(raw).length > 40_000) problems.push('The config is too big (40 KB max).');
  const basic = Object.fromEntries(Object.entries(raw).filter(([k]) => !ADVANCED_KEYS.includes(k)));
  for (const [path, v] of leaves(basic)) {
    const knob = KNOBS.find((k) => k.path === path);
    if (!knob) { problems.push(`"${path}" can't be changed live.`); continue; }
    if (knob.options) {
      if (!knob.options.some(([o]) => o === v)) problems.push(`${knob.label}: must be one of ${knob.options.map(([, t]) => t).join(', ')}.`);
      else setPath(values, path, v);
    } else if (typeof v !== 'number' || !Number.isFinite(v) || v < knob.min || v > knob.max) problems.push(`${knob.label}: must be a number from ${knob.min} to ${knob.max}.`);
    else setPath(values, path, v);
  }
  const p = (k) => getPath(values, k);
  if (p('adaptive.kMin') != null && p('adaptive.kStart') != null && p('adaptive.kMin') > p('adaptive.kStart')) problems.push('Rating: the settled step can\'t be bigger than the first-game step.');
  for (const k of ADVANCED_KEYS) {
    if (raw[k] === undefined) continue;
    const v = raw[k];
    if (!v || typeof v !== 'object' || Array.isArray(v)) { problems.push(`${k} must be an object.`); continue; }
    if (k === 'weights') for (const [name, arr] of Object.entries(v)) if (!Array.isArray(arr) || arr.length !== 9 || arr.some((x) => typeof x !== 'number' || !Number.isFinite(x) || Math.abs(x) > 1000)) problems.push(`weights.${name} must be 9 numbers.`);
    if (k === 'personalities') for (const [name, m] of Object.entries(v)) if (!m || typeof m !== 'object' || Object.values(m).some((x) => typeof x !== 'number' || !Number.isFinite(x) || x < 0 || x > 10)) problems.push(`personalities.${name} must map features to multipliers from 0 to 10.`);
    if (k === 'calibration' && (!Array.isArray(v.table) || !Array.isArray(v.skillToLevel))) problems.push('calibration needs table and skillToLevel arrays (as written by sim/calibrate.js).');
    values[k] = v;
  }
  return { values, problems };
}
