import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  CELL_SIZE,
  GRID_DIM,
  HOME_COLUMNS,
  HOME_ENTRY_INDEX,
  HOME_FINISH_SLOTS,
  HOME_STEP,
  MAX_OUTER_STEP,
  OUTER_TRACK,
  PLAYER_ORDER,
  SAFE_TRACK_INDICES,
  STAR_ONLY_INDICES,
  START_INDEX,
  SVG_SIZE,
  TRACK_LENGTH,
  YARD_SLOTS,
  YARD_STEP,
  cellToCoords,
  isSafeTrackIndex,
  stepToTrackIndex,
  tokenCoords,
} from '../js/board-data.js';

import {
  MAX_CONSECUTIVE_SIXES,
  applyMove,
  applyRoll,
  chooseBotToken,
  createGame,
  getBotEmotion,
  getLegalTokenIds,
  isGameOver,
  rollDie,
} from '../js/engine.js';

/** Deterministic Mulberry32 PRNG for reproducible tests & Monte Carlo runs. */
function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Helper to construct a custom frozen state for deterministic rule tests. */
function makeCustomState(overrides = {}) {
  const base = createGame(overrides.mode ?? 'bot');
  const merged = { ...base, ...overrides };
  if (overrides.tokens) {
    const frozenTokens = {};
    for (const [k, v] of Object.entries(overrides.tokens)) {
      frozenTokens[k] = Object.freeze([...v]);
    }
    merged.tokens = Object.freeze(frozenTokens);
  }
  if (overrides.movableTokenIds) {
    merged.movableTokenIds = Object.freeze([...overrides.movableTokenIds]);
  }
  return Object.freeze(merged);
}

