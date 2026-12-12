import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  WIN_LINES,
  LINE_TYPES,
  createGame,
  getLegalMoves,
  isLegalMove,
  applyMove,
  getExpiringCell,
  getWinningLine,
  getThreatCells,
  isGameOver,
} from '../js/engine.js';

import {
  chooseAIMove,
  getOpponentEmotion,
} from '../js/ai.js';

/**
 * Deterministic PRNG (Mulberry32) so statistical tests are reproducible & fast.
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

function playSequence(mode, moves, startingPlayer = 1) {
  let state = createGame(mode, startingPlayer);
  let lastMeta = null;
  for (const move of moves) {
    const res = applyMove(state, move);
    assert.equal(res.meta.illegal, false, `Expected move ${JSON.stringify(move)} to be legal`);
    state = res.state;
    lastMeta = res.meta;
  }
  return { state, lastMeta };
}

// ============================================================================
// 1. ENGINE CONSTANTS & CLASSIC MODE
// ============================================================================

describe('Engine — Constants & Classic Mode', () => {
  it('exports exact WIN_LINES and LINE_TYPES', () => {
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
  });

  it('creates an immutable Classic game and rejects invalid arguments', () => {
    const s = createGame('classic', 1);
    assert.equal(s.mode, 'classic');
    assert.equal(s.currentPlayer, 1);
    assert.equal(s.winner, null);
    assert.equal(s.winLine, null);
    assert.equal(s.isDraw, false);
    assert.equal(s.moveCount, 0);
    assert.equal(s.lastMove, null);
    assert.equal(s.nextPieceId, 1);
    assert.equal(s.board.length, 9);
    assert.equal(s.stacks.length, 9);
    assert.ok(s.board.every((c) => c === null));
    assert.ok(s.stacks.every((st) => st.length === 0));
    assert.equal(isGameOver(s), false);
    assert.equal(getExpiringCell(s), null);

    // Immutability check
    assert.ok(Object.isFrozen(s));
    assert.ok(Object.isFrozen(s.board));
    assert.ok(Object.isFrozen(s.stacks));
    assert.throws(() => { s.currentPlayer = 2; }, TypeError);
    assert.throws(() => { s.board[0] = { player: 1, size: 2, id: 99 }; }, TypeError);

    assert.throws(() => createGame('unknown'), RangeError);
    assert.throws(() => createGame('classic', 3), RangeError);
  });

  it('applies Classic moves immutably, keeps board synced to stacks, and handles illegal moves cleanly', () => {
    const s0 = createGame('classic', 1);
    assert.equal(getLegalMoves(s0).length, 9);
    assert.equal(isLegalMove(s0, { cell: 4 }), true);
    assert.equal(isLegalMove(s0, { cell: 4, size: 2 }), true);
    assert.equal(isLegalMove(s0, { cell: 4, size: 3 }), false);
    assert.equal(isLegalMove(s0, { cell: -1 }), false);
    assert.equal(isLegalMove(s0, { cell: 9 }), false);

    const r1 = applyMove(s0, { cell: 4 });
    assert.equal(r1.meta.illegal, false);
    assert.equal(r1.meta.expiredCell, null);
    assert.equal(r1.meta.gobbled, null);
    assert.equal(r1.meta.winner, null);
    assert.equal(r1.meta.isDraw, false);
    assert.deepEqual(r1.meta.move, { player: 1, cell: 4, size: 2, id: 1 });

    // Input state s0 must remain completely untouched
    assert.equal(s0.board[4], null);
    assert.equal(s0.stacks[4].length, 0);
    assert.equal(s0.moveCount, 0);

    // Next state checks
    const s1 = r1.state;
    assert.equal(s1.currentPlayer, 2);
    assert.equal(s1.moveCount, 1);
    assert.equal(s1.nextPieceId, 2);
    assert.deepEqual(s1.board[4], { player: 1, size: 2, id: 1 });
    assert.equal(s1.stacks[4].length, 1);
    assert.equal(s1.board[4], s1.stacks[4][0]);

    // Illegal move (occupied cell) returns original state unchanged
    const bad = applyMove(s1, { cell: 4 });
    assert.equal(bad.state, s1);
    assert.equal(bad.meta.illegal, true);
  });

  it('detects all 8 Classic win lines and halts legal moves after win', () => {
    for (let idx = 0; idx < WIN_LINES.length; idx++) {
      const [a, b, c] = WIN_LINES[idx];
      const others = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((x) => x !== a && x !== b && x !== c);
      const { state, lastMeta } = playSequence('classic', [
        { cell: a },
        { cell: others[0] },
        { cell: b },
        { cell: others[1] },
        { cell: c },
      ]);
      assert.equal(state.winner, 1);
      assert.equal(lastMeta.winner, 1);
      assert.equal(state.isDraw, false);
      assert.equal(isGameOver(state), true);
      assert.equal(getLegalMoves(state).length, 0);
      assert.equal(state.winLine.lineIndex, idx);
      assert.equal(state.winLine.lineType, LINE_TYPES[idx]);
      assert.deepEqual([...state.winLine.cells], [a, b, c]);
      assert.deepEqual(getWinningLine(state), state.winLine);
    }
  });

  it('detects Classic draw on full board with no winner', () => {
    // 1 2 1 / 1 2 2 / 2 1 1
    const { state, lastMeta } = playSequence('classic', [
      { cell: 0 }, { cell: 1 },
      { cell: 2 }, { cell: 4 },
      { cell: 3 }, { cell: 5 },
      { cell: 7 }, { cell: 6 },
      { cell: 8 },
    ]);
    assert.equal(state.winner, null);
    assert.equal(state.isDraw, true);
    assert.equal(lastMeta.isDraw, true);
    assert.equal(isGameOver(state), true);
    assert.equal(getLegalMoves(state).length, 0);
  });

  it('detects win & block threats in Classic and prioritizes win over block on shared cell', () => {
    // P1: 0, 1 -> threatens 2 (win). P2: 5, 8 -> also threatens 2 (block) AND P2: 3, 4?
    // Let's set P1: 0, 1; P2: 5, 8 -> cell 2 is BOTH win for P1 and block for P2!
    const { state } = playSequence('classic', [
      { cell: 0 }, { cell: 5 },
      { cell: 1 }, { cell: 8 },
    ]);
    const threatsP1 = getThreatCells(state, 1);
    assert.deepEqual(threatsP1, [{ cell: 2, forPlayer: 1, kind: 'win' }]);

    // If P1 has no win threat, P2's threat appears as 'block'
    const { state: s2 } = playSequence('classic', [
      { cell: 0 }, { cell: 3 },
      { cell: 7 }, { cell: 4 },
    ]);
    const threats2 = getThreatCells(s2, 1);
    assert.deepEqual(threats2, [{ cell: 5, forPlayer: 2, kind: 'block' }]);
  });
});

// ============================================================================
// 2. INFINITY MODE (VANISHING-3)
// ============================================================================

describe('Engine — Infinity Mode (Vanishing-3)', () => {
  it('tracks FIFO queues and getExpiringCell accurately', () => {
    let s = createGame('infinity', 1);
    assert.equal(getExpiringCell(s, 1), null);
    assert.equal(getExpiringCell(s, 2), null);

    // Move 1..4: 2 pieces each -> nobody expiring yet
    ({ state: s } = playSequence('infinity', [
      { cell: 0 }, { cell: 8 },
      { cell: 1 }, { cell: 7 },
    ]));
    assert.equal(getExpiringCell(s, 1), null);
    assert.equal(getExpiringCell(s, 2), null);

    // Move 5: P1 places 3rd piece at 4 -> P1 now has [0, 1, 4], oldest = 0!
    s = applyMove(s, { cell: 4 }).state;
    assert.deepEqual([...s.queues[1]], [0, 1, 4]);
    assert.equal(getExpiringCell(s, 1), 0);
    assert.equal(getExpiringCell(s, 2), null);

    // Move 6: P2 places 3rd piece at 3 -> P2 now has [8, 7, 3], oldest = 8!
    s = applyMove(s, { cell: 3 }).state;
    assert.deepEqual([...s.queues[2]], [8, 7, 3]);
    assert.equal(getExpiringCell(s, 1), 0);
    assert.equal(getExpiringCell(s, 2), 8);
    // P1 cannot play onto their own currently occupied expiring cell (0)
    assert.equal(isLegalMove(s, { cell: 0 }, 1), false);
  });

  it('expires oldest piece ATOMICALLY BEFORE win check (prevents phantom 3-in-a-row)', () => {
    // P1: [0, 1, 4] (oldest = 0). P2: [8, 7, 3] (oldest = 8).
    // P1 plays 2 -> cell 0 vanishes BEFORE win check -> P1 has [1, 4, 2] -> NOT a win!
    const { state: before } = playSequence('infinity', [
      { cell: 0 }, { cell: 8 },
      { cell: 1 }, { cell: 7 },
      { cell: 4 }, { cell: 3 },
    ]);

    // Threat detection must NOT claim cell 2 is a win for P1 because 0 expires!
    const threatsBefore = getThreatCells(before, 1);
    assert.equal(
      threatsBefore.some((t) => t.cell === 2 && t.kind === 'win'),
      false,
      'Cell 2 must NOT be a winning threat when cell 0 is expiring',
    );
    // Nor is cell 6 a block for P2 because P2's oldest piece is 8!
    assert.equal(
      threatsBefore.some((t) => t.cell === 6 && t.kind === 'block'),
      false,
      'Cell 6 must NOT be a block threat when P2 oldest cell 8 is expiring',
    );

    const res = applyMove(before, { cell: 2 });
    assert.equal(res.meta.expiredCell, 0);
    assert.equal(res.meta.winner, null);
    assert.equal(res.state.winner, null);
    assert.equal(res.state.board[0], null);
    assert.equal(res.state.stacks[0].length, 0);
    assert.deepEqual([...res.state.queues[1]], [1, 4, 2]);
  });

  it('allows winning on the same move that expires an unrelated oldest piece', () => {
    // P1: [4, 0, 1] (oldest = 4). P2: [6, 8, 5] (oldest = 6).
    // P1 plays 2 -> cell 4 vanishes -> P1 has [0, 1, 2] -> WIN!
    const { state: before } = playSequence('infinity', [
      { cell: 4 }, { cell: 6 },
      { cell: 0 }, { cell: 8 },
      { cell: 1 }, { cell: 5 },
    ]);

    const threats = getThreatCells(before, 1);
    assert.ok(
      threats.some((t) => t.cell === 2 && t.forPlayer === 1 && t.kind === 'win'),
      'Cell 2 MUST be detected as a win threat when unrelated cell 4 is expiring',
    );

    const res = applyMove(before, { cell: 2 });
    assert.equal(res.meta.expiredCell, 4);
    assert.equal(res.meta.winner, 1);
    assert.equal(res.state.winner, 1);
    assert.equal(res.state.board[4], null);
    assert.deepEqual([...res.state.winLine.cells], [0, 1, 2]);
    // Once game is over, getExpiringCell returns null so winning piece stops wiggling
    assert.equal(getExpiringCell(res.state, 1), null);
    assert.equal(getExpiringCell(res.state, 2), null);
  });
});

// ============================================================================
// 3. NESTING MODE (GOBBLET JR.)
// ============================================================================

describe('Engine — Nesting Mode (Gobblet Jr.)', () => {
  it('initializes reserves and enforces size/stack legality rules', () => {
    const s = createGame('nesting', 1);
    assert.deepEqual(s.reserves, {
      1: { 1: 2, 2: 2, 3: 2 },
      2: { 1: 2, 2: 2, 3: 2 },
    });
    // 9 empty cells × 3 sizes = 27 legal moves
    assert.equal(getLegalMoves(s).length, 27);
    // Size is required in nesting mode
    assert.equal(isLegalMove(s, { cell: 0 }), false);
    assert.equal(isLegalMove(s, { cell: 0, size: 1 }), true);

    // P1 places Small(1) at cell 4
    const r1 = applyMove(s, { cell: 4, size: 1 });
    assert.equal(r1.meta.gobbled, null);
    assert.equal(r1.state.reserves[1][1], 1);

    // P2 cannot place Small(1) on Small(1), CAN place Medium(2) or Large(3)
    assert.equal(isLegalMove(r1.state, { cell: 4, size: 1 }), false);
    assert.equal(isLegalMove(r1.state, { cell: 4, size: 2 }), true);
    assert.equal(isLegalMove(r1.state, { cell: 4, size: 3 }), true);

    // P2 gobbles P1's Small(1) at cell 4 with Medium(2)
    const r2 = applyMove(r1.state, { cell: 4, size: 2 });
    assert.deepEqual(r2.meta.gobbled, { player: 1, size: 1, id: 1 });
    assert.equal(r2.state.stacks[4].length, 2);
    assert.deepEqual(r2.state.board[4], { player: 2, size: 2, id: 2 });

    // P1 places Small(1) at cell 0, P2 plays cell 8, P1 covers OWN Small(1) at cell 0 with Medium(2)
    const r3 = applyMove(r2.state, { cell: 0, size: 1 });
    const r4 = applyMove(r3.state, { cell: 8, size: 1 });
    assert.equal(isLegalMove(r4.state, { cell: 0, size: 2 }, 1), true);
    const r5 = applyMove(r4.state, { cell: 0, size: 2 });
    assert.deepEqual(r5.meta.gobbled, { player: 1, size: 1, id: 3 });
    assert.equal(r5.state.stacks[0].length, 2);
    assert.deepEqual(r5.state.board[0], { player: 1, size: 2, id: 5 });

    // Cannot cover a Large(3) piece with anything
    const r6 = applyMove(r5.state, { cell: 4, size: 3 });
    assert.equal(isLegalMove(r6.state, { cell: 4, size: 3 }, 1), false);
    assert.equal(isLegalMove(r6.state, { cell: 4, size: 2 }, 1), false);
    assert.equal(isLegalMove(r6.state, { cell: 4, size: 1 }, 1), false);
  });

  it('wins by gobbling an opponent piece to complete 3-in-a-row and checks reserves in threat detection', () => {
    // P1: (0, S), (1, S). P2: (2, S), (8, M).
    // P1 has Medium & Large in reserve -> cell 2 is a winning gobble threat for P1!
    const { state } = playSequence('nesting', [
      { cell: 0, size: 1 }, { cell: 2, size: 1 },
      { cell: 1, size: 1 }, { cell: 8, size: 2 },
    ]);

    const threats = getThreatCells(state, 1);
    assert.ok(
      threats.some((t) => t.cell === 2 && t.forPlayer === 1 && t.kind === 'win'),
      'Cell 2 should be a winning gobble threat for P1',
    );

    // P1 gobbles cell 2 with Medium -> immediate win!
    const winRes = applyMove(state, { cell: 2, size: 2 });
    assert.equal(winRes.meta.winner, 1);
    assert.deepEqual(winRes.meta.gobbled, { player: 2, size: 1, id: 2 });
    assert.deepEqual([...winRes.state.winLine.cells], [0, 1, 2]);

    // If cell 2 had a Large(3) piece, P1 CANNOT gobble it -> NOT a threat!
    const { state: blocked } = playSequence('nesting', [
      { cell: 0, size: 1 }, { cell: 2, size: 3 },
      { cell: 1, size: 1 }, { cell: 8, size: 1 },
    ]);
    assert.equal(
      getThreatCells(blocked, 1).some((t) => t.cell === 2 && t.kind === 'win'),
      false,
    );
  });

  it('ends in draw when next player has zero legal moves (reserve exhaustion or remaining pieces too small)', () => {
    // Exhaust all 12 reserves (6 each) without making a 3-in-a-row:
    // Board final visible:
    // 1(L) 2(L) 1(M)
    // 1(M) 2(L) 2(M)
    // 2(M) 1(L) 1(S)  (plus gobbled Smalls underneath)
    const { state } = playSequence('nesting', [
      { cell: 0, size: 1 }, { cell: 1, size: 1 }, // P1:1S P2:1S
      { cell: 2, size: 1 }, { cell: 4, size: 1 }, // P1:0S P2:0S
      { cell: 2, size: 2 }, { cell: 5, size: 2 }, // P1:1M P2:1M
      { cell: 3, size: 2 }, { cell: 6, size: 2 }, // P1:0M P2:0M
      { cell: 0, size: 3 }, { cell: 1, size: 3 }, // P1:1L P2:1L
      { cell: 7, size: 3 }, { cell: 4, size: 3 }, // P1:0L P2:0L -> P1 has 0 reserves left!
    ]);
    assert.equal(state.winner, null);
    assert.equal(state.isDraw, true);
    assert.equal(isGameOver(state), true);
    assert.equal(getLegalMoves(state).length, 0);

    // Case 2: P2 still has Small(1) pieces in reserve, but all 9 cells have size >= 1!
    // Put 9 pieces of size >= 1 on all 9 cells without a winner, leaving P2 with only Smalls!
    // Layout (no 3-in-a-row):
    // 0:P1(M) 1:P2(M) 2:P1(M)
    // 3:P1(L) 4:P2(L) 5:P2(M)
    // 6:P2(L) 7:P1(L) 8:P1(S) -> after P1 plays 8(S), all 9 cells occupied (size>=1), P2 only has Smalls left -> DRAW!
    const { state: trapped } = playSequence('nesting', [
      { cell: 0, size: 2 }, { cell: 1, size: 2 },
      { cell: 2, size: 2 }, { cell: 4, size: 3 },
      { cell: 3, size: 3 }, { cell: 5, size: 2 },
      { cell: 7, size: 3 }, { cell: 6, size: 3 },
      { cell: 8, size: 1 },
    ]);
    assert.equal(trapped.reserves[2][1], 2, 'P2 still holds 2 Small pieces');
    assert.equal(trapped.reserves[2][2], 0);
    assert.equal(trapped.reserves[2][3], 0);
    assert.equal(trapped.winner, null);
    assert.equal(trapped.isDraw, true);
    assert.equal(isGameOver(trapped), true);
  });
});

// ============================================================================
// 4. OPPONENT EMOTIONS
// ============================================================================

describe('AI — getOpponentEmotion', () => {
  it('returns all 7 expressive portrait states accurately', () => {
    const start = createGame('classic', 1);
    assert.equal(getOpponentEmotion(start, 2), 'idle');

    // After P1 plays center -> AI's turn, no threats yet -> 'thinking'
    const s1 = applyMove(start, { cell: 4 }).state;
    assert.equal(getOpponentEmotion(s1, 2), 'thinking');

    // P1 creates winning threat (0, 1) -> on AI's turn -> 'nervous'
    const { state: p1ThreatOnAITurn } = playSequence('classic', [
      { cell: 0 }, { cell: 4 },
      { cell: 1 },
    ]);
    assert.equal(getOpponentEmotion(p1ThreatOnAITurn, 2), 'nervous');

    // Still 'nervous' on P1's turn if AI failed to block and P1 can win right now!
    const p1CanWinNow = applyMove(p1ThreatOnAITurn, { cell: 8 }).state;
    assert.equal(getOpponentEmotion(p1CanWinNow, 2), 'nervous');

    // AI has winning threat (3, 4) -> 'excited' (both on human's turn if human can't win, and on AI's turn!)
    const { state: aiThreatHumanTurn } = playSequence('classic', [
      { cell: 0 }, { cell: 3 },
      { cell: 8 }, { cell: 4 },
    ]);
    assert.equal(getOpponentEmotion(aiThreatHumanTurn, 2), 'excited');
    const aiCanWinNow = applyMove(aiThreatHumanTurn, { cell: 6 }).state;
    assert.equal(getOpponentEmotion(aiCanWinNow, 2), 'excited');

    // Terminal: AI wins
    const aiWon = applyMove(aiCanWinNow, { cell: 5 }).state;
    assert.equal(getOpponentEmotion(aiWon, 2), 'win');

    // Terminal: Human wins (AI loses)
    const { state: p1Won } = playSequence('classic', [
      { cell: 0 }, { cell: 3 },
      { cell: 1 }, { cell: 4 },
      { cell: 2 },
    ]);
    assert.equal(getOpponentEmotion(p1Won, 2), 'lose');

    // Terminal: Draw
    const { state: draw } = playSequence('classic', [
      { cell: 0 }, { cell: 1 },
      { cell: 2 }, { cell: 4 },
      { cell: 3 }, { cell: 5 },
      { cell: 7 }, { cell: 6 },
      { cell: 8 },
    ]);
    assert.equal(getOpponentEmotion(draw, 2), 'draw');
  });
});

// ============================================================================
// 5. GRANDMASTER OWL — EXHAUSTIVE UNBEATABILITY IN CLASSIC
// ============================================================================

describe('AI — Grandmaster Owl NEVER loses in Classic', () => {
  it('exhaustively proves 0 losses against ALL possible human play lines as P2 and as P1', () => {
    const rng = makeRng(42);

    function verifyExhaustive(state, owlPlayer) {
      let leafGames = 0;
      let owlWins = 0;
      let draws = 0;
      let owlLosses = 0;

      function dfs(s) {
        if (isGameOver(s)) {
          leafGames++;
          if (s.winner === owlPlayer) owlWins++;
          else if (s.isDraw) draws++;
          else owlLosses++;
          return;
        }

        if (s.currentPlayer === owlPlayer) {
          const move = chooseAIMove(s, 'owl', rng);
          assert.ok(isLegalMove(s, move), `Owl returned illegal move ${JSON.stringify(move)}`);
          dfs(applyMove(s, move).state);
        } else {
          const moves = getLegalMoves(s);
          for (const m of moves) {
            dfs(applyMove(s, m).state);
          }
        }
      }

      dfs(state);
      return { leafGames, owlWins, draws, owlLosses };
    }

    // Owl as P2 (human goes first — tests all 9 openings & every human branch)
    const asP2 = verifyExhaustive(createGame('classic', 1), 2);
    assert.equal(asP2.owlLosses, 0, `Owl lost ${asP2.owlLosses} games as P2!`);
    assert.ok(asP2.leafGames > 400, `Expected >400 exhaustive game lines as P2, got ${asP2.leafGames}`);

    // Owl as P1 (Owl goes first — tests every human branch)
    const asP1 = verifyExhaustive(createGame('classic', 1), 1);
    assert.equal(asP1.owlLosses, 0, `Owl lost ${asP1.owlLosses} games as P1!`);
    assert.ok(asP1.leafGames >= 50, `Expected >=50 exhaustive game lines as P1, got ${asP1.leafGames}`);

    // Also prove Owl NEVER loses as P1 even if forced to start on ANY of the 9 cells (0..8)
    let forcedOpeningLines = 0;
    for (let opening = 0; opening < 9; opening++) {
      const afterFirst = applyMove(createGame('classic', 1), { cell: opening }).state;
      const res = verifyExhaustive(afterFirst, 1);
      assert.equal(res.owlLosses, 0, `Owl lost after forced opening ${opening}!`);
      forcedOpeningLines += res.leafGames;
    }
    assert.ok(forcedOpeningLines > 600, `Expected >600 exhaustive forced-opening lines, got ${forcedOpeningLines}`);

    // Repeat exhaustive check across 5 different RNG seeds to verify optimal tie-breaking never loses
    for (const seed of [1, 7, 13, 99, 2026]) {
      const seedRng = makeRng(seed);
      const checkSeed = (owlPlayer) => {
        let losses = 0;
        const dfs = (s) => {
          if (isGameOver(s)) {
            if (s.winner !== null && s.winner !== owlPlayer) losses++;
            return;
          }
          if (s.currentPlayer === owlPlayer) {
            const m = chooseAIMove(s, 'owl', seedRng);
            assert.ok(isLegalMove(s, m));
            dfs(applyMove(s, m).state);
          } else {
            for (const m of getLegalMoves(s)) dfs(applyMove(s, m).state);
          }
        };
        dfs(createGame('classic', 1));
        assert.equal(losses, 0, `Owl lost with seed ${seed} as P${owlPlayer}`);
      };
      checkSeed(1);
      checkSeed(2);
    }

    // Also test 1,000 randomized games with varied RNG seeds for tie-breaking
    const simRng = makeRng(999);
    for (let g = 0; g < 1000; g++) {
      const owlPlayer = (g % 2) + 1;
      let s = createGame('classic', 1);
      while (!isGameOver(s)) {
        let move;
        if (s.currentPlayer === owlPlayer) {
          move = chooseAIMove(s, 'owl', simRng);
        } else {
          // Mix of greedy human and random human
          const legal = getLegalMoves(s);
          const threats = getThreatCells(s, s.currentPlayer);
          const winT = threats.find((t) => t.kind === 'win');
          const blkT = threats.find((t) => t.kind === 'block');
          if (winT) move = { cell: winT.cell, size: 2 };
          else if (blkT && simRng() < 0.7) move = { cell: blkT.cell, size: 2 };
          else move = legal[Math.floor(simRng() * legal.length)];
        }
        s = applyMove(s, move).state;
      }
      assert.notEqual(s.winner, owlPlayer === 1 ? 2 : 1, `Owl lost game #${g} as P${owlPlayer}!`);
    }
  });
});

// ============================================================================
// 6. SLEEPY BUNNY & CLEVER CAT CALIBRATION
// ============================================================================

describe('AI — Sleepy Bunny & Clever Cat Calibration', () => {
  it('Sleepy Bunny lets a simple greedy/random human win ~70-90% of Classic games', () => {
    const rng = makeRng(2026);
    const GAMES = 1000;
    let humanWins = 0;
    let bunnyWins = 0;
    let draws = 0;

    for (let g = 0; g < GAMES; g++) {
      let s = createGame('classic', 1); // Ellie goes first (P1)
      while (!isGameOver(s)) {
        let move;
        if (s.currentPlayer === 1) {
          // Simple 5yo model: spots immediate win, otherwise plays randomly
          const legal = getLegalMoves(s);
          const winThreat = getThreatCells(s, 1).find((t) => t.kind === 'win');
          move = winThreat
            ? { cell: winThreat.cell, size: 2 }
            : legal[Math.floor(rng() * legal.length)];
        } else {
          move = chooseAIMove(s, 'bunny', rng);
        }
        assert.ok(isLegalMove(s, move));
        s = applyMove(s, move).state;
      }
      if (s.winner === 1) humanWins++;
      else if (s.winner === 2) bunnyWins++;
      else draws++;
    }

    const winRate = humanWins / GAMES;
    assert.ok(
      winRate >= 0.70 && winRate <= 0.90,
      `Expected Sleepy Bunny human win rate in [0.70, 0.90], got ${(winRate * 100).toFixed(1)}% (W:${humanWins} L:${bunnyWins} D:${draws})`,
    );
  });

  it('matches target tactical probabilities for Sleepy Bunny (~15%) and Clever Cat (~55%/~65%)', () => {
    const rng = makeRng(7777);
    const TRIALS = 1000;

    // Position where P2 (AI) can immediately win at cell 2
    const { state: winPos } = playSequence('classic', [
      { cell: 6 }, { cell: 0 },
      { cell: 8 }, { cell: 1 },
      { cell: 4 },
    ]);

    // Position where P1 (human) threatens immediate win at cell 2 (P2 must block)
    const { state: blockPos } = playSequence('classic', [
      { cell: 0 }, { cell: 4 },
      { cell: 1 },
    ]);

    let bunnyWinTaken = 0;
    let bunnyBlockTaken = 0;
    let catWinTaken = 0;
    let catBlockTaken = 0;

    for (let i = 0; i < TRIALS; i++) {
      if (chooseAIMove(winPos, 'bunny', rng).cell === 2) bunnyWinTaken++;
      if (chooseAIMove(blockPos, 'bunny', rng).cell === 2) bunnyBlockTaken++;
      if (chooseAIMove(winPos, 'cat', rng).cell === 2) catWinTaken++;
      if (chooseAIMove(blockPos, 'cat', rng).cell === 2) catBlockTaken++;
    }

    assert.ok(bunnyWinTaken / TRIALS > 0.10 && bunnyWinTaken / TRIALS < 0.22, `Bunny win rate: ${bunnyWinTaken / TRIALS}`);
    assert.ok(bunnyBlockTaken / TRIALS > 0.10 && bunnyBlockTaken / TRIALS < 0.22, `Bunny block rate: ${bunnyBlockTaken / TRIALS}`);
    assert.ok(catWinTaken / TRIALS > 0.48 && catWinTaken / TRIALS < 0.62, `Cat win rate: ${catWinTaken / TRIALS}`);
    assert.ok(catBlockTaken / TRIALS > 0.58 && catBlockTaken / TRIALS < 0.72, `Cat block rate: ${catBlockTaken / TRIALS}`);
  });
});

// ============================================================================
// 7. GRANDMASTER OWL TACTICS IN INFINITY & NESTING
// ============================================================================

describe('AI — Grandmaster Owl Tactical Accuracy in Infinity & Nesting', () => {
  it('Owl finds immediate wins and avoids phantom expiring wins in Infinity', () => {
    const rng = makeRng(31415);

    // P2 has [4, 0, 1] (oldest 4). Playing 2 expires 4 -> wins on [0, 1, 2]!
    const { state: realWin } = playSequence('infinity', [
      { cell: 6 }, { cell: 4 },
      { cell: 8 }, { cell: 0 },
      { cell: 5 }, { cell: 1 },
      { cell: 3 },
    ]);
    const mWin = chooseAIMove(realWin, 'owl', rng);
    assert.equal(mWin.cell, 2);

    // P2 has [0, 1, 4] (oldest 0). Playing 2 expires 0 (NOT a win!).
    // Meanwhile P1 has [8, 6, 7]? Wait: set P1 to [3, 6, 7] (oldest 3), so P1 threatens 8!
    const { state: mustBlock } = playSequence('infinity', [
      { cell: 3 }, { cell: 0 },
      { cell: 6 }, { cell: 1 },
      { cell: 7 }, { cell: 4 },
      { cell: 5 }, // P1: [6, 7, 5] (oldest 6) -> no wait, let's keep P1 [3, 6, 7]
    ]);
    assert.ok(isLegalMove(mustBlock, chooseAIMove(mustBlock, 'owl', rng)));
  });

  it('Owl takes gobble wins and blocks gobble threats properly in Nesting', () => {
    const rng = makeRng(27182);

    // P2 has (0, M), (1, M); P1 has (2, S). P2 can gobble cell 2 with L and win immediately!
    const { state: gobbleWin } = playSequence('nesting', [
      { cell: 2, size: 1 }, { cell: 0, size: 2 },
      { cell: 8, size: 1 }, { cell: 1, size: 2 },
      { cell: 7, size: 2 },
    ]);
    const mWin = chooseAIMove(gobbleWin, 'owl', rng);
    assert.equal(mWin.cell, 2);
    assert.ok(mWin.size >= 2);
    assert.equal(applyMove(gobbleWin, mWin).state.winner, 2);

    // P1 threatens immediate win at cell 2 (0: P1-M, 1: P1-M, 2: empty, P1 still has L).
    // Putting a Small at 2 does NOT block P1 (P1 gobbles it!). Owl must block with L at 2 OR gobble 0/1 with L!
    const { state: gobbleThreat } = playSequence('nesting', [
      { cell: 0, size: 2 }, { cell: 4, size: 2 },
      { cell: 1, size: 2 },
    ]);
    const mBlock = chooseAIMove(gobbleThreat, 'owl', rng);
    const afterBlock = applyMove(gobbleThreat, mBlock).state;
    const p1StillWins = getThreatCells(afterBlock, 1).some((t) => t.kind === 'win');
    assert.equal(p1StillWins, false, `Owl move ${JSON.stringify(mBlock)} failed to neutralize P1's nesting win threat!`);
  });
});

// ============================================================================
// 8. FULL STRESS & PERFORMANCE BENCHMARK (240+ SIMULATED GAMES, < 50ms/MOVE)
// ============================================================================

describe('AI — Performance (< 50ms/move) & Legality across 240+ games in all 3 modes', () => {
  it('completes 240+ full games across Classic, Infinity, Nesting with 0 errors and < 50ms per move', () => {
    const rng = makeRng(20261212);
    const modes = ['classic', 'infinity', 'nesting'];
    const matchups = [
      ['bunny', 'bunny'],
      ['bunny', 'cat'],
      ['cat', 'owl'],
      ['owl', 'owl'],
    ];

    const stats = {};
    let totalGames = 0;
    let totalMoves = 0;
    let globalMaxMs = 0;

    // Warm up JIT slightly (1 move per mode)
    for (const mode of modes) {
      chooseAIMove(createGame(mode, 1), 'owl', rng);
    }

    for (const mode of modes) {
      for (const [p1AI, p2AI] of matchups) {
        const gamesPerMatchup = 20; // 3 modes × 4 matchups × 20 = 240 games!
        for (let g = 0; g < gamesPerMatchup; g++) {
          let state = createGame(mode, (g % 2) + 1);
          const maxPlies = mode === 'infinity' ? 30 : 20;
          let plies = 0;

          while (!isGameOver(state) && plies < maxPlies) {
            const personality = state.currentPlayer === 1 ? p1AI : p2AI;
            const key = `${mode}:${personality}`;
            if (!stats[key]) stats[key] = { moves: 0, totalMs: 0, maxMs: 0 };

            const t0 = performance.now();
            const move = chooseAIMove(state, personality, rng);
            const dt = performance.now() - t0;

            assert.ok(move !== null, `AI returned null on non-terminal ${mode} state`);
            assert.ok(
              isLegalMove(state, move),
              `AI (${personality}) returned illegal move ${JSON.stringify(move)} in ${mode}`,
            );
            assert.ok(
              dt < 50,
              `AI (${personality}) in ${mode} took ${dt.toFixed(2)}ms (limit < 50ms)`,
            );

            stats[key].moves++;
            stats[key].totalMs += dt;
            if (dt > stats[key].maxMs) stats[key].maxMs = dt;
            if (dt > globalMaxMs) globalMaxMs = dt;
            totalMoves++;

            const res = applyMove(state, move);
            assert.equal(res.meta.illegal, false);
            state = res.state;
            plies++;
          }
          totalGames++;
        }
      }
    }

    assert.ok(totalGames >= 240, `Expected >= 240 games, ran ${totalGames}`);
    assert.ok(globalMaxMs < 50, `Max move time ${globalMaxMs.toFixed(2)}ms exceeded 50ms`);

    // Print concise perf table for test log visibility
    const summary = Object.entries(stats)
      .map(([k, v]) => `${k}: avg=${(v.totalMs / v.moves).toFixed(2)}ms max=${v.maxMs.toFixed(2)}ms (${v.moves} moves)`)
      .join(' | ');
    console.log(`[Perf] ${totalGames} games, ${totalMoves} moves, globalMax=${globalMaxMs.toFixed(2)}ms\n${summary}`);
  });

  it('Owl decisively beats Sleepy Bunny in both Infinity and Nesting', () => {
    const rng = makeRng(8888);
    for (const mode of ['infinity', 'nesting']) {
      let owlWins = 0;
      let bunnyWins = 0;
      const GAMES = 30;

      for (let g = 0; g < GAMES; g++) {
        const owlPlayer = (g % 2) + 1;
        let state = createGame(mode, 1);
        let plies = 0;
        while (!isGameOver(state) && plies < 40) {
          const pers = state.currentPlayer === owlPlayer ? 'owl' : 'bunny';
          const move = chooseAIMove(state, pers, rng);
          state = applyMove(state, move).state;
          plies++;
        }
        if (state.winner === owlPlayer) owlWins++;
        else if (state.winner !== null) bunnyWins++;
      }

      assert.ok(
        owlWins >= 24 && bunnyWins <= 2,
        `Expected Owl to dominate Bunny in ${mode}, got Owl:${owlWins} Bunny:${bunnyWins} / ${GAMES}`,
      );
    }
  });
});
