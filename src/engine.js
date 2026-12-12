// Ishto (Chowka Bara / Ashta Chamma) rules engine.
// Pure, dependency-free, deterministic given an RNG. Built for speed so bots can
// simulate thousands of games. See docs/RULES.md for the rules this implements.

export const HOME = 24;          // path index of the centre square
export const LAST_OUTER = 15;    // last path index on the outer ring
export const PAWNS = 4;
export const THROWS = [1, 2, 3, 4, 8];

// Seat 0 = bottom, 1 = left, 2 = top, 3 = right. Cells are r*5+c on the 5x5 grid.
const OUTER = [[4,2],[4,3],[4,4],[3,4],[2,4],[1,4],[0,4],[0,3],[0,2],[0,1],[0,0],[1,0],[2,0],[3,0],[4,0],[4,1]];
const INNER = [[3,1],[2,1],[1,1],[1,2],[1,3],[2,3],[3,3],[3,2]];
const BASE = [...OUTER, ...INNER, [2, 2]];
const rot = ([r, c]) => [c, 4 - r];

/** PATHS[seat][pathIndex] -> cell (0..24) */
export const PATHS = [0, 1, 2, 3].map((s) => BASE.map((rc) => {
  let x = rc;
  for (let i = 0; i < s; i++) x = rot(x);
  return x[0] * 5 + x[1];
}));

/** POS_OF[seat][cell] -> pathIndex, or -1 (every seat visits every cell exactly once) */
export const POS_OF = PATHS.map((path) => {
  const a = new Int8Array(25).fill(-1);
  path.forEach((cell, i) => { a[cell] = i; });
  return a;
});

export const SAFE_CELLS = new Set([22, 10, 2, 14, 12]);
export const SAFE = new Uint8Array(25);
for (const c of SAFE_CELLS) SAFE[c] = 1;

/** Seats used for a given player count (opposite seats for 2 players). */
export const SEATS_FOR = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] };

export const DEFAULT_RULES = Object.freeze({
  p: 0.4,               // chance one cowrie lands mouth up
  killToEnter: true,    // must capture before entering the inner ring
  lockedPawns: 'circle', // with killToEnter and no capture yet: 'circle' = keep going round
                         // the outer ring (traditional); 'block' = the move is not allowed
  captureBonus: true,   // a capture earns another throw
  maxThrows: 3000,      // safety cap; game is a draw if reached
});

export function makeRules(over = {}) {
  return { ...DEFAULT_RULES, ...over };
}

/** Probability of each throw value for shell bias p. Index by value (1,2,3,4,8). */
export function throwOdds(p) {
  const C = [1, 4, 6, 4, 1];
  const o = new Float64Array(9);
  for (let k = 0; k <= 4; k++) o[k || 8] = C[k] * p ** k * (1 - p) ** (4 - k);
  return o;
}

/** Sample a throw: count of 4 shells mouth up, 0 up counts as 8. */
export function sampleThrow(rng, p) {
  let up = 0;
  for (let i = 0; i < 4; i++) if (rng() < p) up++;
  return up || 8;
}

export const extraThrow = (roll) => roll === 4 || roll === 8;

/**
 * Game state. Plain object of typed arrays so it is cheap to clone.
 *  n      number of players
 *  seat   Uint8Array(n)       seat of each player
 *  pos    Int8Array(n*4)      path index per pawn (0 = on its start square, 24 = home)
 *  kills  Uint16Array(n)      captures made by each player
 *  cur    whose turn
 *  winner -1 while playing, else player index; -2 = draw (throw cap)
 *  throws total throws so far
 */
export function newGame(nPlayers, seats = SEATS_FOR[nPlayers]) {
  return {
    n: nPlayers,
    seat: Uint8Array.from(seats),
    pos: new Int8Array(nPlayers * PAWNS),
    kills: new Uint16Array(nPlayers),
    cur: 0,
    winner: -1,
    throws: 0,
  };
}

