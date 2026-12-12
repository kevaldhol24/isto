# Ishto rules (as implemented)

Ishto is the Gujarati name for the folk race game also called Chowka Bara or Ashta Chamma. It is public domain. Rules vary from family to family; this file is the single source of truth for what the engine (`src/engine.js`) does. House-rule choices are logged in `docs/DECISIONS.md`.

## Board
- 5x5 grid. Cells are numbered `r*5+c` (row 0 at the top).
- Crossed (safe) squares: the four outer-middle squares (each player's start) and the centre (home).
- Seats: 0 bottom, 1 left, 2 top, 3 right. Two players sit opposite (0 and 2); three use 0, 1, 2.

## Path (25 squares, index 0..24)
- Index 0 is the player's start square. Indexes 1..15 go anticlockwise round the outer ring.
- Indexes 16..23 go round the inner ring the other way (clockwise). Index 24 is the centre (home).
- Seat 0's path: outer `22 23 24 19 14 9 4 3 2 1 0 5 10 15 20 21`, inner `16 11 6 7 8 13 18 17`, home `12`. Other seats are rotations.

## Throw
- Four cowrie shells, each landing mouth up with probability **p** (default 0.4, "realistic"; 0.5 = "fair").
- The throw is the number mouth up (1..4). None up counts as **8**.
- Odds at p = 0.4: 1 → 34.6%, 2 → 34.6%, 3 → 15.4%, 4 → 2.6%, 8 → 13.0%. At p = 0.5: 25%, 37.5%, 25%, 6.25%, 6.25%.

## Turn
1. Throw. If no pawn can move, the throw is lost.
2. Otherwise move one pawn exactly that many squares along its path. Pawns on the same square are interchangeable.
3. Throw again after a **4**, an **8**, or a **capture**. Otherwise the turn passes (seat order 0, 1, 2, 3).

## Captures and safety
- Landing on a plain (uncrossed) square captures **every** opposing pawn there; they go back to their start square (index 0).
- Crossed squares are safe: pawns of any colour can share them and nobody is captured there.
- Your own pawns can share any square. There are no blocking pairs.

## Inner ring and home
- **Capture to enter (default on):** a player must have captured at least once before any of their pawns can enter the inner ring.
- **Locked pawns circle (default):** until then, a pawn that would pass index 15 keeps going round the outer ring (index wraps 15 → 0). Option `lockedPawns: 'block'` forbids the move instead, but that can deadlock (see D-002).
- Reaching home (index 24) needs the exact count.
- First player with all four pawns home wins. A safety cap (3000 throws) declares a draw; it is never reached with the default rules in our simulations.

## Rule options (`makeRules`)
| Option | Default | Meaning |
|---|---|---|
| `p` | 0.4 | chance one shell lands mouth up |
| `killToEnter` | true | need a capture before entering the inner ring |
| `lockedPawns` | `'circle'` | `'circle'` or `'block'` for locked pawns at the gate |
| `captureBonus` | true | a capture earns another throw |
| `maxThrows` | 3000 | draw after this many throws |
