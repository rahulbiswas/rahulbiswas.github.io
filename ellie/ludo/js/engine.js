/**
 * Pure, Immutable, Zero-DOM Classic Bengali Kawaii Ludo (লুডো) Game Engine & Friendly Bot AI
 * designed for 5-year-old Ellie.
 *
 * Match Modes:
 * - 'bot' : 1P vs Bot  -> activePlayers: ['red', 'blue'], bots: ['blue']
 * - '2p'  : 2 Humans   -> activePlayers: ['yellow', 'green'], bots: []
 * - '4p'  : 4-Player   -> activePlayers: ['red', 'green', 'blue', 'yellow'], bots: []
 *
 * Kid-Friendly Classic Bengali Rules:
 * - Each active player has 4 tokens (id 0..3):
 *     Token 0 starts at step = 0 (on its safe colored start square) so Turn 1 always has a move!
 *     Tokens 1, 2, 3 start at step = -1 (in their Home Yard), unlocked by rolling 6 (Chokka).
 * - Phase state machine: 'roll' -> ('move' | 'roll' if autoSkipped) -> ('roll' | 'over').
 * - Exact 56 required to enter Center Home.
 * - Capture (Kete Dewa): landing on a non-safe outer track square sends any opponent token(s)
 *   there back to their Yard (-1). Safe stars (8 classic squares) are 100% capture-immune.
 * - Bonus turn on rolling 6 (capped at MAX_CONSECUTIVE_SIXES = 2), capturing, or reaching Home.
 * - Win immediately when all 4 tokens of a player reach step === 56.
 */

import {
  HOME_STEP,
  MAX_OUTER_STEP,
  PLAYER_ORDER,
  SAFE_TRACK_INDICES,
  TOKENS_PER_PLAYER,
  YARD_STEP,
  stepToTrackIndex,
} from './board-data.js';

export const MAX_CONSECUTIVE_SIXES = 2;

export const MODE_CONFIGS = Object.freeze({
  bot: Object.freeze({
    activePlayers: Object.freeze(['red', 'blue']),
    bots: Object.freeze(['blue']),
  }),
  '2p': Object.freeze({
    activePlayers: Object.freeze(['yellow', 'green']),
    bots: Object.freeze([]),
  }),
  '4p': Object.freeze({
    activePlayers: PLAYER_ORDER,
    bots: Object.freeze([]),
  }),
});

const EMPTY_ARRAY = Object.freeze([]);

function isValidRoll(roll) {
  return Number.isInteger(roll) && roll >= 1 && roll <= 6;
}

function nextActivePlayer(activePlayers, currentPlayer) {
  const idx = activePlayers.indexOf(currentPlayer);
  return activePlayers[(idx + 1) % activePlayers.length];
}

function freezeTokensMap(tokensObj) {
  const frozen = {};
  for (const [playerId, steps] of Object.entries(tokensObj)) {
    frozen[playerId] = Object.freeze([...steps]);
  }
  return Object.freeze(frozen);
}

/**
 * Computes all legal token indices (0..3, sorted ascending) for `player` given `roll`.
 *
 * @param {ReturnType<typeof createGame>} state
 * @param {number} roll
 * @param {string} [player=state.currentPlayer]
 * @returns {number[]}
 */
export function getLegalTokenIds(state, roll, player = state?.currentPlayer) {
  if (!state || !isValidRoll(roll) || !state.tokens || !state.tokens[player]) {
    return [];
  }
  const steps = state.tokens[player];
  const legal = [];
  for (let id = 0; id < steps.length; id++) {
    const step = steps[id];
    if (step === YARD_STEP) {
      if (roll === 6) legal.push(id);
    } else if (step >= 0 && step < HOME_STEP && step + roll <= HOME_STEP) {
      legal.push(id);
    }
  }
  return legal;
}

/**
 * Returns true if the game has ended with a winner.
 *
 * @param {object | null | undefined} state
 * @returns {boolean}
 */
export function isGameOver(state) {
  return Boolean(state && (state.phase === 'over' || state.winner !== null));
}

/**
 * Creates a fresh, deeply frozen initial Bengali Kawaii Ludo state.
 * Token 0 begins at step 0 (safe start square); Tokens 1..3 begin in the Yard (-1).
 *
 * @param {'bot' | '2p' | '4p'} [mode='bot']
 */
