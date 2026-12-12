// Weight sets for the heuristic evaluation (order = FEATURES in eval.js).
// 'tuned' is produced by sim/tune.js; see docs/BOT.md for how and when.
import { HAND_WEIGHTS } from './eval.js';

export const WEIGHTS = {
  hand: HAND_WEIGHTS,
  // CEM self-play, 2 players, p=0.4, kill rule on (sim/results/tune-2p.log, 12 Dec 2026).
  // Order: prog, home, deploy, safe, risk, threat, opp, unlock, stall
  tuned2: Float64Array.from([1, 9.714, -1.141, 1.218, -0.547, 0.435, -1.53, 14.685, 0.047]),
  // CEM self-play, 4 players, started from tuned2 (sim/results/tune-4p.log, 12 Dec 2026).
  // In 4-player games the 2-player weights did worse than the prototype bot (22.6% vs 25%).
  tuned4: Float64Array.from([1, 6.448, -1.005, 0.491, -0.292, 0.18, -3.557, 8.873, -0.63]),
};

// A weight set is either one array or {two, multi}: 2-player and 3-4 player weights.
WEIGHTS.tuned = { two: WEIGHTS.tuned2, multi: WEIGHTS.tuned4 };

/** The weights to use for a game with n players. */
export const pick = (ws, n) => (ws.two ? (n === 2 ? ws.two : ws.multi) : ws);
