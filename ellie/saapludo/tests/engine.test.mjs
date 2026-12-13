import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BOARD_SIZE,
  GRID_DIM,
  SVG_SIZE,
  LADDERS,
  SNAKES,
  squareToGrid,
  gridToSquare,
  squareToCoords,
  toBengaliDigits,
  getJumpAt,
  getSnakeCurve,
  getLadderCurve,
} from '../js/board-data.js';

import {
  MAX_CONSECUTIVE_SIXES,
  createGame,
  rollDie,
  applyRoll,
  isGameOver,
  getBotEmotion,
} from '../js/engine.js';

// Helper to construct a valid frozen mid-game state for targeted rule tests
function makeState({ p1 = 0, p2 = 0, currentPlayer = 1, consecutiveSixes = 0, winner = null, lastMove = null } = {}) {
  return Object.freeze({
    positions: Object.freeze({ 1: p1, 2: p2 }),
    currentPlayer,
    winner,
    lastRoll: null,
    consecutiveSixes,
    turnCount: 0,
    lastMove,
  });
}

// Deterministic mulberry32 PRNG for reproducible tests
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ============================================================================
// 1. Boustrophedon 10x10 Board Geometry & Bengali Digits
// ============================================================================

test('squareToGrid and gridToSquare form exact 10x10 boustrophedon bijection', () => {
  // Iconic landmarks
  assert.deepEqual(squareToGrid(1),   { row: 9, col: 0 });
  assert.deepEqual(squareToGrid(10),  { row: 9, col: 9 });
  assert.deepEqual(squareToGrid(11),  { row: 8, col: 9 });
  assert.deepEqual(squareToGrid(20),  { row: 8, col: 0 });
  assert.deepEqual(squareToGrid(21),  { row: 7, col: 0 });
  assert.deepEqual(squareToGrid(90),  { row: 1, col: 9 });
  assert.deepEqual(squareToGrid(91),  { row: 0, col: 9 });
  assert.deepEqual(squareToGrid(100), { row: 0, col: 0 });

  assert.deepEqual(squareToCoords(1),   { x: 50,  y: 950 });
  assert.deepEqual(squareToCoords(10),  { x: 950, y: 950 });
  assert.deepEqual(squareToCoords(11),  { x: 950, y: 850 });
  assert.deepEqual(squareToCoords(91),  { x: 950, y: 50 });
  assert.deepEqual(squareToCoords(100), { x: 50,  y: 50 });

  // Bijection over all 100 squares
  const seenCells = new Set();
  for (let sq = 1; sq <= BOARD_SIZE; sq++) {
    const { row, col } = squareToGrid(sq);
    assert.ok(row >= 0 && row < GRID_DIM, `row in 0..9 for sq ${sq}`);
    assert.ok(col >= 0 && col < GRID_DIM, `col in 0..9 for sq ${sq}`);

    const key = `${row},${col}`;
    assert.ok(!seenCells.has(key), `unique grid cell for sq ${sq}`);
    seenCells.add(key);

    assert.equal(gridToSquare(row, col), sq, `gridToSquare(${row},${col}) === ${sq}`);

    const coords = squareToCoords(sq);
    assert.equal(coords.x, col * 100 + 50);
    assert.equal(coords.y, row * 100 + 50);
    assert.ok(coords.x >= 50 && coords.x <= SVG_SIZE - 50);
    assert.ok(coords.y >= 50 && coords.y <= SVG_SIZE - 50);
  }
  assert.equal(seenCells.size, 100);

  // Verify zigzag monotonicity along each row
  for (let row = 0; row < GRID_DIM; row++) {
    const rowFromBottom = GRID_DIM - 1 - row;
    const step = rowFromBottom % 2 === 0 ? 1 : -1;
    for (let col = 0; col < GRID_DIM - 1; col++) {
      assert.equal(gridToSquare(row, col + 1) - gridToSquare(row, col), step);
    }
  }

  // Range errors on invalid inputs
  assert.throws(() => squareToGrid(0), RangeError);
  assert.throws(() => squareToGrid(101), RangeError);
  assert.throws(() => squareToGrid(4.5), RangeError);
  assert.throws(() => gridToSquare(-1, 0), RangeError);
  assert.throws(() => gridToSquare(0, 10), RangeError);
});