export function createGame(mode = 'bot') {
  const config = MODE_CONFIGS[mode];
  if (!config) {
    throw new RangeError(
      `Invalid game mode "${String(mode)}". Expected 'bot', '2p', or '4p'.`,
    );
  }

  const tokens = {};
  for (const playerId of config.activePlayers) {
    const initialSteps = new Array(TOKENS_PER_PLAYER).fill(YARD_STEP);
    initialSteps[0] = 0;
    tokens[playerId] = Object.freeze(initialSteps);
  }

  return Object.freeze({
    mode,
    activePlayers: config.activePlayers,
    bots: config.bots,
    tokens: Object.freeze(tokens),
    currentPlayer: config.activePlayers[0],
    phase: 'roll',
    pendingRoll: null,
    movableTokenIds: EMPTY_ARRAY,
    lastRoll: null,
    consecutiveSixes: 0,
    turnCount: 0,
    winner: null,
    lastEvent: null,
  });
}

/**
 * Rolls a fair 6-sided die returning an integer in 1..6.
 * Accepts an injectable RNG returning a float in [0, 1).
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
 * Purely applies a die roll (1..6) for `state.currentPlayer` during `phase === 'roll'`.
 * Never mutates `state`. Returns `{ state, meta: { illegal: true } }` on invalid state/input.
 *
 * @param {ReturnType<typeof createGame>} state
 * @param {number} roll
 */
export function applyRoll(state, roll) {
  if (!state || isGameOver(state) || state.phase !== 'roll' || !isValidRoll(roll)) {
    return Object.freeze({
      state,
      meta: Object.freeze({ illegal: true }),
    });
  }

  const player = state.currentPlayer;
  const movable = Object.freeze(getLegalTokenIds(state, roll, player));
  const autoSkipped = movable.length === 0;
  const isChokka = roll === 6;
  const nextPlayer = autoSkipped
    ? nextActivePlayer(state.activePlayers, player)
    : player;

  const meta = Object.freeze({
    player,
    roll,
    movableTokenIds: movable,
    autoSkipped,
    isChokka,
    nextPlayer,
  });

  const nextState = Object.freeze({
    ...state,
    currentPlayer: nextPlayer,
    phase: autoSkipped ? 'roll' : 'move',
    pendingRoll: autoSkipped ? null : roll,
    movableTokenIds: autoSkipped ? EMPTY_ARRAY : movable,
    lastRoll: roll,
    consecutiveSixes: autoSkipped ? 0 : state.consecutiveSixes,
    turnCount: state.turnCount + 1,
    lastEvent: meta,
  });

  return Object.freeze({
    state: nextState,
    meta,
  });
}

/**
 * Purely moves `tokenId` (0..3) for `state.currentPlayer` using `state.pendingRoll`
 * during `phase === 'move'`. Never mutates `state`.
 *
 * @param {ReturnType<typeof createGame>} state
 * @param {number} tokenId
 */