export function cloneState(s) {
  return { n: s.n, seat: s.seat, pos: s.pos.slice(), kills: s.kills.slice(), cur: s.cur, winner: s.winner, throws: s.throws };
}

export const cellOf = (s, player, pathIndex) => PATHS[s.seat[player]][pathIndex];

/** Can pawn k of player pl move `roll` squares? */
export function canMove(s, rules, pl, k, roll) {
  const from = s.pos[pl * PAWNS + k];
  if (from >= HOME) return false;
  const to = from + roll;
  if (to > HOME) return false;
  if (rules.killToEnter && s.kills[pl] === 0 && to > LAST_OUTER) return rules.lockedPawns === 'circle';
  return true;
}

/** Where a pawn lands. Locked pawns that pass the gate wrap round the outer ring again. */
export function target(s, rules, pl, from, roll) {
  const to = from + roll;
  if (to > LAST_OUTER && rules.killToEnter && s.kills[pl] === 0) return to - (LAST_OUTER + 1);
  return to;
}

/**
 * Legal moves for the current player as pawn indices (0..3). Pawns on the same
 * square give the same result, so only one pawn per square is listed.
 */
export function legalMoves(s, rules, roll) {
  const pl = s.cur, out = [];
  const base = pl * PAWNS;
  for (let k = 0; k < PAWNS; k++) {
    if (!canMove(s, rules, pl, k, roll)) continue;
    const from = s.pos[base + k];
    let dup = false;
    for (const j of out) if (s.pos[base + j] === from) { dup = true; break; }
    if (!dup) out.push(k);
  }
  return out;
}

/**
 * Move pawn k of the current player. Mutates s. Does not change the turn.
 * Returns number of opponent pawns captured.
 */
export function movePawn(s, rules, k, roll) {
  const pl = s.cur;
  const i = pl * PAWNS + k;
  const to = target(s, rules, pl, s.pos[i], roll);
  s.pos[i] = to;
  let captured = 0;
  if (to < HOME) {
    const cell = PATHS[s.seat[pl]][to];
    if (!SAFE[cell]) {
      for (let o = 0; o < s.n; o++) {
        if (o === pl) continue;
        const oq = POS_OF[s.seat[o]][cell];
        for (let j = o * PAWNS, e = j + PAWNS; j < e; j++) {
          if (s.pos[j] === oq) { s.pos[j] = 0; captured++; }
        }
      }
    }
  }
  if (captured) s.kills[pl] += captured;
  return captured;
}

export function hasWon(s, pl) {
  for (let j = pl * PAWNS, e = j + PAWNS; j < e; j++) if (s.pos[j] !== HOME) return false;
  return true;
}

/**
 * Play one throw for the current player: sample, ask the bot, apply, advance the turn.
 * bots[i].choose(state, rules, roll, moves, rng) -> pawn index from moves.
 * Returns {roll, move, captured}. move = -1 when no legal move.
 */
export function step(s, rules, bots, diceRng, botRng) {
  const roll = sampleThrow(diceRng, rules.p);
  s.throws++;
  const moves = legalMoves(s, rules, roll);
  let move = -1, captured = 0;
  if (moves.length) {
    move = moves.length === 1 ? moves[0] : bots[s.cur].choose(s, rules, roll, moves, botRng);
    captured = movePawn(s, rules, move, roll);
    if (hasWon(s, s.cur)) { s.winner = s.cur; return { roll, move, captured }; }
  }
  const again = extraThrow(roll) || (captured > 0 && rules.captureBonus);
  if (!again) s.cur = (s.cur + 1) % s.n;
  if (s.throws >= rules.maxThrows) s.winner = -2;
  return { roll, move, captured };
}

/** Play a whole game. Returns the final state (winner set). */
export function playGame(bots, rules, diceRng, botRng = diceRng, start = newGame(bots.length)) {
  const s = start;
  while (s.winner === -1) step(s, rules, bots, diceRng, botRng);
  return s;
}
