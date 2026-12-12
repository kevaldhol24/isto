// Quiet difficulty matching: keep a hidden rating for the player and pick a bot
// that the player beats a bit more than half the time. Shells are never touched;
// only the bot's skill (how well it chooses moves) and personality change.
import { CALIBRATION } from './calibration.js';
import { skillRating, PERSONALITIES } from './skill.js';
import { TUNING } from './tuning.js';

// Read at call time so a tuning.json calibration override takes effect.
const lo = () => CALIBRATION.table[0].rating;
const hi = () => CALIBRATION.table[CALIBRATION.table.length - 1].rating;

/** Chance that rating a beats rating b in a 2-player game. */
export const winChance = (a, b) => 1 / (1 + 10 ** ((b - a) / 400));

/** Chance to finish first against (players - 1) bots of one rating (Bradley-Terry). */
export function firstChance(rating, botRating, players = 2) {
  const a = 10 ** (rating / 400), b = 10 ** (botRating / 400);
  return a / (a + (players - 1) * b);
}

export function newProfile() {
  // A new player starts at 1200 (chess.com style) and moves fast for the first games.
  const A = TUNING.adaptive;
  const rating = Math.round(A.startRating ?? skillRating(A.startSkill));
  return { rating, best: rating, games: 0, wins: 0, streak: 0, history: [] };
}

/** True while the rating is still settling (first few games). */
export const isProvisional = (profile) => profile.games < (TUNING.adaptive.provisionalGames ?? 10);

/** Rating of a bot at a public skill (0..100) with a personality, on the same scale as players. */
export const botRating = (skill, personality) =>
  Math.round(skillRating(skill) + (CALIBRATION.personalities?.[personality]?.ratingOffset ?? 0));

/**
 * Update after a game. botRating = rating of the bot(s) faced (from pickOpponent).
 * won: true/false. players: number of players in the game (2..4).
 * In an n-player game the expected chance to finish first is scaled to 1/n.
 */
export function recordGame(profile, { botRating, won, players = 2 }) {
  const expected = firstChance(profile.rating, botRating, players);
  const A = TUNING.adaptive;
  const K = Math.max(A.kMin, A.kStart - profile.games * A.kDecay);  // fast at first, then steady
  const score = won ? 1 : 0;
  profile.rating = Math.round(Math.max(lo() - 200, Math.min(hi() + 200, profile.rating + K * (score - expected) * (players === 2 ? 1 : (A.multiFactor ?? 1)))));
  profile.games++;
  if (won) profile.wins++;
  profile.best = Math.max(profile.best ?? profile.rating, profile.rating);
  profile.streak = won ? Math.max(1, profile.streak + 1) : Math.min(-1, profile.streak - 1);
  profile.history.push({ won, botRating, rating: profile.rating });
  if (profile.history.length > 50) profile.history.shift();
  return profile;
}

/**
 * Pick the next bot.
 *  targetWin  the player's intended chance to win a 2-player game (0.55 = slightly in their favour)
 *  jitter     random spread in rating so games vary in feel
 * A losing streak of 3+ eases off; a winning streak of 3+ pushes harder.
 * Returns { skill (public 0..100), rating, personality, expectedWin }.
 */
export function pickOpponent(profile, { targetWin = TUNING.adaptive.targetWin, jitter = TUNING.adaptive.jitter, rng = Math.random, personality } = {}) {
  const A = TUNING.adaptive, LO = lo(), HI = hi();
  let r = profile.rating - 400 * Math.log10(targetWin / (1 - targetWin));
  if (profile.streak <= -3) r -= A.lossStreakEase * (-profile.streak - 2);
  if (profile.streak >= 3) r += A.winStreakPush * (profile.streak - 2);
  // Rubber band on skill (never on shells): if the last 10 results drift from the
  // target, lean the other way. 
  const recent = profile.history.slice(-10);
  if (recent.length >= 6) {
    const rate = recent.filter((h) => h.won).length / recent.length;
    r += A.rubberBand * (rate - targetWin);
  }
  r += (rng() * 2 - 1) * jitter;
  const names = Object.keys(PERSONALITIES);
  const pers = personality ?? names[(rng() * names.length) | 0];
  // Personalities differ a little in strength; compensate so the felt difficulty matches.
  r -= CALIBRATION.personalities?.[pers]?.ratingOffset ?? 0;
  const clamped = Math.max(LO, Math.min(HI, r));
  const skill = Math.round(((clamped - LO) / (HI - LO)) * 100);
  const rating = botRating(skill, pers);
  return { skill, personality: pers, rating, expectedWin: +winChance(profile.rating, rating).toFixed(3) };
}