describe('board-data.js — 15×15 Classic Ludo Geometry', () => {
  it('defines exact 52 unique outer track squares forming a closed clockwise loop', () => {
    assert.equal(GRID_DIM, 15);
    assert.equal(CELL_SIZE, 100);
    assert.equal(SVG_SIZE, 1500);
    assert.equal(TRACK_LENGTH, 52);
    assert.equal(OUTER_TRACK.length, 52);

    const seen = new Set();
    const diagonalTurnIndices = new Set([4, 17, 30, 43]);

    for (let i = 0; i < 52; i++) {
      const [r, c] = OUTER_TRACK[i];
      assert.ok(Number.isInteger(r) && r >= 0 && r < 15, `row out of range at ${i}`);
      assert.ok(Number.isInteger(c) && c >= 0 && c < 15, `col out of range at ${i}`);

      // Must not overlap any of the four 6x6 yards or the 3x3 center box
      const inTopLeftYard = r <= 5 && c <= 5;
      const inTopRightYard = r <= 5 && c >= 9;
      const inBottomLeftYard = r >= 9 && c <= 5;
      const inBottomRightYard = r >= 9 && c >= 9;
      const inCenter = r >= 6 && r <= 8 && c >= 6 && c <= 8;
      assert.equal(
        inTopLeftYard || inTopRightYard || inBottomLeftYard || inBottomRightYard || inCenter,
        false,
        `OUTER_TRACK[${i}] = (${r},${c}) overlaps yard or center`,
      );

      const key = `${r},${c}`;
      assert.equal(seen.has(key), false, `Duplicate outer track cell (${key}) at index ${i}`);
      seen.add(key);

      // Step continuity around the closed loop
      const [nr, nc] = OUTER_TRACK[(i + 1) % 52];
      const dr = Math.abs(nr - r);
      const dc = Math.abs(nc - c);
      if (diagonalTurnIndices.has(i)) {
        assert.equal(dr, 1, `Diagonal turn ${i} -> ${i + 1} should have |dr|=1`);
        assert.equal(dc, 1, `Diagonal turn ${i} -> ${i + 1} should have |dc|=1`);
      } else {
        assert.equal(
          dr + dc,
          1,
          `Adjacent track squares ${i}=(${r},${c}) and ${(i + 1) % 52}=(${nr},${nc}) must have Manhattan distance 1`,
        );
      }
    }

    // Verify exact 4 corner diagonal turns around the 3x3 center box
    assert.deepEqual(OUTER_TRACK[4], [9, 6]);
    assert.deepEqual(OUTER_TRACK[5], [8, 5]);
    assert.deepEqual(OUTER_TRACK[17], [6, 5]);
    assert.deepEqual(OUTER_TRACK[18], [5, 6]);
    assert.deepEqual(OUTER_TRACK[30], [5, 8]);
    assert.deepEqual(OUTER_TRACK[31], [6, 9]);
    assert.deepEqual(OUTER_TRACK[43], [8, 9]);
    assert.deepEqual(OUTER_TRACK[44], [9, 8]);

    // Verify clockwise orientation in screen coords (x right, y down) via shoelace signed area > 0
    let signedArea2 = 0;
    for (let i = 0; i < 52; i++) {
      const a = cellToCoords(OUTER_TRACK[i][0], OUTER_TRACK[i][1]);
      const b = cellToCoords(OUTER_TRACK[(i + 1) % 52][0], OUTER_TRACK[(i + 1) % 52][1]);
      signedArea2 += a.x * b.y - b.x * a.y;
    }
    assert.ok(signedArea2 > 0, `Expected clockwise positive signed area, got ${signedArea2}`);
  });

  it('places all 4 player starts and 8 safe stars on exact expected coordinates', () => {
    assert.deepEqual(PLAYER_ORDER, ['red', 'green', 'blue', 'yellow']);
    assert.deepEqual(START_INDEX, { red: 0, green: 13, blue: 26, yellow: 39 });

    assert.deepEqual(OUTER_TRACK[START_INDEX.red], [13, 6]);
    assert.deepEqual(OUTER_TRACK[START_INDEX.green], [6, 1]);
    assert.deepEqual(OUTER_TRACK[START_INDEX.blue], [1, 8]);
    assert.deepEqual(OUTER_TRACK[START_INDEX.yellow], [8, 13]);

    const expectedSafe = [0, 8, 13, 21, 26, 34, 39, 47];
    assert.equal(SAFE_TRACK_INDICES.size, 8);
    for (const idx of expectedSafe) {
      assert.equal(SAFE_TRACK_INDICES.has(idx), true);
      assert.equal(isSafeTrackIndex(idx), true);
    }
    assert.equal(isSafeTrackIndex(1), false);
    assert.equal(isSafeTrackIndex(null), false);

    assert.deepEqual(STAR_ONLY_INDICES, [8, 21, 34, 47]);
    assert.deepEqual(OUTER_TRACK[8], [8, 2]);
    assert.deepEqual(OUTER_TRACK[21], [2, 6]);
    assert.deepEqual(OUTER_TRACK[34], [6, 12]);
    assert.deepEqual(OUTER_TRACK[47], [12, 8]);
  });

  it('defines 4 distinct home columns connecting each player home entry cleanly to center', () => {
    const outerKeys = new Set(OUTER_TRACK.map(([r, c]) => `${r},${c}`));
    const homeKeys = new Set();

    const expectedCenterEdge = {
      red: [8, 7],
      green: [7, 6],
      blue: [6, 7],
      yellow: [7, 8],
    };

    for (const player of PLAYER_ORDER) {
      const col = HOME_COLUMNS[player];
      assert.equal(col.length, 5, `${player} home column must have 5 squares`);

      // Step 50 (home entry mouth) connects cleanly with Manhattan dist 1 to step 51
      const entryIdx = stepToTrackIndex(player, MAX_OUTER_STEP);
      assert.equal(entryIdx, HOME_ENTRY_INDEX[player]);
      const [er, ec] = OUTER_TRACK[entryIdx];
      const [fr, fc] = col[0];
      assert.equal(
        Math.abs(er - fr) + Math.abs(ec - fc),
        1,
        `${player} home entry (${er},${ec}) must touch home col start (${fr},${fc})`,
      );

      for (let i = 0; i < col.length; i++) {
        const [r, c] = col[i];
        const key = `${r},${c}`;
        assert.equal(outerKeys.has(key), false, `Home col overlaps outer track at (${key})`);
        assert.equal(homeKeys.has(key), false, `Duplicate home col cell (${key})`);
        homeKeys.add(key);

        if (i > 0) {
          const [pr, pc] = col[i - 1];
          assert.equal(Math.abs(r - pr) + Math.abs(c - pc), 1);
        }
      }

      // Final home column cell (step 55) touches center triangle edge
      const [lr, lc] = col[4];
      const [cr, cc] = expectedCenterEdge[player];
      assert.equal(Math.abs(lr - cr) + Math.abs(lc - cc), 1);
    }

    assert.equal(homeKeys.size, 20);
  });

  it('places yard slots inside each 6x6 yard and finish slots inside each center triangle', () => {
    const yardBounds = {
      red: { minX: 0, maxX: 600, minY: 900, maxY: 1500 },
      green: { minX: 0, maxX: 600, minY: 0, maxY: 600 },
      blue: { minX: 900, maxX: 1500, minY: 0, maxY: 600 },
      yellow: { minX: 900, maxX: 1500, minY: 900, maxY: 1500 },
    };

    for (const player of PLAYER_ORDER) {
      const b = yardBounds[player];
      const ySlots = YARD_SLOTS[player];
      assert.equal(ySlots.length, 4);
      const seenY = new Set();
      for (const s of ySlots) {
        assert.ok(s.x > b.minX + 80 && s.x < b.maxX - 80);
        assert.ok(s.y > b.minY + 80 && s.y < b.maxY - 80);
        seenY.add(`${s.x},${s.y}`);
      }
      assert.equal(seenY.size, 4);

      const fSlots = HOME_FINISH_SLOTS[player];
      assert.equal(fSlots.length, 4);
      const seenF = new Set();
      for (const s of fSlots) {
        assert.ok(s.x > 600 && s.x < 900 && s.y > 600 && s.y < 900);
        // Strictly inside the player's own triangle around (750, 750)
        const dx = s.x - 750;
        const dy = s.y - 750;
        if (player === 'red') assert.ok(dy > 0 && Math.abs(dx) < dy);
        if (player === 'green') assert.ok(dx < 0 && Math.abs(dy) < -dx);
        if (player === 'blue') assert.ok(dy < 0 && Math.abs(dx) < -dy);
        if (player === 'yellow') assert.ok(dx > 0 && Math.abs(dy) < dx);
        assert.ok(Math.hypot(dx, dy) >= 55, 'Keep clearance around central lotus emblem');
        seenF.add(`${s.x},${s.y}`);
      }
      assert.equal(seenF.size, 4);
    }
  });

  it('maps stepToTrackIndex and tokenCoords accurately across all steps and validates inputs', () => {
    assert.equal(stepToTrackIndex('red', -1), null);
    assert.equal(stepToTrackIndex('red', 0), 0);
    assert.equal(stepToTrackIndex('red', 50), 50);
    assert.equal(stepToTrackIndex('red', 51), null);
    assert.equal(stepToTrackIndex('red', 56), null);

    assert.equal(stepToTrackIndex('green', 0), 13);
    assert.equal(stepToTrackIndex('green', 50), 11);
    assert.equal(stepToTrackIndex('blue', 0), 26);
    assert.equal(stepToTrackIndex('blue', 50), 24);
    assert.equal(stepToTrackIndex('yellow', 0), 39);
    assert.equal(stepToTrackIndex('yellow', 50), 37);

    assert.deepEqual(cellToCoords(0, 0), { x: 50, y: 50 });
    assert.deepEqual(cellToCoords(14, 14), { x: 1450, y: 1450 });
    assert.deepEqual(tokenCoords('red', 0, -1), YARD_SLOTS.red[0]);
    assert.deepEqual(tokenCoords('red', 0, 0), cellToCoords(13, 6));
    assert.deepEqual(tokenCoords('red', 2, 51), cellToCoords(13, 7));
    assert.deepEqual(tokenCoords('red', 2, 55), cellToCoords(9, 7));
    assert.deepEqual(tokenCoords('red', 3, 56), HOME_FINISH_SLOTS.red[3]);

    assert.throws(() => cellToCoords(-1, 0), RangeError);
    assert.throws(() => cellToCoords(0, 15), RangeError);
    assert.throws(() => stepToTrackIndex('purple', 0), RangeError);
    assert.throws(() => tokenCoords('red', 4, 0), RangeError);
    assert.throws(() => tokenCoords('red', 0, 57), RangeError);
  });
});