export function applyMove(state, tokenId) {
  if (
    !state ||
    isGameOver(state) ||
    state.phase !== 'move' ||
    !Number.isInteger(tokenId) ||
    !state.movableTokenIds.includes(tokenId)
  ) {
    return Object.freeze({
      state,
      meta: Object.freeze({ illegal: true }),
    });
  }

  const player = state.currentPlayer;
  const roll = state.pendingRoll;
  const fromStep = state.tokens[player][tokenId];
  const leftYard = fromStep === YARD_STEP;
  const toStep = leftYard ? 0 : fromStep + roll;

  const hopStepsList = [];
  if (leftYard) {
    hopStepsList.push(0);
  } else {
    for (let s = fromStep + 1; s <= toStep; s++) {
      hopStepsList.push(s);
    }
  }
  const hopSteps = Object.freeze(hopStepsList);

  // Clone token step arrays for immutable update
  const nextTokensDraft = {};
  for (const pid of state.activePlayers) {
    nextTokensDraft[pid] = [...state.tokens[pid]];
  }
  nextTokensDraft[player][tokenId] = toStep;

  // Check Kete Dewa (Capture) on non-safe outer track squares
  const capturedList = [];
  if (toStep >= 0 && toStep <= MAX_OUTER_STEP) {
    const destTrackIdx = stepToTrackIndex(player, toStep);
    if (destTrackIdx !== null && !SAFE_TRACK_INDICES.has(destTrackIdx)) {
      for (const opp of state.activePlayers) {
        if (opp === player) continue;
        const oppSteps = nextTokensDraft[opp];
        for (let oppTok = 0; oppTok < oppSteps.length; oppTok++) {
          const oppStep = oppSteps[oppTok];
          if (oppStep >= 0 && oppStep <= MAX_OUTER_STEP) {
            if (stepToTrackIndex(opp, oppStep) === destTrackIdx) {
              capturedList.push(
                Object.freeze({
                  player: opp,
                  tokenId: oppTok,
                  fromStep: oppStep,
                }),
              );
              oppSteps[oppTok] = YARD_STEP;
            }
          }
        }
      }
    }
  }
  const captured = Object.freeze(capturedList);

  const reachedHome = toStep === HOME_STEP;
  const isChokka = roll === 6;
  const allHome = nextTokensDraft[player].every((s) => s === HOME_STEP);
  const winner = allHome ? player : null;

  const sixBonus = isChokka && state.consecutiveSixes < MAX_CONSECUTIVE_SIXES;
  const actionBonus = captured.length > 0 || reachedHome;
  const bonusTurn = winner === null && (sixBonus || actionBonus);

  const nextConsecutiveSixes = !bonusTurn
    ? 0
    : isChokka
      ? Math.min(MAX_CONSECUTIVE_SIXES, state.consecutiveSixes + 1)
      : 0;

  const nextPlayer = winner !== null
    ? player
    : bonusTurn
      ? player
      : nextActivePlayer(state.activePlayers, player);

  const meta = Object.freeze({
    player,
    tokenId,
    roll,
    fromStep,
    toStep,
    hopSteps,
    leftYard,
    captured,
    reachedHome,
    bonusTurn,
    isChokka,
    winner,
    nextPlayer,
  });

  const nextState = Object.freeze({
    ...state,
    tokens: freezeTokensMap(nextTokensDraft),
    currentPlayer: nextPlayer,
    phase: winner !== null ? 'over' : 'roll',
    pendingRoll: null,
    movableTokenIds: EMPTY_ARRAY,
    consecutiveSixes: nextConsecutiveSixes,
    winner,
    lastEvent: meta,
  });

  return Object.freeze({
    state: nextState,
    meta,
  });
}

/**
 * Returns true if landing on `toStep` would capture at least one opponent token.
 */
