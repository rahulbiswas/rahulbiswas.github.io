/**
 * Pure, immutable, zero-DOM Bengali Kawaii Saap Ludo (সাপ লুডো) Game Engine
 * designed for 5-year-old Ellie.
 *
 * Rules:
 * - Two players: 1 (P1) and 2 (P2 / Baby Elephant Bot or 2nd human).
 * - Start at position 0 (off-board start pad beside square 1); enter on ANY roll 1..6.
 * - Step-by-step hopPath: [pos+1, ..., pos+roll] when pos + roll <= 100.
 * - Exact 100 finish: if pos + roll > 100, player stays put (overshot: true, hopPath: []).
 * - Ladders climb up; snakes slide down (guaranteed single-step jumps, zero chains).
 * - Chokka (rolling 6): grants a bonus turn capped at 2 consecutive bonus rolls
 *   (max 3 rolls in a row) so streaks feel joyful without infinite loops or penalties.
 * - Reaching 100 immediately wins the game (winner = player, bonusTurn = false).
 */

import { BOARD_SIZE, getJumpAt } from './board-data.js';

export const MAX_CONSECUTIVE_SIXES = 2;

function otherPlayer(player) {
  return player === 1 ? 2 : 1;
}

function isValidPlayer(player) {
  return player === 1 || player === 2;
}

function isValidRoll(roll) {
  return Number.isInteger(roll) && roll >= 1 && roll <= 6;
}

/**
 * Returns true if the game has a winner.
 *
 * @param {object | null | undefined} state
 * @returns {boolean}
 */
export function isGameOver(state) {
  return Boolean(state && state.winner !== null);
}

/**
 * Creates a fresh, deeply frozen initial Saap Ludo game state.
 * Both players begin off-board at position 0.
 *
 * @param {1 | 2} [startingPlayer=1]
 */
export function createGame(startingPlayer = 1) {
  if (!isValidPlayer(startingPlayer)) {
    throw new RangeError(`Invalid startingPlayer "${startingPlayer}". Expected 1 or 2.`);
  }

  return Object.freeze({
    positions: Object.freeze({ 1: 0, 2: 0 }),
    currentPlayer: startingPlayer,
    winner: null,
    lastRoll: null,
    consecutiveSixes: 0,
    turnCount: 0,
    lastMove: null,
  });
}

/**
 * Rolls a fair 6-sided die, returning an integer in 1..6.
 * Accepts an injectable RNG function returning a float in [0, 1).
 *
 * @param {() => number} [rng=Math.random]
 * @returns {1 | 2 | 3 | 4 | 5 | 6}
 */
export function rollDie(rng = Math.random) {
  const sample = Number(rng());
  if (!Number.isFinite(sample)) {
    throw new RangeError(`Invalid RNG output "${sample}". Expected finite number in [0, 1).`);
  }
  const value = Math.floor(sample * 6) + 1;
  return Math.min(6, Math.max(1, value));
}

/**
 * Purely applies a die roll (1..6) for `state.currentPlayer`.
 * Never mutates `state`. If the game is already over or inputs are invalid,
 * returns `{ state, meta: { illegal: true } }`.
 *
 * @param {ReturnType<typeof createGame>} state
 * @param {number} roll - Integer 1..6
 */
export function applyRoll(state, roll) {
  if (!state || isGameOver(state) || !isValidRoll(roll)) {
    return Object.freeze({
      state,
      meta: Object.freeze({ illegal: true }),
    });
  }

  const player = state.currentPlayer;
  const from = state.positions[player];
  const target = from + roll;
  const isChokka = roll === 6;

  let overshot = false;
  let landed = from;
  let to = from;
  let hopPath;
  let jump = null;

  if (target > BOARD_SIZE) {
    overshot = true;
    hopPath = Object.freeze([]);
  } else {
    const steps = [];
    for (let sq = from + 1; sq <= target; sq++) {
      steps.push(sq);
    }
    hopPath = Object.freeze(steps);
    landed = target;

    const hit = getJumpAt(landed);
    if (hit) {
      jump = Object.freeze({
        type: hit.type,
        id: hit.id,
        from: hit.from,
        to: hit.to,
      });
      to = hit.to;
    } else {
      to = landed;
    }
  }

  const winner = to === BOARD_SIZE ? player : null;
  const bonusTurn = winner === null && isChokka && state.consecutiveSixes < MAX_CONSECUTIVE_SIXES;
  const nextConsecutiveSixes = bonusTurn ? state.consecutiveSixes + 1 : 0;
  const nextPlayer = winner !== null ? player : bonusTurn ? player : otherPlayer(player);

  const meta = Object.freeze({
    player,
    roll,
    from,
    landed,
    to,
    hopPath,
    jump,
    overshot,
    bonusTurn,
    isChokka,
    winner,
  });

  const nextPositions = Object.freeze({
    1: player === 1 ? to : state.positions[1],
    2: player === 2 ? to : state.positions[2],
  });

  const nextState = Object.freeze({
    positions: nextPositions,
    currentPlayer: nextPlayer,
    winner,
    lastRoll: roll,
    consecutiveSixes: nextConsecutiveSixes,
    turnCount: state.turnCount + 1,
    lastMove: meta,
  });

  return Object.freeze({
    state: nextState,
    meta,
  });
}

/**
 * Computes the reactive facial/pose emotion for the Baby Elephant companion medallion.
 *
 * @param {ReturnType<typeof createGame> | null | undefined} state
 * @param {1 | 2} [botPlayer=2]
 * @param {'idle' | 'rolling' | 'happy' | 'oops' | 'nervous' | 'ladder' | 'snake'} [phase='idle']
 * @returns {'idle' | 'rolling' | 'happy' | 'oops' | 'nervous' | 'win' | 'lose'}
 */
export function getBotEmotion(state, botPlayer = 2, phase = 'idle') {
  if (!state || !isValidPlayer(botPlayer)) {
    return 'idle';
  }

  if (state.winner !== null) {
    return state.winner === botPlayer ? 'win' : 'lose';
  }

  if (phase === 'rolling') return 'rolling';
  if (phase === 'happy' || phase === 'ladder') return 'happy';
  if (phase === 'oops' || phase === 'snake') return 'oops';
  if (phase === 'nervous') return 'nervous';

  const humanPlayer = otherPlayer(botPlayer);
  const last = state.lastMove;

  // Immediate joyful / silly reaction right after Bot's own move
  if (last && last.player === botPlayer) {
    if (last.jump?.type === 'ladder') return 'happy';
    if (last.jump?.type === 'snake') return 'oops';
    if (last.overshot) return 'oops';
    if (last.isChokka && last.bonusTurn) return 'happy';
  }

  // Cute sweatdrop nervousness when the human player is closing in on 100!
  if (state.positions[humanPlayer] >= 90) {
    return 'nervous';
  }

  return 'idle';
}