describe('engine.js — Modes, Immutability & Kid-Friendly Rules', () => {
  it('initializes bot, 2p, and 4p modes with Token 0 on start and Tokens 1..3 in Yard', () => {
    const bot = createGame('bot');
    assert.equal(bot.mode, 'bot');
    assert.deepEqual(bot.activePlayers, ['red', 'blue']);
    assert.deepEqual(bot.bots, ['blue']);
    assert.equal(bot.currentPlayer, 'red');
    assert.equal(bot.phase, 'roll');
    assert.equal(bot.winner, null);
    assert.equal(isGameOver(bot), false);
    assert.deepEqual(bot.tokens.red, [0, -1, -1, -1]);
    assert.deepEqual(bot.tokens.blue, [0, -1, -1, -1]);
    assert.equal(bot.tokens.green, undefined);

    const twoP = createGame('2p');
    assert.deepEqual(twoP.activePlayers, ['yellow', 'green']);
    assert.deepEqual(twoP.bots, []);
    assert.equal(twoP.currentPlayer, 'yellow');
    assert.deepEqual(twoP.tokens.yellow, [0, -1, -1, -1]);
    assert.deepEqual(twoP.tokens.green, [0, -1, -1, -1]);

    const fourP = createGame('4p');
    assert.deepEqual(fourP.activePlayers, ['red', 'green', 'blue', 'yellow']);
    assert.deepEqual(fourP.bots, []);
    assert.equal(fourP.currentPlayer, 'red');
    for (const p of PLAYER_ORDER) {
      assert.deepEqual(fourP.tokens[p], [0, -1, -1, -1]);
    }

    assert.throws(() => createGame('3p'), RangeError);
  });

  it('preserves strict immutability across rolls and moves', () => {
    const s0 = createGame('bot');
    assert.ok(Object.isFrozen(s0));
    assert.ok(Object.isFrozen(s0.tokens));
    assert.ok(Object.isFrozen(s0.tokens.red));

    const r1 = applyRoll(s0, 4);
    assert.equal(s0.phase, 'roll');
    assert.equal(s0.turnCount, 0);
    assert.equal(r1.state.phase, 'move');
    assert.deepEqual(r1.meta.movableTokenIds, [0]);

    const m1 = applyMove(r1.state, 0);
    assert.deepEqual(s0.tokens.red, [0, -1, -1, -1]);
    assert.deepEqual(r1.state.tokens.red, [0, -1, -1, -1]);
    assert.deepEqual(m1.state.tokens.red, [4, -1, -1, -1]);
    assert.deepEqual(m1.meta.hopSteps, [1, 2, 3, 4]);
    assert.equal(m1.state.currentPlayer, 'blue');
  });

  it('rollDie returns integers 1..6 across edge RNG values', () => {
    assert.equal(rollDie(() => 0), 1);
    assert.equal(rollDie(() => 0.166), 1);
    assert.equal(rollDie(() => 0.167), 2);
    assert.equal(rollDie(() => 0.5), 4);
    assert.equal(rollDie(() => 0.999999), 6);
    assert.throws(() => rollDie(() => Number.NaN), RangeError);
  });

  it('unlocks yard tokens ONLY on rolling 6 and sets leftYard & hopSteps=[0]', () => {
    const s0 = createGame('bot');

    // On a 3, only token 0 (already on board) can move
    const r3 = applyRoll(s0, 3);
    assert.deepEqual(r3.meta.movableTokenIds, [0]);
    assert.equal(r3.meta.isChokka, false);

    // On a 6, all 4 tokens can move (0 advances, 1..3 leave yard)
    const r6 = applyRoll(s0, 6);
    assert.deepEqual(r6.meta.movableTokenIds, [0, 1, 2, 3]);
    assert.equal(r6.meta.isChokka, true);

    const mYard = applyMove(r6.state, 1);
    assert.equal(mYard.meta.fromStep, -1);
    assert.equal(mYard.meta.toStep, 0);
    assert.deepEqual(mYard.meta.hopSteps, [0]);
    assert.equal(mYard.meta.leftYard, true);
    assert.equal(mYard.meta.bonusTurn, true);
    assert.equal(mYard.state.currentPlayer, 'red');
    assert.deepEqual(mYard.state.tokens.red, [0, 0, -1, -1]);
  });

  it('enforces exact-56 Home entry and auto-skips when no token can legally move', () => {
    // Red has 3 tokens home and 1 token at step 54 (needs 1 or 2)
    const s = makeCustomState({
      tokens: {
        red: [56, 56, 56, 54],
        blue: [10, -1, -1, -1],
      },
      currentPlayer: 'red',
      consecutiveSixes: 1,
    });

    // Rolling 3 overshoots 56 -> auto-skip, advances turn, resets consecutiveSixes
    const rOver = applyRoll(s, 3);
    assert.equal(rOver.meta.autoSkipped, true);
    assert.deepEqual(rOver.meta.movableTokenIds, []);
    assert.equal(rOver.state.phase, 'roll');
    assert.equal(rOver.state.currentPlayer, 'blue');
    assert.equal(rOver.state.consecutiveSixes, 0);

    // Rolling 2 reaches exact 56 -> wins the game!
    const rWin = applyRoll(s, 2);
    assert.equal(rWin.meta.autoSkipped, false);
    assert.deepEqual(rWin.meta.movableTokenIds, [3]);

    const mWin = applyMove(rWin.state, 3);
    assert.equal(mWin.meta.toStep, HOME_STEP);
    assert.deepEqual(mWin.meta.hopSteps, [55, 56]);
    assert.equal(mWin.meta.reachedHome, true);
    assert.equal(mWin.meta.winner, 'red');
    assert.equal(mWin.meta.bonusTurn, false);
    assert.equal(mWin.state.phase, 'over');
    assert.equal(isGameOver(mWin.state), true);

    // Further rolls/moves after game over are illegal no-ops
    const postRoll = applyRoll(mWin.state, 4);
    assert.equal(postRoll.meta.illegal, true);
    assert.equal(postRoll.state, mWin.state);
  });

  it('enforces safe-star immunity on all 8 safe squares and Kete Dewa capture on non-safe squares', () => {
    // Test capture on a non-safe square:
    // Red step 28 -> trackIdx 28; Blue step 2 -> trackIdx (26 + 2) % 52 = 28 (NOT safe!)
    assert.equal(SAFE_TRACK_INDICES.has(28), false);
    const sCap = makeCustomState({
      tokens: {
        red: [25, -1, -1, -1],
        blue: [2, 2, -1, -1], // Two stacked blue tokens on trackIdx 28!
      },
      currentPlayer: 'red',
    });

    const rCap = applyRoll(sCap, 3);
    const mCap = applyMove(rCap.state, 0);
    assert.equal(mCap.meta.toStep, 28);
    assert.equal(mCap.meta.captured.length, 2);
    assert.deepEqual(mCap.meta.captured, [
      { player: 'blue', tokenId: 0, fromStep: 2 },
      { player: 'blue', tokenId: 1, fromStep: 2 },
    ]);
    assert.deepEqual(mCap.state.tokens.blue, [-1, -1, -1, -1]);
    assert.equal(mCap.meta.bonusTurn, true);
    assert.equal(mCap.state.currentPlayer, 'red');

    // Test safe-star immunity on ALL 8 safe track indices
    let testedSafeCount = 0;
    for (const safeIdx of SAFE_TRACK_INDICES) {
      // Place blue on safeIdx and red 2 steps behind safeIdx (using step in 0..50)
      const blueStep = (safeIdx - 26 + 52) % 52;
      const redDestStep = safeIdx;
      assert.ok(blueStep <= MAX_OUTER_STEP && redDestStep <= MAX_OUTER_STEP);
      const roll = redDestStep >= 2 ? 2 : 6; // if safeIdx === 0, leave yard on 6!
      const redStartStep = redDestStep >= 2 ? redDestStep - 2 : YARD_STEP;

      const sSafe = makeCustomState({
        tokens: {
          red: [redStartStep, -1, -1, -1],
          blue: [blueStep, -1, -1, -1],
        },
        currentPlayer: 'red',
      });
      const rSafe = applyRoll(sSafe, roll);
      const mSafe = applyMove(rSafe.state, 0);
      assert.equal(
        stepToTrackIndex('red', mSafe.meta.toStep),
        safeIdx,
        `Red should land on safe trackIdx ${safeIdx}`,
      );
      assert.deepEqual(
        mSafe.meta.captured,
        [],
        `Must NOT capture on safe trackIdx ${safeIdx}`,
      );
      assert.equal(
        mSafe.state.tokens.blue[0],
        blueStep,
        `Blue token must remain on safe trackIdx ${safeIdx}`,
      );
      testedSafeCount++;
    }
    assert.equal(testedSafeCount, 8);
  });

  it('supports 4p clockwise turn rotation and multi-opponent capture on a single non-safe square', () => {
    let s4 = createGame('4p');
    assert.equal(s4.currentPlayer, 'red');
    s4 = applyMove(applyRoll(s4, 2).state, 0).state;
    assert.equal(s4.currentPlayer, 'green');
    s4 = applyMove(applyRoll(s4, 2).state, 0).state;
    assert.equal(s4.currentPlayer, 'blue');
    s4 = applyMove(applyRoll(s4, 2).state, 0).state;
    assert.equal(s4.currentPlayer, 'yellow');
    s4 = applyMove(applyRoll(s4, 2).state, 0).state;
    assert.equal(s4.currentPlayer, 'red');

    // Non-safe trackIdx 15:
    //   red step 15 -> trackIdx 15
    //   green step 2 -> trackIdx (13 + 2) % 52 = 15
    //   yellow step 28 -> trackIdx (39 + 28) % 52 = 15
    assert.equal(SAFE_TRACK_INDICES.has(15), false);
    const sMulti = makeCustomState({
      mode: '4p',
      tokens: {
        red: [12, -1, -1, -1],
        green: [2, -1, -1, -1],
        blue: [0, -1, -1, -1],
        yellow: [28, -1, -1, -1],
      },
      currentPlayer: 'red',
    });
    const mMulti = applyMove(applyRoll(sMulti, 3).state, 0);
    assert.equal(mMulti.meta.captured.length, 2);
    assert.deepEqual(mMulti.meta.captured, [
      { player: 'green', tokenId: 0, fromStep: 2 },
      { player: 'yellow', tokenId: 0, fromStep: 28 },
    ]);
    assert.equal(mMulti.state.tokens.green[0], -1);
    assert.equal(mMulti.state.tokens.yellow[0], -1);
    assert.equal(mMulti.meta.bonusTurn, true);
    assert.equal(mMulti.state.currentPlayer, 'red');
  });

  it('caps consecutive 6 bonus turns at MAX_CONSECUTIVE_SIXES = 2 without blocking capture/home bonus', () => {
    assert.equal(MAX_CONSECUTIVE_SIXES, 2);
    let s = createGame('bot');

    // 1st six -> bonusTurn true, consecutiveSixes = 1
    s = applyRoll(s, 6).state;
    let m = applyMove(s, 0);
    assert.equal(m.meta.bonusTurn, true);
    assert.equal(m.state.consecutiveSixes, 1);
    assert.equal(m.state.currentPlayer, 'red');

    // 2nd six -> bonusTurn true, consecutiveSixes = 2
    s = applyRoll(m.state, 6).state;
    m = applyMove(s, 0);
    assert.equal(m.meta.bonusTurn, true);
    assert.equal(m.state.consecutiveSixes, 2);
    assert.equal(m.state.currentPlayer, 'red');

    // 3rd six (normal move, no capture/home) -> bonusTurn false, passes turn, resets to 0
    s = applyRoll(m.state, 6).state;
    m = applyMove(s, 0);
    assert.equal(m.meta.bonusTurn, false);
    assert.equal(m.state.consecutiveSixes, 0);
    assert.equal(m.state.currentPlayer, 'blue');

    // 3rd six that DOES capture still earns the capture bonus turn
    const sThirdSixCap = makeCustomState({
      tokens: {
        red: [22, -1, -1, -1], // +6 -> step 28 (trackIdx 28, non-safe)
        blue: [2, -1, -1, -1], // trackIdx (26 + 2) % 52 = 28
      },
      currentPlayer: 'red',
      consecutiveSixes: 2,
    });
    const mThirdCap = applyMove(applyRoll(sThirdSixCap, 6).state, 0);
    assert.equal(mThirdCap.meta.captured.length, 1);
    assert.equal(mThirdCap.meta.bonusTurn, true);
    assert.equal(mThirdCap.state.currentPlayer, 'red');
    assert.equal(mThirdCap.state.consecutiveSixes, 2);

    // Bonus turn on reaching Home (non-6 roll, not final 4th token)
    const sHome = makeCustomState({
      tokens: {
        red: [52, 10, -1, -1],
        blue: [0, -1, -1, -1],
      },
      currentPlayer: 'red',
    });
    const rHome = applyRoll(sHome, 4);
    const mHome = applyMove(rHome.state, 0);
    assert.equal(mHome.meta.reachedHome, true);
    assert.equal(mHome.meta.bonusTurn, true);
    assert.equal(mHome.meta.winner, null);
    assert.equal(mHome.state.currentPlayer, 'red');
  });

  it('rejects illegal phase transitions, invalid rolls, and non-movable token IDs', () => {
    const s0 = createGame('bot');
    assert.equal(applyRoll(s0, 0).meta.illegal, true);
    assert.equal(applyRoll(s0, 7).meta.illegal, true);
    assert.equal(applyMove(s0, 0).meta.illegal, true); // still in 'roll' phase

    const r = applyRoll(s0, 2);
    assert.equal(applyRoll(r.state, 3).meta.illegal, true); // already in 'move' phase
    assert.equal(applyMove(r.state, 1).meta.illegal, true); // token 1 is in yard
    assert.equal(applyMove(r.state, 99).meta.illegal, true);
  });
});