function wouldCaptureAtStep(state, player, toStep) {
  if (toStep < 0 || toStep > MAX_OUTER_STEP) return false;
  const destIdx = stepToTrackIndex(player, toStep);
  if (destIdx === null || SAFE_TRACK_INDICES.has(destIdx)) return false;

  for (const opp of state.activePlayers) {
    if (opp === player) continue;
    for (const oppStep of state.tokens[opp]) {
      if (oppStep >= 0 && oppStep <= MAX_OUTER_STEP) {
        if (stepToTrackIndex(opp, oppStep) === destIdx) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * Friendly, playful Bot AI for 5-year-old Ellie.
 * Prioritizes reaching Home, loves unlocking new buddies on a 6, takes captures
 * ~55% of the time (warm & playful, never ruthlessly frustrating), likes landing
 * on Star safe squares, and otherwise picks an active token naturally.
 * Always returns a legal `tokenId` when `state.phase === 'move'`.
 *
 * @param {ReturnType<typeof createGame>} state
 * @param {() => number} [rng=Math.random]
 * @returns {number | null}
 */
export function chooseBotToken(state, rng = Math.random) {
  if (!state || state.phase !== 'move' || !state.movableTokenIds.length) {
    return null;
  }

  const legal = state.movableTokenIds;
  if (legal.length === 1) {
    return legal[0];
  }

  const player = state.currentPlayer;
  const roll = state.pendingRoll;
  const steps = state.tokens[player];

  const candidates = legal.map((tokenId) => {
    const fromStep = steps[tokenId];
    const leftYard = fromStep === YARD_STEP;
    const toStep = leftYard ? 0 : fromStep + roll;
    const toTrack = stepToTrackIndex(player, toStep);
    const reachesHome = toStep === HOME_STEP;
    const landsOnSafe = toTrack !== null && SAFE_TRACK_INDICES.has(toTrack);
    const captures = wouldCaptureAtStep(state, player, toStep);

    return {
      tokenId,
      fromStep,
      toStep,
      leftYard,
      reachesHome,
      landsOnSafe,
      captures,
    };
  });

  // 1. Always celebrate reaching Center Home!
  const homeMoves = candidates.filter((c) => c.reachesHome);
  if (homeMoves.length > 0) {
    const pick = Math.min(homeMoves.length - 1, Math.floor(rng() * homeMoves.length));
    return homeMoves[pick].tokenId;
  }

  // 2. Playful ~55% capture chance when a capture exists alongside non-capture moves
  const captureMoves = candidates.filter((c) => c.captures);
  const nonCaptureMoves = candidates.filter((c) => !c.captures);
  if (captureMoves.length > 0) {
    if (nonCaptureMoves.length === 0 || rng() < 0.55) {
      const pick = Math.min(captureMoves.length - 1, Math.floor(rng() * captureMoves.length));
      return captureMoves[pick].tokenId;
    }
  }

  // Exclude unchosen captures when non-capture moves exist so Bot plays nicely!
  const pool = nonCaptureMoves.length > 0 ? nonCaptureMoves : candidates;

  // 3. Loves unlocking a new buddy from the Yard on a 6 (Chokka)!
  const yardMoves = pool.filter((c) => c.leftYard);
  if (yardMoves.length > 0) {
    return yardMoves[0].tokenId;
  }

  // 4. Likes landing on Star safe squares (~80% preference when available)
  const safeMoves = pool.filter((c) => c.landsOnSafe);
  if (safeMoves.length > 0 && rng() < 0.8) {
    const pick = Math.min(safeMoves.length - 1, Math.floor(rng() * safeMoves.length));
    return safeMoves[pick].tokenId;
  }

  // 5. Otherwise pick an active token naturally (playful variety so games feel warm & fair!)
  const pick = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
  return pool[pick].tokenId;
}

/**
 * Computes the reactive facial/pose emotion for the Baby Elephant Bot medallion.
 *
 * @param {ReturnType<typeof createGame> | null | undefined} state
 * @param {'red' | 'green' | 'blue' | 'yellow'} [botId='blue']
 * @param {'idle' | 'rolling' | 'happy' | 'oops' | 'nervous' | 'win' | 'lose' | 'chokka' | 'capture' | 'captured' | 'home' | 'leftYard' | 'skipped'} [event='idle']
 * @returns {'idle' | 'rolling' | 'happy' | 'oops' | 'nervous' | 'win' | 'lose'}
 */
export function getBotEmotion(state, botId = 'blue', event = 'idle') {
  if (!state || !state.tokens || !state.tokens[botId]) {
    return 'idle';
  }

  if (state.winner !== null) {
    return state.winner === botId ? 'win' : 'lose';
  }

  if (event === 'win') return 'win';
  if (event === 'lose') return 'lose';
  if (event === 'rolling') return 'rolling';
  if (
    event === 'happy' ||
    event === 'chokka' ||
    event === 'capture' ||
    event === 'home' ||
    event === 'leftYard'
  ) {
    return 'happy';
  }
  if (event === 'oops' || event === 'captured' || event === 'skipped') {
    return 'oops';
  }
  if (event === 'nervous') return 'nervous';

  const last = state.lastEvent;
  if (last) {
    // Someone just bumped one of Bot's tokens back to Yard!
    if (Array.isArray(last.captured) && last.captured.some((c) => c.player === botId)) {
      return 'oops';
    }
    // Immediate reaction right after Bot's own roll or move
    if (last.player === botId) {
      if (last.autoSkipped) return 'oops';
      if (last.reachedHome) return 'happy';
      if (Array.isArray(last.captured) && last.captured.length > 0) return 'happy';
      if (last.leftYard) return 'happy';
      if (last.isChokka) return 'happy';
    }
  }

  // Cute nervous sweatdrop when any human player already has 3+ tokens Home!
  for (const pid of state.activePlayers) {
    if (pid === botId || state.bots.includes(pid)) continue;
    const homeCount = state.tokens[pid].filter((s) => s === HOME_STEP).length;
    if (homeCount >= 3) {
      return 'nervous';
    }
  }

  return 'idle';
}
