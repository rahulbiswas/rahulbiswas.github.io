import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  WIN_LINES,
  LINE_TYPES,
  createGame,
  getLegalMoves,
  isLegalMove,
  applyMove,
  getWinningLine,
  getThreatCells,
  isGameOver,
} from '../js/engine.js';

import {
  chooseBotMove,
  getBotEmotion,
} from '../js/ai.js';

/**
 * Deterministic PRNG (Mulberry32) for reproducible statistical tests.
 */
function makeRng(seed = 123456789) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function playCells(cells, startingPlayer = 1) {
  let state = createGame(startingPlayer);
  let lastMeta = null;
  for (const cell of cells) {
    const res = applyMove(state, cell);
    assert.equal(res.meta.illegal, false, `Expected cell ${cell} to be legal`);
    state = res.state;
    lastMeta = res.meta;
  }
  return { state, lastMeta };
}

// ============================================================================
// 1. ENGINE — CLASSIC 3x3
// ============================================================================

describe('Engine — Classic 3x3', () => {
  it('exports exact frozen WIN_LINES and LINE_TYPES', () => {
    assert.equal(WIN_LINES.length, 8);
    assert.equal(LINE_TYPES.length, 8);
    assert.deepEqual(
      WIN_LINES.map((l) => [...l]),
      [
        [0, 1, 2],
        [3, 4, 5],
        [6, 7, 8],
        [0, 3, 6],
        [1, 4, 7],
        [2, 5, 8],
        [0, 4, 8],
        [2, 4, 6],
      ],
    );
    assert.deepEqual([...LINE_TYPES], ['h0', 'h1', 'h2', 'v0', 'v1', 'v2', 'd0', 'd1']);
    assert.ok(Object.isFrozen(WIN_LINES));
    assert.ok(Object.isFrozen(LINE_TYPES));
  });

  it('creates an immutable game state and validates startingPlayer', () => {
    const s = createGame();
    assert.equal(s.currentPlayer, 1);
    assert.equal(s.winner, null);
    assert.equal(s.winLine, null);
    assert.equal(s.isDraw, false);
    assert.equal(s.moveCount, 0);
    assert.equal(s.lastMove, null);
    assert.deepEqual([...s.board], [null, null, null, null, null, null, null, null, null]);
    assert.equal(isGameOver(s), false);
    assert.deepEqual(getLegalMoves(s), [0, 1, 2, 3, 4, 5, 6, 7, 8]);

    assert.ok(Object.isFrozen(s));
    assert.ok(Object.isFrozen(s.board));
    assert.throws(() => { s.currentPlayer = 2; }, TypeError);
    assert.throws(() => { s.board[0] = 1; }, TypeError);

    const s2 = createGame(2);
    assert.equal(s2.currentPlayer, 2);

    assert.throws(() => createGame(0), RangeError);
    assert.throws(() => createGame(3), RangeError);
  });

  it('applies legal moves immutably and rejects illegal moves cleanly', () => {
    const s0 = createGame(1);
    assert.equal(isLegalMove(s0, 4), true);
    assert.equal(isLegalMove(s0, -1), false);
    assert.equal(isLegalMove(s0, 9), false);
    assert.equal(isLegalMove(s0, 1.5), false);
    assert.equal(isLegalMove(s0, null), false);

    const r1 = applyMove(s0, 4);
    assert.equal(r1.meta.illegal, false);
    assert.equal(r1.meta.cell, 4);
    assert.equal(r1.meta.winner, null);
    assert.equal(r1.meta.winLine, null);
    assert.equal(r1.meta.isDraw, false);

    // Input state s0 untouched
    assert.equal(s0.board[4], null);
    assert.equal(s0.moveCount, 0);

    // Next state updated
    const s1 = r1.state;
    assert.equal(s1.board[4], 1);
    assert.equal(s1.currentPlayer, 2);
    assert.equal(s1.moveCount, 1);
    assert.deepEqual(s1.lastMove, { player: 1, cell: 4 });
    assert.equal(isLegalMove(s1, 4), false);

    // Illegal move returns exact same state reference with meta.illegal = true
    const bad = applyMove(s1, 4);
    assert.equal(bad.state, s1);
    assert.equal(bad.meta.illegal, true);

    const oob = applyMove(s1, 99);
    assert.equal(oob.state, s1);
    assert.equal(oob.meta.illegal, true);
  });

  it('detects all 8 winning lines for both players and halts further moves', () => {
    for (const startingPlayer of [1, 2]) {
      for (let idx = 0; idx < WIN_LINES.length; idx++) {
        const [a, b, c] = WIN_LINES[idx];
        const others = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((x) => x !== a && x !== b && x !== c);
        const { state, lastMeta } = playCells([a, others[0], b, others[1], c], startingPlayer);

        assert.equal(state.winner, startingPlayer);
        assert.equal(lastMeta.winner, startingPlayer);
        assert.equal(state.isDraw, false);
        assert.equal(isGameOver(state), true);
        assert.deepEqual(getLegalMoves(state), []);
        assert.equal(isLegalMove(state, others[2]), false);

        assert.equal(state.winLine.winner, startingPlayer);
        assert.equal(state.winLine.lineIndex, idx);
        assert.equal(state.winLine.lineType, LINE_TYPES[idx]);
        assert.deepEqual([...state.winLine.cells], [a, b, c]);
        assert.deepEqual(getWinningLine(state), state.winLine);
        assert.deepEqual(getWinningLine(state.board), state.winLine);
      }
    }
  });

  it('detects a full-board draw cleanly', () => {
    // 1 2 1 / 1 2 2 / 2 1 1
    const { state, lastMeta } = playCells([0, 1, 2, 4, 3, 5, 7, 6, 8]);
    assert.equal(state.winner, null);
    assert.equal(state.winLine, null);
    assert.equal(state.isDraw, true);
    assert.equal(lastMeta.isDraw, true);
    assert.equal(isGameOver(state), true);
    assert.deepEqual(getLegalMoves(state), []);
    assert.deepEqual(getThreatCells(state), []);
  });

  it('identifies win and block threat cells and prioritizes win on shared cells', () => {
    // P1: 0, 1 (wins at 2). P2: 5, 8 (also wins at 2). Cell 2 must report kind: 'win' for P1.
    const { state: shared } = playCells([0, 5, 1, 8]);
    assert.deepEqual(getThreatCells(shared, 1), [{ cell: 2, forPlayer: 1, kind: 'win' }]);

    // P1 has no win threat; P2 has 3, 4 -> cell 5 is a block threat for P1
    const { state: blockOnly } = playCells([0, 3, 7, 4]);
    assert.deepEqual(getThreatCells(blockOnly, 1), [{ cell: 5, forPlayer: 2, kind: 'block' }]);
  });
});