describe('engine.js — Friendly Bot AI & Emotions', () => {
  it('prioritizes reaching Home, loves unlocking buddies on 6, and captures ~55% of the time', () => {
    // 1. Reaching Home always wins priority
    const sHome = makeCustomState({
      tokens: {
        red: [28, -1, -1, -1],
        blue: [54, 0, -1, -1], // token 0 reaches 56 on roll 2; token 1 captures red at track 28!
      },
      currentPlayer: 'blue',
      phase: 'move',
      pendingRoll: 2,
      movableTokenIds: [0, 1],
    });
    for (let i = 0; i < 20; i++) {
      assert.equal(chooseBotToken(sHome, makeRng(100 + i)), 0);
    }

    // 2. Unlocks a yard buddy on a 6 when no Home or capture competes
    const sYard = makeCustomState({
      tokens: {
        red: [0, -1, -1, -1],
        blue: [10, -1, -1, -1],
      },
      currentPlayer: 'blue',
      phase: 'move',
      pendingRoll: 6,
      movableTokenIds: [0, 1, 2, 3],
    });
    const yardChoice = chooseBotToken(sYard, makeRng(42));
    assert.ok([1, 2, 3].includes(yardChoice), `Expected yard unlock, got ${yardChoice}`);

    // 3. Playful ~55% capture rate when capture vs non-capture move both exist
    // Red token at step 28 (track 28); Blue token 0 at step 0 -> +2 lands track 28 (captures!)
    // Blue token 1 at step 10 -> +2 lands track 38 (non-capture, non-safe)
    const sCapChoice = makeCustomState({
      tokens: {
        red: [28, -1, -1, -1],
        blue: [0, 10, -1, -1],
      },
      currentPlayer: 'blue',
      phase: 'move',
      pendingRoll: 2,
      movableTokenIds: [0, 1],
    });
    const rng = makeRng(2026);
    let capturesTaken = 0;
    const trials = 1000;
    for (let i = 0; i < trials; i++) {
      const pick = chooseBotToken(sCapChoice, rng);
      assert.ok(pick === 0 || pick === 1);
      if (pick === 0) capturesTaken++;
    }
    const rate = capturesTaken / trials;
    assert.ok(
      rate >= 0.48 && rate <= 0.62,
      `Expected ~55% capture rate (0.48..0.62), got ${(rate * 100).toFixed(1)}%`,
    );

    // 4. Prefers landing on a Safe Star (track 34 = blue step 8) over an ordinary square
    const sStar = makeCustomState({
      tokens: {
        red: [0, -1, -1, -1],
        blue: [5, 11, -1, -1], // +3 -> step 8 (track 34 STAR!) vs step 14 (track 40 ordinary)
      },
      currentPlayer: 'blue',
      phase: 'move',
      pendingRoll: 3,
      movableTokenIds: [0, 1],
    });
    let starPicks = 0;
    for (let i = 0; i < 200; i++) {
      if (chooseBotToken(sStar, makeRng(500 + i)) === 0) starPicks++;
    }
    assert.ok(starPicks >= 150, `Expected Bot to strongly prefer Safe Star, got ${starPicks}/200`);

    // 5. Returns null when not in 'move' phase
    assert.equal(chooseBotToken(createGame('bot')), null);
  });

  it('computes reactive Bot emotions across game states and events', () => {
    const s0 = createGame('bot');
    assert.equal(getBotEmotion(s0, 'blue'), 'idle');
    assert.equal(getBotEmotion(s0, 'blue', 'rolling'), 'rolling');
    assert.equal(getBotEmotion(s0, 'blue', 'chokka'), 'happy');
    assert.equal(getBotEmotion(s0, 'blue', 'captured'), 'oops');

    // Nervous when human has 3+ tokens Home
    const sNervous = makeCustomState({
      tokens: {
        red: [56, 56, 56, 20],
        blue: [56, 10, -1, -1],
      },
    });
    assert.equal(getBotEmotion(sNervous, 'blue'), 'nervous');

    // Oops right after human captures Bot
    const sCapBot = makeCustomState({
      tokens: {
        red: [25, -1, -1, -1],
        blue: [2, -1, -1, -1],
      },
      currentPlayer: 'red',
    });
    const afterCap = applyMove(applyRoll(sCapBot, 3).state, 0).state;
    assert.equal(getBotEmotion(afterCap, 'blue'), 'oops');

    // Happy right after Bot rolls Chokka
    const sBotTurn = makeCustomState({ currentPlayer: 'blue' });
    const afterChokka = applyRoll(sBotTurn, 6).state;
    assert.equal(getBotEmotion(afterChokka, 'blue'), 'happy');

    // Win / Lose terminal emotions
    const sBotWin = makeCustomState({ winner: 'blue', phase: 'over' });
    const sHumanWin = makeCustomState({ winner: 'red', phase: 'over' });
    assert.equal(getBotEmotion(sBotWin, 'blue'), 'win');
    assert.equal(getBotEmotion(sHumanWin, 'blue'), 'lose');
  });
});

