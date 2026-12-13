// Made-up but realistic records, so the /admin page and reports can be checked before real data exists.
// Uses the real rating and matching code; game results are drawn from each simulated
// player's true strength, with small deliberate errors so the suggestions have something to say.
import { newProfile, recordGame, pickOpponent, botRating, firstChance, isProvisional } from '../src/adaptive.js';
import { throwOdds, THROWS } from '../src/engine.js';
import { TUNING } from '../src/tuning.js';
import { mulberry32 } from '../src/rng.js';

export function demoRecords({ installs = 400, seed = 7 } = {}) {
  const rnd = mulberry32(seed);
  const pers = ['balanced', 'camper', 'runner', 'hunter'];
  const truthShift = { easy: 60, medium: 0, hard: -20, expert: -50, camper: 30 }; // pretend bots differ from their ratings
  const out = [];
  const t0 = Date.parse('2027-01-01T00:00:00Z');
  for (let i = 0; i < installs; i++) {
    const iid = Math.floor(rnd() * 0xffffffff).toString(16).padStart(8, '0') + '-demo-' + i.toString(36);
    const truth = 950 + rnd() * 600;
    const nGames = Math.max(1, Math.round(Math.exp(rnd() * 3.6)));
    const prof = newProfile();
    const plat = rnd() < 0.7 ? 'android' : 'web';
    let t = t0 + rnd() * 30 * 864e5;
    for (let g = 0; g < nGames; g++) {
      const diff = rnd() < 0.7 ? 'adaptive' : ['easy', 'medium', 'hard', 'expert'][(rnd() * 4) | 0];
      const n = rnd() < 0.75 ? 2 : rnd() < 0.6 ? 3 : 4;
      const bots = [];
      for (let b = 0; b < n - 1; b++) {
        const pe = pers[(rnd() * 4) | 0];
        if (diff === 'adaptive') { const o = pickOpponent(prof, { rng: rnd, personality: pe }); bots.push({ pers: pe, skill: o.skill, rating: o.rating }); }
        else { const sk = TUNING.skill.presets[diff]; bots.push({ pers: pe, skill: sk, rating: botRating(sk, pe) }); }
      }
      const avg = bots.reduce((a, b) => a + b.rating, 0) / bots.length;
      const trueBot = avg - (truthShift[diff] || 0) - (bots.some((b) => b.pers === 'camper') && n === 2 ? truthShift.camper : 0);
      const won = rnd() < firstChance(truth, trueBot, n);
      const before = prof.rating;
      recordGame(prof, { botRating: avg, won, players: n });
      const throws = Math.round(45 + rnd() * 60 + (n - 2) * 25);
      const odds = throwOdds(0.4), rolls = { 1: 0, 2: 0, 3: 0, 4: 0, 8: 0 };
      const by = Array.from({ length: n }, () => ({ 1: 0, 2: 0, 3: 0, 4: 0, 8: 0 }));
      for (let k = 0; k < throws; k++) { let x = rnd(), acc = 0; for (const th of THROWS) { acc += odds[th]; if (x < acc) { rolls[th]++; by[k % n][th]++; break; } } }
      const winner = won ? 0 : 1 + ((rnd() * (n - 1)) | 0);
      t += (20 + rnd() * 600) * 60e3;
      out.push({
        id: `${iid}-${g}`, v: 2, iid, ts: new Date(t).toISOString(), app: g < nGames / 2 ? '1.0.0' : '1.0.1', plat,
        mode: 'bot', diff, n, p: 0.4, kill: true, winner, won, firstPlayer: (rnd() * n) | 0,
        ratingBefore: before, ratingAfter: prof.rating, gamesPlayed: prof.games, provisional: isProvisional(prof),
        throws, secs: Math.round(throws * (5 + rnd() * 4)), timeouts: rnd() < 0.1 ? 1 : 0, rolls, resumed: rnd() < 0.05,
        players: [{ kind: 'human', throws: Math.round(throws / n), rolls: by[0], caps: (rnd() * 4) | 0, lost: (rnd() * 4) | 0, home: won ? 4 : (rnd() * 4) | 0 },
          ...bots.map((b, j) => ({ kind: 'bot', ...b, throws: Math.round(throws / n), rolls: by[j + 1], caps: (rnd() * 4) | 0, lost: (rnd() * 4) | 0, home: winner === j + 1 ? 4 : (rnd() * 4) | 0 }))],
      });
    }
  }
  return out;
}