// ============================================================================
// 2. KAWAII BUNNY BOT & EMOTIONS
// ============================================================================

describe('AI — Kawaii Bunny Bot & Emotions', () => {
  it('returns all 7 companion emotions accurately', () => {
    const start = createGame(1);
    assert.equal(getBotEmotion(start, 2), 'idle');

    // After P1 plays center -> bot turn, no threats -> 'thinking'
    const s1 = applyMove(start, 4).state;
    assert.equal(getBotEmotion(s1, 2), 'thinking');

    // P1 threatens win (0, 1) -> 'nervous' on bot turn AND still 'nervous' on P1 turn if unblocked
    const { state: p1ThreatBotTurn } = playCells([0, 4, 1]);
    assert.equal(getBotEmotion(p1ThreatBotTurn, 2), 'nervous');
    const p1CanWinNow = applyMove(p1ThreatBotTurn, 8).state;
    assert.equal(getBotEmotion(p1CanWinNow, 2), 'nervous');

    // Bot threatens win (3, 4) -> 'excited' on both turns
    const { state: botThreatHumanTurn } = playCells([0, 3, 8, 4]);
    assert.equal(getBotEmotion(botThreatHumanTurn, 2), 'excited');
    const botCanWinNow = applyMove(botThreatHumanTurn, 6).state;
    assert.equal(getBotEmotion(botCanWinNow, 2), 'excited');

    // Terminal states
    assert.equal(getBotEmotion(applyMove(botCanWinNow, 5).state, 2), 'win');
    assert.equal(getBotEmotion(playCells([0, 3, 1, 4, 2]).state, 2), 'lose');
    assert.equal(getBotEmotion(playCells([0, 1, 2, 4, 3, 5, 7, 6, 8]).state, 2), 'draw');
  });

  it('returns null on game over and always chooses legal moves fast across 500 games', () => {
    const won = playCells([0, 3, 1, 4, 2]).state;
    assert.equal(chooseBotMove(won), null);
    assert.equal(chooseBotMove(null), null);

    const rng = makeRng(202604);
    let maxMs = 0;
    let totalMoves = 0;

    for (let g = 0; g < 500; g++) {
      let state = createGame((g % 2) + 1);
      while (!isGameOver(state)) {
        const t0 = performance.now();
        const cell = chooseBotMove(state, rng);
        const dt = performance.now() - t0;
        if (dt > maxMs) maxMs = dt;

        assert.equal(Number.isInteger(cell), true);
        assert.equal(isLegalMove(state, cell), true, `Bot returned illegal cell ${cell}`);
        state = applyMove(state, cell).state;
        totalMoves++;
      }
    }

    assert.ok(totalMoves > 2500);
    assert.ok(maxMs < 10, `Expected bot move < 10ms, got ${maxMs.toFixed(2)}ms`);
  });

  it('matches target tactical probabilities (~15% immediate win, ~20% immediate block)', () => {
    const rng = makeRng(7777);
    const TRIALS = 2000;

    // Bot (P2) has immediate win at cell 2
    const { state: winPos } = playCells([6, 0, 8, 1, 4]);
    // Human (P1) threatens immediate win at cell 2
    const { state: blockPos } = playCells([0, 4, 1]);

    let winsTaken = 0;
    let blocksTaken = 0;

    for (let i = 0; i < TRIALS; i++) {
      if (chooseBotMove(winPos, rng) === 2) winsTaken++;
      if (chooseBotMove(blockPos, rng) === 2) blocksTaken++;
    }

    const winRate = winsTaken / TRIALS;
    const blockRate = blocksTaken / TRIALS;

    assert.ok(winRate >= 0.11 && winRate <= 0.19, `Expected ~15% win rate, got ${(winRate * 100).toFixed(1)}%`);
    assert.ok(blockRate >= 0.16 && blockRate <= 0.24, `Expected ~20% block rate, got ${(blockRate * 100).toFixed(1)}%`);
  });

  it('lets a naive 5-year-old player win ~75–85% of games', () => {
    const rng = makeRng(2026);
    const GAMES = 2000;

    // Profile 1: Pure random naive player going first (no hints!)
    let randomWins = 0;
    for (let g = 0; g < GAMES; g++) {
      let s = createGame(1);
      while (!isGameOver(s)) {
        const cell = s.currentPlayer === 1
          ? getLegalMoves(s)[Math.floor(rng() * getLegalMoves(s).length)]
          : chooseBotMove(s, rng);
        s = applyMove(s, cell).state;
      }
      if (s.winner === 1) randomWins++;
    }
    const randomWinRate = randomWins / GAMES;
    assert.ok(
      randomWinRate >= 0.70 && randomWinRate <= 0.85,
      `Expected pure-random P1 win rate in [70%, 85%], got ${(randomWinRate * 100).toFixed(1)}%`,
    );

    // Profile 2: 5yo spotting 60% of 2-in-a-row wins without hints (P1)
    let kidWins = 0;
    for (let g = 0; g < GAMES; g++) {
      let s = createGame(1);
      while (!isGameOver(s)) {
        let cell;
        if (s.currentPlayer === 1) {
          const legal = getLegalMoves(s);
          const wt = getThreatCells(s, 1).find((t) => t.kind === 'win');
          cell = wt && rng() < 0.6 ? wt.cell : legal[Math.floor(rng() * legal.length)];
        } else {
          cell = chooseBotMove(s, rng);
        }
        s = applyMove(s, cell).state;
      }
      if (s.winner === 1) kidWins++;
    }
    const kidWinRate = kidWins / GAMES;
    assert.ok(
      kidWinRate >= 0.75 && kidWinRate <= 0.88,
      `Expected 5yo player win rate in [75%, 88%], got ${(kidWinRate * 100).toFixed(1)}%`,
    );
  });
});