describe('Monte Carlo Verification — 300 Full Games (100 bot, 100 2p, 100 4p)', () => {
  for (const [modeIdx, mode] of ['bot', '2p', '4p'].entries()) {
    it(`plays 100 complete "${mode}" games cleanly with zero illegal moves or hangs`, () => {
      const GAMES = 100;
      const MAX_ROLLS_PER_GAME = 4000;
      const winCounts = Object.fromEntries(
        createGame(mode).activePlayers.map((p) => [p, 0]),
      );

      for (let g = 0; g < GAMES; g++) {
        const rng = makeRng((modeIdx + 1) * 100000 + g * 7919 + 17);
        let state = createGame(mode);
        let rolls = 0;

        while (!isGameOver(state)) {
          assert.ok(
            rolls < MAX_ROLLS_PER_GAME,
            `Game ${g} (${mode}) exceeded ${MAX_ROLLS_PER_GAME} rolls`,
          );
          assert.equal(state.phase, 'roll');

          const roll = rollDie(rng);
          const expectedLegal = getLegalTokenIds(state, roll);
          const rolled = applyRoll(state, roll);
          assert.equal(rolled.meta.illegal, undefined);
          assert.deepEqual(rolled.meta.movableTokenIds, expectedLegal);
          state = rolled.state;
          rolls++;

          if (rolled.meta.autoSkipped) {
            assert.equal(state.phase, 'roll');
            continue;
          }

          assert.equal(state.phase, 'move');
          const isBot = state.bots.includes(state.currentPlayer);
          const tokenId = isBot
            ? chooseBotToken(state, rng)
            : state.movableTokenIds[
                Math.floor(rng() * state.movableTokenIds.length)
              ];

          assert.ok(
            state.movableTokenIds.includes(tokenId),
            `Chosen tokenId ${tokenId} must be legal`,
          );

          const moved = applyMove(state, tokenId);
          assert.equal(moved.meta.illegal, undefined);
          assert.ok(moved.meta.hopSteps.length >= 1);

          // Every hop coordinate must map cleanly into 1500x1500 SVG space
          for (const step of moved.meta.hopSteps) {
            const pt = tokenCoords(moved.meta.player, tokenId, step);
            assert.ok(pt.x >= 0 && pt.x <= SVG_SIZE && pt.y >= 0 && pt.y <= SVG_SIZE);
          }

          state = moved.state;

          // Validate token step invariants for all active players
          for (const pid of state.activePlayers) {
            for (const step of state.tokens[pid]) {
              assert.ok(
                Number.isInteger(step) && step >= YARD_STEP && step <= HOME_STEP,
                `Invalid step ${step} for ${pid}`,
              );
            }
          }
        }

        assert.equal(state.phase, 'over');
        assert.ok(state.activePlayers.includes(state.winner));
        assert.deepEqual(state.tokens[state.winner], [56, 56, 56, 56]);
        winCounts[state.winner]++;
      }

      // Sanity check: every active player wins at least once across 100 games
      const totalWins = Object.values(winCounts).reduce((a, b) => a + b, 0);
      assert.equal(totalWins, GAMES);
      for (const [pid, count] of Object.entries(winCounts)) {
        assert.ok(count > 0, `Expected ${pid} to win at least 1 of ${GAMES} "${mode}" games`);
      }
    });
  }
});