test('toBengaliDigits converts numerals cleanly', () => {
  assert.equal(toBengaliDigits(0), '০');
  assert.equal(toBengaliDigits(1), '১');
  assert.equal(toBengaliDigits(100), '১০০');
  assert.equal(toBengaliDigits(98), '৯৮');
  assert.equal(toBengaliDigits('1234567890'), '১২৩৪৫৬৭৮৯০');
});

// ============================================================================
// 2. Hard Board Invariants (Ladders, Snakes, Distinctness, Zero Crossings)
// ============================================================================

test('LADDERS and SNAKES enforce all 28-endpoint, range, direction, and spatial invariants', () => {
  assert.equal(LADDERS.length, 7);
  assert.equal(SNAKES.length, 7);

  const endpoints = new Set();

  for (const ladder of LADDERS) {
    assert.equal(typeof ladder.id, 'string');
    assert.ok(Number.isInteger(ladder.from) && ladder.from >= 2 && ladder.from <= 99);
    assert.ok(Number.isInteger(ladder.to) && ladder.to >= 2 && ladder.to <= 99);
    assert.ok(ladder.from < ladder.to, `ladder ${ladder.id} climbs upward`);
    assert.ok(squareToGrid(ladder.to).row < squareToGrid(ladder.from).row, `ladder ${ladder.id} ascends rows`);
    assert.match(ladder.color, /^#[0-9A-Fa-f]{6}$/);

    assert.ok(!endpoints.has(ladder.from), `distinct endpoint ${ladder.from}`);
    assert.ok(!endpoints.has(ladder.to), `distinct endpoint ${ladder.to}`);
    endpoints.add(ladder.from);
    endpoints.add(ladder.to);

    const hit = getJumpAt(ladder.from);
    assert.equal(hit?.type, 'ladder');
    assert.equal(hit?.to, ladder.to);
  }

  for (const snake of SNAKES) {
    assert.equal(typeof snake.id, 'string');
    assert.ok(Number.isInteger(snake.from) && snake.from >= 2 && snake.from <= 99);
    assert.ok(Number.isInteger(snake.to) && snake.to >= 2 && snake.to <= 99);
    assert.ok(snake.from > snake.to, `snake ${snake.id} slides downward`);
    assert.ok(squareToGrid(snake.to).row > squareToGrid(snake.from).row, `snake ${snake.id} descends rows`);
    assert.ok(Number.isInteger(snake.colorIndex) && snake.colorIndex >= 0 && snake.colorIndex <= 3);
    assert.equal(typeof snake.bend, 'number');
    assert.ok(Math.abs(snake.bend) >= 40, `snake ${snake.id} has noticeable S-bend`);

    assert.ok(!endpoints.has(snake.from), `distinct endpoint ${snake.from}`);
    assert.ok(!endpoints.has(snake.to), `distinct endpoint ${snake.to}`);
    endpoints.add(snake.from);
    endpoints.add(snake.to);

    const hit = getJumpAt(snake.from);
    assert.equal(hit?.type, 'snake');
    assert.equal(hit?.to, snake.to);
  }

  // All 28 endpoints strictly distinct, never 1 or 100, zero chained jumps
  assert.equal(endpoints.size, 28);
  assert.ok(!endpoints.has(1));
  assert.ok(!endpoints.has(100));
  assert.equal(getJumpAt(1), null);
  assert.equal(getJumpAt(100), null);
  for (const item of [...LADDERS, ...SNAKES]) {
    assert.equal(getJumpAt(item.to), null, `no chained jump at destination ${item.to}`);
  }

  // Includes classic dramatic heartbreaker snake near 100 and one exciting big ladder jump
  assert.ok(SNAKES.some((s) => s.from >= 95), 'has dramatic heartbreaker snake near top');
  assert.ok(LADDERS.some((l) => l.to - l.from >= 40), 'has an exciting big jump ladder');

  // Quadrant distribution: all 4 quadrants have both ladders and snakes
  const qL = { TL: 0, TR: 0, BL: 0, BR: 0 };
  const qS = { TL: 0, TR: 0, BL: 0, BR: 0 };
  for (const l of LADDERS) {
    const a = squareToCoords(l.from), b = squareToCoords(l.to);
    const q = ((a.y + b.y) / 2 < 500 ? 'T' : 'B') + ((a.x + b.x) / 2 < 500 ? 'L' : 'R');
    qL[q]++;
  }
  for (const s of SNAKES) {
    const a = squareToCoords(s.from), b = squareToCoords(s.to);
    const q = ((a.y + b.y) / 2 < 500 ? 'T' : 'B') + ((a.x + b.x) / 2 < 500 ? 'L' : 'R');
    qS[q]++;
  }
  for (const q of ['TL', 'TR', 'BL', 'BR']) {
    assert.ok(qL[q] >= 1, `quadrant ${q} has at least 1 ladder`);
    assert.ok(qS[q] >= 1, `quadrant ${q} has at least 1 snake`);
  }

  // Zero curve-to-curve crossings & generous separation across all 14 board curves
  const polylines = [
    ...LADDERS.map((l) => {
      const c = getLadderCurve(l);
      return { id: l.id, pts: Array.from({ length: 33 }, (_, i) => c.sample(i / 32)) };
    }),
    ...SNAKES.map((s) => {
      const c = getSnakeCurve(s);
      return { id: s.id, pts: Array.from({ length: 33 }, (_, i) => c.sample(i / 32)) };
    }),
  ];

  const ccw = (A, B, C) => (C.y - A.y) * (B.x - A.x) > (B.y - A.y) * (C.x - A.x);
  const segIntersect = (A, B, C, D) => ccw(A, C, D) !== ccw(B, C, D) && ccw(A, B, C) !== ccw(A, B, D);

  let minClearance = Infinity;
  for (let i = 0; i < polylines.length; i++) {
    for (let j = i + 1; j < polylines.length; j++) {
      const P = polylines[i].pts;
      const Q = polylines[j].pts;
      for (let a = 0; a < P.length - 1; a++) {
        for (let b = 0; b < Q.length - 1; b++) {
          assert.ok(
            !segIntersect(P[a], P[a + 1], Q[b], Q[b + 1]),
            `no crossing between ${polylines[i].id} and ${polylines[j].id}`
          );
          const d = Math.hypot(P[a].x - Q[b].x, P[a].y - Q[b].y);
          if (d < minClearance) minClearance = d;
        }
      }
    }
  }
  assert.ok(minClearance >= 75, `expected clean >=75px curve clearance, got ${minClearance.toFixed(1)}px`);
});

// ============================================================================
// 3. Snake & Ladder Curve Samplers
// ============================================================================

test('getSnakeCurve and getLadderCurve sample endpoints, tangents, and clamping accurately', () => {
  for (const snake of SNAKES) {
    const curve = getSnakeCurve(snake);
    const byId = getSnakeCurve(snake.id);
    assert.deepEqual(curve.head, squareToCoords(snake.from));
    assert.deepEqual(curve.tail, squareToCoords(snake.to));
    assert.equal(curve.d, byId.d);
    assert.equal(curve.points.length, 4);
    assert.deepEqual(curve.points[0], curve.head);
    assert.deepEqual(curve.points[3], curve.tail);
    assert.match(curve.d, /^M .+ C .+, .+, .+$/);

    const p0 = curve.sample(0);
    const p1 = curve.sample(1);
    const pNeg = curve.sample(-0.5);
    const pOver = curve.sample(1.5);
    assert.equal(p0.x, curve.head.x);
    assert.equal(p0.y, curve.head.y);
    assert.equal(p1.x, curve.tail.x);
    assert.equal(p1.y, curve.tail.y);
    assert.equal(pNeg.x, curve.head.x);
    assert.equal(pOver.x, curve.tail.x);
    assert.ok(Number.isFinite(p0.angle) && Number.isFinite(p1.angle));

    // Smooth continuity & S-curve lateral curvature check
    const mid = curve.sample(0.5);
    assert.ok(Number.isFinite(mid.x) && Number.isFinite(mid.y) && Number.isFinite(mid.angle));
    assert.ok(curve.length > Math.hypot(curve.tail.x - curve.head.x, curve.tail.y - curve.head.y));
  }

  for (const ladder of LADDERS) {
    const curve = getLadderCurve(ladder);
    const byId = getLadderCurve(ladder.id);
    assert.deepEqual(curve.start, squareToCoords(ladder.from));
    assert.deepEqual(curve.end, squareToCoords(ladder.to));
    assert.equal(curve.length, byId.length);

    assert.deepEqual(curve.sample(0), curve.start);
    assert.deepEqual(curve.sample(1), curve.end);
    assert.deepEqual(curve.sample(-1), curve.start);
    assert.deepEqual(curve.sample(2), curve.end);

    const mid = curve.sample(0.5);
    assert.ok(Math.abs(mid.x - (curve.start.x + curve.end.x) / 2) < 1e-9);
    assert.ok(Math.abs(mid.y - (curve.start.y + curve.end.y) / 2) < 1e-9);

    // Normal is unit length and perpendicular to ladder vector
    assert.ok(Math.abs(Math.hypot(curve.normal.x, curve.normal.y) - 1) < 1e-9);
    const dot = curve.normal.x * (curve.end.x - curve.start.x) + curve.normal.y * (curve.end.y - curve.start.y);
    assert.ok(Math.abs(dot) < 1e-9);
  }
});

// ============================================================================
// 4. Engine Core Rules, Immutability, Chokka Cap, Overshoot & Emotions
// ============================================================================

test('createGame creates frozen initial state and validates startingPlayer', () => {
  const g1 = createGame();
  assert.deepEqual(g1.positions, { 1: 0, 2: 0 });
  assert.equal(g1.currentPlayer, 1);
  assert.equal(g1.winner, null);
  assert.equal(g1.lastRoll, null);
  assert.equal(g1.consecutiveSixes, 0);
  assert.equal(g1.turnCount, 0);
  assert.equal(g1.lastMove, null);
  assert.equal(isGameOver(g1), false);
  assert.ok(Object.isFrozen(g1));
  assert.ok(Object.isFrozen(g1.positions));

  const g2 = createGame(2);
  assert.equal(g2.currentPlayer, 2);

  assert.throws(() => createGame(0), RangeError);
  assert.throws(() => createGame(3), RangeError);
});

test('rollDie returns integers 1..6 and supports injectable RNG', () => {
  assert.equal(rollDie(() => 0), 1);
  assert.equal(rollDie(() => 0.16), 1);
  assert.equal(rollDie(() => 0.17), 2);
  assert.equal(rollDie(() => 0.5), 4);
  assert.equal(rollDie(() => 0.999999), 6);
  assert.equal(rollDie(() => 1), 6);

  const counts = [0, 0, 0, 0, 0, 0, 0];
  const rng = mulberry32(42);
  for (let i = 0; i < 6000; i++) {
    const r = rollDie(rng);
    assert.ok(Number.isInteger(r) && r >= 1 && r <= 6);
    counts[r]++;
  }
  for (let face = 1; face <= 6; face++) {
    assert.ok(counts[face] > 850 && counts[face] < 1150, `balanced face ${face}: ${counts[face]}`);
  }
});

test('enter on ANY roll 1..6 from 0, immutability, and step-by-step hopPaths', () => {
  const start = createGame(1);

  // Rolling 1 from 0 -> lands on 1
  const r1 = applyRoll(start, 1);
  assert.equal(start.positions[1], 0, 'original state never mutated');
  assert.equal(start.turnCount, 0);
  assert.equal(r1.state.positions[1], 1);
  assert.equal(r1.state.positions[2], 0);
  assert.equal(r1.state.currentPlayer, 2);
  assert.deepEqual(r1.meta.hopPath, [1]);
  assert.equal(r1.meta.from, 0);
  assert.equal(r1.meta.landed, 1);
  assert.equal(r1.meta.to, 1);
  assert.equal(r1.meta.jump, null);
  assert.equal(r1.meta.overshot, false);
  assert.equal(r1.meta.bonusTurn, false);
  assert.equal(r1.meta.isChokka, false);

  // Rolling 2 from 0 -> lands on 2 and climbs ladder l1 (2 -> 21)!
  const r2 = applyRoll(start, 2);
  assert.deepEqual(r2.meta.hopPath, [1, 2]);
  assert.equal(r2.meta.landed, 2);
  assert.equal(r2.meta.to, 21);
  assert.deepEqual(r2.meta.jump, { type: 'ladder', id: 'l1', from: 2, to: 21 });
  assert.equal(r2.state.positions[1], 21);

  // Rolling 5 from 0 -> lands on 5 cleanly
  const r5 = applyRoll(start, 5);
  assert.deepEqual(r5.meta.hopPath, [1, 2, 3, 4, 5]);
  assert.equal(r5.state.positions[1], 5);

  // Rolling 6 from 0 -> lands on 6 with Chokka bonus turn!
  const r6 = applyRoll(start, 6);
  assert.deepEqual(r6.meta.hopPath, [1, 2, 3, 4, 5, 6]);
  assert.equal(r6.state.positions[1], 6);
  assert.equal(r6.meta.isChokka, true);
  assert.equal(r6.meta.bonusTurn, true);
  assert.equal(r6.state.currentPlayer, 1);
  assert.equal(r6.state.consecutiveSixes, 1);
});

test('ladder climbs and snake slides update state and meta accurately', () => {
  // Hero ladder jump: 24 + 3 = 27 -> 75
  const sLadder = makeState({ p1: 24, p2: 10, currentPlayer: 1 });
  const resL = applyRoll(sLadder, 3);
  assert.deepEqual(resL.meta.hopPath, [25, 26, 27]);
  assert.equal(resL.meta.landed, 27);
  assert.equal(resL.meta.to, 75);
  assert.deepEqual(resL.meta.jump, { type: 'ladder', id: 'l3', from: 27, to: 75 });
  assert.equal(resL.state.positions[1], 75);
  assert.equal(resL.state.currentPlayer, 2);

  // Heartbreaker snake slide: 95 + 3 = 98 -> 79
  const sSnake = makeState({ p1: 40, p2: 95, currentPlayer: 2 });
  const resS = applyRoll(sSnake, 3);
  assert.deepEqual(resS.meta.hopPath, [96, 97, 98]);
  assert.equal(resS.meta.landed, 98);
  assert.equal(resS.meta.to, 79);
  assert.deepEqual(resS.meta.jump, { type: 'snake', id: 's7', from: 98, to: 79 });
  assert.equal(resS.state.positions[2], 79);
  assert.equal(resS.state.currentPlayer, 1);
});

test('exact 100 overshoot stays put and exact 100 wins cleanly without bonus turn', () => {
  // Overshoot on non-6: stay at 97, turn passes
  const s97 = makeState({ p1: 97, p2: 50, currentPlayer: 1 });
  const over5 = applyRoll(s97, 5);
  assert.equal(over5.meta.overshot, true);
  assert.deepEqual(over5.meta.hopPath, []);
  assert.equal(over5.meta.from, 97);
  assert.equal(over5.meta.landed, 97);
  assert.equal(over5.meta.to, 97);
  assert.equal(over5.meta.jump, null);
  assert.equal(over5.meta.bonusTurn, false);
  assert.equal(over5.meta.winner, null);
  assert.equal(over5.state.positions[1], 97);
  assert.equal(over5.state.currentPlayer, 2);

  // Overshoot on 6 (Chokka): stays at 97, gets bonus roll (while consecutiveSixes < 2)
  const over6 = applyRoll(s97, 6);
  assert.equal(over6.meta.overshot, true);
  assert.deepEqual(over6.meta.hopPath, []);
  assert.equal(over6.meta.isChokka, true);
  assert.equal(over6.meta.bonusTurn, true);
  assert.equal(over6.state.positions[1], 97);
  assert.equal(over6.state.currentPlayer, 1);
  assert.equal(over6.state.consecutiveSixes, 1);

  // Exact win on 3 from 97
  const win3 = applyRoll(s97, 3);
  assert.equal(win3.meta.overshot, false);
  assert.deepEqual(win3.meta.hopPath, [98, 99, 100]);
  assert.equal(win3.meta.to, 100);
  assert.equal(win3.meta.winner, 1);
  assert.equal(win3.meta.bonusTurn, false);
  assert.equal(win3.state.winner, 1);
  assert.equal(isGameOver(win3.state), true);

  // Exact win on 6 (from 94): wins cleanly, bonusTurn must be false!
  const s94 = makeState({ p1: 94, p2: 80, currentPlayer: 1 });
  const win6 = applyRoll(s94, 6);
  assert.equal(win6.meta.isChokka, true);
  assert.equal(win6.meta.winner, 1);
  assert.equal(win6.meta.bonusTurn, false);
  assert.equal(win6.state.consecutiveSixes, 0);
  assert.equal(isGameOver(win6.state), true);

  // Post-win rolls are rejected cleanly with { illegal: true }
  const afterWin = applyRoll(win6.state, 4);
  assert.equal(afterWin.state, win6.state);
  assert.equal(afterWin.meta.illegal, true);

  // Invalid die rolls are rejected cleanly
  assert.equal(applyRoll(s97, 0).meta.illegal, true);
  assert.equal(applyRoll(s97, 7).meta.illegal, true);
  assert.equal(applyRoll(s97, 2.5).meta.illegal, true);
});

test('Chokka (rolling 6) caps bonus turns cleanly at 2 consecutive bonus rolls', () => {
  assert.equal(MAX_CONSECUTIVE_SIXES, 2);

  // Start at 10 -> 16 -> 22 -> 28 (all neutral squares: none are snakes/ladders!)
  let state = makeState({ p1: 10, p2: 10, currentPlayer: 1 });

  // 1st six: bonus #1
  let res = applyRoll(state, 6);
  state = res.state;
  assert.equal(state.positions[1], 16);
  assert.equal(res.meta.isChokka, true);
  assert.equal(res.meta.bonusTurn, true);
  assert.equal(state.consecutiveSixes, 1);
  assert.equal(state.currentPlayer, 1);

  // 2nd consecutive six: bonus #2
  res = applyRoll(state, 6);
  state = res.state;
  assert.equal(state.positions[1], 22);
  assert.equal(res.meta.isChokka, true);
  assert.equal(res.meta.bonusTurn, true);
  assert.equal(state.consecutiveSixes, 2);
  assert.equal(state.currentPlayer, 1);

  // 3rd consecutive six: move still counts (kid-friendly, no penalty!), bonusTurn false, turn passes!
  res = applyRoll(state, 6);
  state = res.state;
  assert.equal(state.positions[1], 28);
  assert.equal(res.meta.isChokka, true);
  assert.equal(res.meta.bonusTurn, false);
  assert.equal(state.consecutiveSixes, 0);
  assert.equal(state.currentPlayer, 2);
});

test('getBotEmotion covers all 7 reactive companion states', () => {
  const start = createGame(1);
  assert.equal(getBotEmotion(start, 2, 'idle'), 'idle');
  assert.equal(getBotEmotion(start, 2, 'rolling'), 'rolling');

  // Nervous when human (P1) is at >= 90
  const nearWin = makeState({ p1: 90, p2: 45, currentPlayer: 2 });
  assert.equal(getBotEmotion(nearWin, 2, 'idle'), 'nervous');

  // Happy right after Bot climbs a ladder
  const botLadder = applyRoll(makeState({ p1: 20, p2: 7, currentPlayer: 2 }), 2); // 9 -> 30
  assert.equal(botLadder.meta.jump?.type, 'ladder');
  assert.equal(getBotEmotion(botLadder.state, 2, 'idle'), 'happy');

  // Oops right after Bot slides down a snake
  const botSnake = applyRoll(makeState({ p1: 20, p2: 35, currentPlayer: 2 }), 3); // 38 -> 18
  assert.equal(botSnake.meta.jump?.type, 'snake');
  assert.equal(getBotEmotion(botSnake.state, 2, 'idle'), 'oops');

  // Win & Lose terminal emotions
  const botWins = applyRoll(makeState({ p1: 80, p2: 96, currentPlayer: 2 }), 4);
  assert.equal(getBotEmotion(botWins.state, 2, 'idle'), 'win');
  assert.equal(getBotEmotion(botWins.state, 2, 'rolling'), 'win');

  const humanWins = applyRoll(makeState({ p1: 96, p2: 80, currentPlayer: 1 }), 4);
  assert.equal(getBotEmotion(humanWins.state, 2, 'idle'), 'lose');
});

// ============================================================================
// 5. Monte Carlo Simulation (500 Complete Random Games)
// ============================================================================

test('Monte Carlo simulation: 500 complete random games terminate cleanly in kid-friendly turn range', () => {
  const NUM_GAMES = 500;
  const MAX_TURNS_SAFETY = 600;

  let totalTurns = 0;
  let maxTurns = 0;
  let p1Wins = 0;
  let p2Wins = 0;
  let ladderHits = 0;
  let snakeHits = 0;
  let chokkaBonuses = 0;
  let overshoots = 0;

  for (let g = 0; g < NUM_GAMES; g++) {
    let state = createGame(1);
    let steps = 0;

    while (!isGameOver(state) && steps < MAX_TURNS_SAFETY) {
      const roll = rollDie();
      const { state: next, meta } = applyRoll(state, roll);
      assert.notEqual(meta.illegal, true);
      if (meta.jump?.type === 'ladder') ladderHits++;
      if (meta.jump?.type === 'snake') snakeHits++;
      if (meta.bonusTurn) chokkaBonuses++;
      if (meta.overshot) overshoots++;
      state = next;
      steps++;
    }

    assert.equal(isGameOver(state), true, `game ${g} must finish within ${MAX_TURNS_SAFETY} turns`);
    assert.ok(state.winner === 1 || state.winner === 2);
    assert.equal(state.positions[state.winner], 100);
    const loser = state.winner === 1 ? 2 : 1;
    assert.ok(state.positions[loser] >= 0 && state.positions[loser] < 100);
    assert.equal(state.turnCount, steps);

    if (state.winner === 1) p1Wins++;
    else p2Wins++;

    totalTurns += steps;
    if (steps > maxTurns) maxTurns = steps;
  }

  const avgTurns = totalTurns / NUM_GAMES;
  assert.ok(
    avgTurns >= 25 && avgTurns <= 55,
    `expected kid-friendly avg turns in [25, 55], got ${avgTurns.toFixed(2)}`
  );
  assert.ok(p1Wins >= 180 && p2Wins >= 180, `balanced win split: P1=${p1Wins}, P2=${p2Wins}`);
  assert.ok(ladderHits > 100, `ladders actively triggered (${ladderHits})`);
  assert.ok(snakeHits > 100, `snakes actively triggered (${snakeHits})`);
  assert.ok(chokkaBonuses > 100, `chokka bonus turns triggered (${chokkaBonuses})`);
  assert.ok(overshoots > 50, `exact-100 overshoots triggered (${overshoots})`);
});
