/**
 * Pure ES module AI & opponent emotion engine for Ellie's Storybook Tic-Tac-Toe Toybox.
 *
 * Personalities:
 * - 'bunny' (Sleepy Bunny): Kid-first 5yo-friendly opponent (~15% win, ~15% block,
 *   gentle non-optimal moves so a young player wins ~75-85% of the time).
 * - 'cat' (Clever Cat): Gentle mentor (~55% win, ~65% block, smart heuristics with
 *   playful imperfection).
 * - 'owl' (Grandmaster Owl): Unbeatable exact minimax in Classic; fast iterative-deepening
 *   alpha-beta search with transposition tables in Infinity (< 35ms) and Nesting (< 40ms).
 */

import {
  WIN_LINES,
  applyMove,
  getLegalMoves,
  getThreatCells,
  isGameOver,
} from './engine.js';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

const CORNERS = new Set([0, 2, 6, 8]);
const EDGES = new Set([1, 3, 5, 7]);
const POS_ORDER = Object.freeze([4, 0, 2, 6, 8, 1, 3, 5, 7]);
const POS_WEIGHT = Object.freeze([4, 1, 4, 1, 9, 1, 4, 1, 4]);

const MATE_SCORE = 10000;
const MATE_THRESHOLD = 9000;

const TT_EXACT = 0;
const TT_LOWER = 1;
const TT_UPPER = 2;

function otherPlayer(player) {
  return player === 1 ? 2 : 1;
}

function pickRandom(items, rng) {
  if (items.length === 1) return items[0];
  const idx = Math.min(items.length - 1, Math.floor(rng() * items.length));
  return items[idx];
}

function pickWeighted(items, weights, rng) {
  let total = 0;
  for (let i = 0; i < weights.length; i++) {
    total += weights[i] > 0 ? weights[i] : 0;
  }
  if (total <= 0) return pickRandom(items, rng);
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) {
    const w = weights[i] > 0 ? weights[i] : 0;
    r -= w;
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

function hasWonFlat(board, player) {
  return (
    (board[0] === player && board[1] === player && board[2] === player) ||
    (board[3] === player && board[4] === player && board[5] === player) ||
    (board[6] === player && board[7] === player && board[8] === player) ||
    (board[0] === player && board[3] === player && board[6] === player) ||
    (board[1] === player && board[4] === player && board[7] === player) ||
    (board[2] === player && board[5] === player && board[8] === player) ||
    (board[0] === player && board[4] === player && board[8] === player) ||
    (board[2] === player && board[4] === player && board[6] === player)
  );
}

/**
 * Counts how many distinct cells give `player` an immediate winning move in `state`.
 */
function getImmediateWinCells(state, player) {
  const threats = getThreatCells(state, player);
  const cells = new Set();
  for (let i = 0; i < threats.length; i++) {
    if (threats[i].kind === 'win' && threats[i].forPlayer === player) {
      cells.add(threats[i].cell);
    }
  }
  return cells;
}

/**
 * Tactical classification of legal moves for Bunny & Cat across all 3 modes.
 */
function analyzeTactics(state, legalMoves) {
  const player = state.currentPlayer;
  const opp = otherPlayer(player);
  const oppWinCellsNow = getImmediateWinCells(state, opp);
  const oppHasThreatNow = oppWinCellsNow.size > 0;

  const winningMoves = [];
  const nonWinningMoves = [];
  const safeMoves = [];
  const partialBlockMoves = [];
  const unsafeMoves = [];
  const nextStates = new Map();

  for (let i = 0; i < legalMoves.length; i++) {
    const move = legalMoves[i];
    const { state: next } = applyMove(state, move);
    nextStates.set(move, next);

    if (next.winner === player) {
      winningMoves.push(move);
      continue;
    }

    nonWinningMoves.push(move);
    if (next.isDraw) {
      safeMoves.push(move);
      continue;
    }

    const oppWinsAfter = getImmediateWinCells(next, opp);
    if (oppWinsAfter.size === 0) {
      safeMoves.push(move);
    } else {
      unsafeMoves.push(move);
      if (oppHasThreatNow && oppWinCellsNow.has(move.cell)) {
        partialBlockMoves.push(move);
      }
    }
  }

  return {
    player,
    opp,
    oppHasThreatNow,
    oppWinCellsNow,
    winningMoves,
    nonWinningMoves,
    safeMoves,
    partialBlockMoves,
    unsafeMoves,
    nextStates,
  };
}

// ============================================================================
// SLEEPY BUNNY ('bunny') — Cozy 5-year-old-friendly AI (~75-85% kid win rate)
// ============================================================================

function pickFriendlyBunnyMove(state, candidates, nextStates, player, rng) {
  const weights = new Array(candidates.length);

  for (let i = 0; i < candidates.length; i++) {
    const move = candidates[i];
    let w = 10;

    // Gently favor edges so Ellie gets fun center & diagonal plays
    if (EDGES.has(move.cell)) {
      w *= 1.35;
    } else if (CORNERS.has(move.cell)) {
      w *= 1.05;
    } else {
      w *= 0.7;
    }

    // In Nesting mode, keep Bunny gentle: prefer empty cells & smaller tokens
    if (state.mode === 'nesting') {
      const top = state.board[move.cell];
      if (!top) {
        w *= 1.8;
      } else if (top.player !== player) {
        w *= 0.4;
      } else {
        w *= 0.25;
      }
      if (move.size === 1) w *= 1.45;
      else if (move.size === 2) w *= 1.1;
      else w *= 0.55;
    }

    // Softly avoid accidentally building lethal forks against a 5-year-old
    const next = nextStates.get(move);
    if (next && !isGameOver(next)) {
      const myNewThreats = getImmediateWinCells(next, player).size;
      if (myNewThreats >= 2) w *= 0.55;
      else if (myNewThreats === 1) w *= 0.9;
    }

    weights[i] = w;
  }

  return pickWeighted(candidates, weights, rng);
}

function chooseBunnyMove(state, legalMoves, rng) {
  const t = analyzeTactics(state, legalMoves);

  // ~15% chance to take an immediate win
  if (t.winningMoves.length > 0) {
    if (t.nonWinningMoves.length === 0 || rng() < 0.15) {
      return pickRandom(t.winningMoves, rng);
    }
  }

  // ~15% chance to block an opponent's immediate win
  if (t.oppHasThreatNow) {
    const blocks = t.safeMoves.length > 0 ? t.safeMoves : t.partialBlockMoves;
    if (blocks.length > 0) {
      if (rng() < 0.15) {
        return pickRandom(blocks, rng);
      }
      const blockSet = new Set(blocks);
      const nonBlocks = t.nonWinningMoves.filter((m) => !blockSet.has(m));
      if (nonBlocks.length > 0) {
        return pickFriendlyBunnyMove(state, nonBlocks, t.nextStates, t.player, rng);
      }
    }
  }

  const pool = t.nonWinningMoves.length > 0 ? t.nonWinningMoves : legalMoves;
  return pickFriendlyBunnyMove(state, pool, t.nextStates, t.player, rng);
}

// ============================================================================
// CLEVER CAT ('cat') — Gentle mentor (~55% win, ~65% block, smart heuristics)
// ============================================================================

function pickHeuristicCatMove(state, candidates, nextStates, player, opp, rng) {
  // Occasional playful imperfection (~20%)
  if (candidates.length > 1 && rng() < 0.2) {
    return pickRandom(candidates, rng);
  }

  let bestMove = candidates[0];
  let bestScore = -Infinity;

  for (let i = 0; i < candidates.length; i++) {
    const move = candidates[i];
    let score = 0;

    if (move.cell === 4) score += 22;
    else if (CORNERS.has(move.cell)) score += 12;
    else score += 4;

    const next = nextStates.get(move);
    if (next && !isGameOver(next)) {
      const myThreats = getImmediateWinCells(next, player).size;
      if (myThreats >= 2) score += 38;
      else if (myThreats === 1) score += 18;
    }

    if (state.mode === 'nesting') {
      const top = state.board[move.cell];
      if (top) {
        if (top.player === opp) {
          score += 15 + top.size * 5;
        } else {
          score -= 14;
        }
      } else {
        // Conserve Large pieces on quiet empty squares
        if (move.size === 3) {
          score += move.cell === 4 ? 0 : -11;
        } else if (move.size === 2) {
          score += 6;
        } else {
          score += 3;
        }
      }
    }

    // Gentle organic variety
    score += (rng() - 0.5) * 8;

    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }

  return bestMove;
}

function chooseCatMove(state, legalMoves, rng) {
  const t = analyzeTactics(state, legalMoves);

  // ~55% chance to take an immediate win
  if (t.winningMoves.length > 0) {
    if (t.nonWinningMoves.length === 0 || rng() < 0.55) {
      // In nesting, prefer smallest winning size
      const sorted = [...t.winningMoves].sort((a, b) => a.size - b.size);
      const minSize = sorted[0].size;
      const smallest = sorted.filter((m) => m.size === minSize);
      return pickRandom(smallest, rng);
    }
  }

  // ~65% chance to block an opponent's immediate win
  if (t.oppHasThreatNow) {
    const blocks = t.safeMoves.length > 0 ? t.safeMoves : t.partialBlockMoves;
    if (blocks.length > 0) {
      if (rng() < 0.65) {
        if (state.mode === 'nesting') {
          // Prefer smallest effective blocking size (or gobbling opponent on a threat line)
          const sorted = [...blocks].sort((a, b) => a.size - b.size);
          const minSize = sorted[0].size;
          const efficient = sorted.filter((m) => m.size === minSize);
          return pickRandom(efficient, rng);
        }
        return pickRandom(blocks, rng);
      }
      const blockSet = new Set(blocks);
      const nonBlocks = t.nonWinningMoves.filter((m) => !blockSet.has(m));
      if (nonBlocks.length > 0) {
        return pickHeuristicCatMove(state, nonBlocks, t.nextStates, t.player, t.opp, rng);
      }
    }
  }

  // Prefer safe moves if available, else non-winning moves
  const pool = t.safeMoves.length > 0
    ? t.safeMoves
    : (t.nonWinningMoves.length > 0 ? t.nonWinningMoves : legalMoves);

  return pickHeuristicCatMove(state, pool, t.nextStates, t.player, t.opp, rng);
}

// ============================================================================
// GRANDMASTER OWL ('owl') — Classic (Exact Minimax, Unbeatable)
// ============================================================================

const classicExactMemo = new Map();

function encodeClassicKey(board, player) {
  let key = (player - 1) << 18;
  for (let i = 0; i < 9; i++) {
    key |= board[i] << (i * 2);
  }
  return key;
}

/**
 * Exact negamax for Classic Tic-Tac-Toe with distance-to-mate scoring.
 * Value depends purely on the subtree from (board, player), so caching is 100% exact.
 * +99 = win in 1 ply, +97 = win in 3 plies, 0 = draw, -98 = lose in 2 plies, etc.
 */
function solveClassic(board, player) {
  const opp = otherPlayer(player);
  if (hasWonFlat(board, opp)) return -100;

  let hasEmpty = false;
  for (let i = 0; i < 9; i++) {
    if (board[i] === 0) {
      hasEmpty = true;
      break;
    }
  }
  if (!hasEmpty) return 0;

  const key = encodeClassicKey(board, player);
  const cached = classicExactMemo.get(key);
  if (cached !== undefined) return cached;

  let best = -Infinity;
  for (let idx = 0; idx < 9; idx++) {
    const cell = POS_ORDER[idx];
    if (board[cell] !== 0) continue;

    board[cell] = player;
    const child = solveClassic(board, opp);
    board[cell] = 0;

    let score = -child;
    if (score > 0) score -= 1;
    else if (score < 0) score += 1;

    if (score > best) {
      best = score;
    }
  }

  classicExactMemo.set(key, best);
  return best;
}

function chooseOwlClassic(state, rng) {
  const player = state.currentPlayer;
  const opp = otherPlayer(player);
  const board = new Int8Array(9);
  for (let i = 0; i < 9; i++) {
    board[i] = state.board[i] ? state.board[i].player : 0;
  }

  let bestScore = -Infinity;
  const scored = [];

  for (let idx = 0; idx < 9; idx++) {
    const cell = POS_ORDER[idx];
    if (board[cell] !== 0) continue;

    board[cell] = player;
    let score;
    let trapCount = 0;

    if (hasWonFlat(board, player)) {
      score = 99;
    } else {
      const child = solveClassic(board, opp);
      score = -child;
      if (score > 0) score -= 1;
      else if (score < 0) score += 1;

      // Secondary tie-breaker among strictly optimal moves: count how many
      // opponent responses allow Owl to force a win (punishes human slips!)
      if (score === 0) {
        for (let j = 0; j < 9; j++) {
          if (board[j] !== 0) continue;
          board[j] = opp;
          if (!hasWonFlat(board, opp)) {
            const reply = solveClassic(board, player);
            if (reply > 0) trapCount++;
          }
          board[j] = 0;
        }
      }
    }

    board[cell] = 0;
    scored.push({ cell, score, trapCount });
    if (score > bestScore) {
      bestScore = score;
    }
  }

  // Strictly keep ONLY optimal minimax moves (guarantees Owl NEVER loses!)
  const optimal = scored.filter((s) => s.score === bestScore);
  if (optimal.length === 1) {
    return { cell: optimal[0].cell, size: 2 };
  }

  // Among equally optimal draw moves, prefer ones with highest trap potential (e.g. center/corners)
  let maxTraps = -1;
  for (let i = 0; i < optimal.length; i++) {
    if (optimal[i].trapCount > maxTraps) maxTraps = optimal[i].trapCount;
  }
  const sharpest = optimal.filter((s) => s.trapCount === maxTraps);
  const chosen = pickRandom(sharpest, rng);
  return { cell: chosen.cell, size: 2 };
}

// ============================================================================
// GRANDMASTER OWL ('owl') — Infinity (Iterative Deepening Alpha-Beta + 25-bit TT)
// ============================================================================

function encodeInfinityKey(q1, len1, q2, len2, player) {
  const a0 = len1 > 0 ? q1[0] : 15;
  const a1 = len1 > 1 ? q1[1] : 15;
  const a2 = len1 > 2 ? q1[2] : 15;
  const b0 = len2 > 0 ? q2[0] : 15;
  const b1 = len2 > 1 ? q2[1] : 15;
  const b2 = len2 > 2 ? q2[2] : 15;
  return (
    a0 |
    (a1 << 4) |
    (a2 << 8) |
    (b0 << 12) |
    (b1 << 16) |
    (b2 << 20) |
    ((player - 1) << 24)
  );
}

function evaluateInfinity(board, q1, len1, q2, len2, player) {
  const exp1 = len1 === 3 ? q1[0] : -1;
  const exp2 = len2 === 3 ? q2[0] : -1;

  let score = 0;
  let threats1 = 0;
  let threats2 = 0;

  for (let i = 0; i < 8; i++) {
    const [a, b, c] = WIN_LINES[i];
    const ba = board[a];
    const bb = board[b];
    const bc = board[c];

    let p1 = 0;
    let p1Fresh = 0;
    let p2 = 0;
    let p2Fresh = 0;

    if (ba === 1) { p1++; if (a !== exp1) p1Fresh++; }
    else if (ba === 2) { p2++; if (a !== exp2) p2Fresh++; }

    if (bb === 1) { p1++; if (b !== exp1) p1Fresh++; }
    else if (bb === 2) { p2++; if (b !== exp2) p2Fresh++; }

    if (bc === 1) { p1++; if (c !== exp1) p1Fresh++; }
    else if (bc === 2) { p2++; if (c !== exp2) p2Fresh++; }

    if (p2 === 0 && p1 > 0) {
      if (p1Fresh === 2) {
        score += 56;
        threats1++;
      } else if (p1 === 2) {
        score += 8;
      } else if (p1Fresh === 1) {
        score += 7;
      } else {
        score += 2;
      }
    } else if (p1 === 0 && p2 > 0) {
      if (p2Fresh === 2) {
        score -= 56;
        threats2++;
      } else if (p2 === 2) {
        score -= 8;
      } else if (p2Fresh === 1) {
        score -= 7;
      } else {
        score -= 2;
      }
    }
  }

  if (threats1 >= 2) score += 95;
  if (threats2 >= 2) score -= 95;

  // Fresh center & corner control
  if (board[4] === 1 && exp1 !== 4) score += 16;
  else if (board[4] === 2 && exp2 !== 4) score -= 16;

  if (board[0] === 1 && exp1 !== 0) score += 5;
  else if (board[0] === 2 && exp2 !== 0) score -= 5;
  if (board[2] === 1 && exp1 !== 2) score += 5;
  else if (board[2] === 2 && exp2 !== 2) score -= 5;
  if (board[6] === 1 && exp1 !== 6) score += 5;
  else if (board[6] === 2 && exp2 !== 6) score -= 5;
  if (board[8] === 1 && exp1 !== 8) score += 5;
  else if (board[8] === 2 && exp2 !== 8) score -= 5;

  // Tempo bonus if side to move already holds a live threat
  if (player === 1 && threats1 > 0) score += 22;
  else if (player === 2 && threats2 > 0) score -= 22;

  return player === 1 ? score : -score;
}

function chooseOwlInfinity(state, rng) {
  const rootPlayer = state.currentPlayer;
  const board = new Int8Array(9);
  for (let i = 0; i < 9; i++) {
    board[i] = state.board[i] ? state.board[i].player : 0;
  }

  const q1 = new Int8Array(3);
  const q2 = new Int8Array(3);
  let len1 = state.queues[1].length;
  let len2 = state.queues[2].length;
  for (let i = 0; i < len1; i++) q1[i] = state.queues[1][i];
  for (let i = 0; i < len2; i++) q2[i] = state.queues[2][i];

  // Fast 1-ply win shortcut
  const rootQueue = rootPlayer === 1 ? q1 : q2;
  const rootLen = rootPlayer === 1 ? len1 : len2;
  const rootExp = rootLen === 3 ? rootQueue[0] : -1;
  const immediateWins = [];
  for (let idx = 0; idx < 9; idx++) {
    const cell = POS_ORDER[idx];
    if (board[cell] !== 0) continue;
    if (rootExp !== -1) board[rootExp] = 0;
    board[cell] = rootPlayer;
    if (hasWonFlat(board, rootPlayer)) {
      immediateWins.push(cell);
    }
    board[cell] = 0;
    if (rootExp !== -1) board[rootExp] = rootPlayer;
  }
  if (immediateWins.length > 0) {
    return { cell: pickRandom(immediateWins, rng), size: 2 };
  }

  const tt = new Map();
  const pathKeys = new Set();
  const rootKey = encodeInfinityKey(q1, len1, q2, len2, rootPlayer);
  pathKeys.add(rootKey);

  const deadline = now() + 20;
  let timedOut = false;
  let nodes = 0;
  let allowTimeout = false;

  const MAX_DEPTH = 7;
  const moveBufs = Array.from({ length: MAX_DEPTH + 4 }, () => new Int8Array(9));

  function negamax(depth, alpha, beta, player, ply) {
    if (allowTimeout && (++nodes & 511) === 0 && now() >= deadline) {
      timedOut = true;
      return 0;
    }

    const key = encodeInfinityKey(q1, len1, q2, len2, player);
    if (ply > 0 && pathKeys.has(key)) {
      return 0; // Repetition draw on current branch
    }

    const origAlpha = alpha;
    const entry = tt.get(key);
    let ttBest = -1;
    if (entry !== undefined) {
      ttBest = entry.bestMove;
      if (entry.depth >= depth) {
        let s = entry.score;
        if (s > MATE_THRESHOLD) s -= ply;
        else if (s < -MATE_THRESHOLD) s += ply;

        if (entry.flag === TT_EXACT) return s;
        if (entry.flag === TT_LOWER && s > alpha) alpha = s;
        else if (entry.flag === TT_UPPER && s < beta) beta = s;
        if (alpha >= beta) return s;
      }
    }

    if (depth === 0) {
      return evaluateInfinity(board, q1, len1, q2, len2, player);
    }

    const moves = moveBufs[ply];
    let count = 0;
    if (ttBest !== -1 && board[ttBest] === 0) {
      moves[count++] = ttBest;
    }
    for (let i = 0; i < 9; i++) {
      const c = POS_ORDER[i];
      if (c !== ttBest && board[c] === 0) {
        moves[count++] = c;
      }
    }
    if (count === 0) return 0;

    pathKeys.add(key);

    const opp = otherPlayer(player);
    let bestScore = -Infinity;
    let bestMove = moves[0];

    for (let i = 0; i < count; i++) {
      const cell = moves[i];
      let expired = -1;

      if (player === 1) {
        if (len1 === 3) {
          expired = q1[0];
          board[expired] = 0;
          q1[0] = q1[1];
          q1[1] = q1[2];
          q1[2] = cell;
        } else {
          q1[len1++] = cell;
        }
      } else {
        if (len2 === 3) {
          expired = q2[0];
          board[expired] = 0;
          q2[0] = q2[1];
          q2[1] = q2[2];
          q2[2] = cell;
        } else {
          q2[len2++] = cell;
        }
      }
      board[cell] = player;

      let score;
      if (hasWonFlat(board, player)) {
        score = MATE_SCORE - (ply + 1);
      } else {
        score = -negamax(depth - 1, -beta, -alpha, opp, ply + 1);
      }

      // Unmake
      board[cell] = 0;
      if (player === 1) {
        if (expired !== -1) {
          q1[2] = q1[1];
          q1[1] = q1[0];
          q1[0] = expired;
          board[expired] = 1;
        } else {
          len1--;
        }
      } else {
        if (expired !== -1) {
          q2[2] = q2[1];
          q2[1] = q2[0];
          q2[0] = expired;
          board[expired] = 2;
        } else {
          len2--;
        }
      }

      if (timedOut) {
        pathKeys.delete(key);
        return 0;
      }

      if (score > bestScore) {
        bestScore = score;
        bestMove = cell;
        if (score > alpha) {
          alpha = score;
          if (alpha >= beta) break;
        }
      }
    }

    pathKeys.delete(key);

    let storeScore = bestScore;
    if (storeScore > MATE_THRESHOLD) storeScore += ply;
    else if (storeScore < -MATE_THRESHOLD) storeScore -= ply;

    let flag = TT_EXACT;
    if (bestScore <= origAlpha) flag = TT_UPPER;
    else if (bestScore >= beta) flag = TT_LOWER;

    if (tt.size < 40000) {
      tt.set(key, { depth, score: storeScore, flag, bestMove });
    }
    return bestScore;
  }

  // Root move list
  const rootMoves = [];
  for (let i = 0; i < 9; i++) {
    const c = POS_ORDER[i];
    if (board[c] === 0) rootMoves.push(c);
  }

  let chosenCell = rootMoves[0];

  for (let depth = 1; depth <= MAX_DEPTH; depth++) {
    allowTimeout = depth >= 3;
    timedOut = false;

    // Order previous iteration's best move first
    const bestIdx = rootMoves.indexOf(chosenCell);
    if (bestIdx > 0) {
      rootMoves.splice(bestIdx, 1);
      rootMoves.unshift(chosenCell);
    }

    let iterBestScore = -Infinity;
    let iterBestMoves = [];
    let alpha = -Infinity;
    const beta = Infinity;
    const opp = otherPlayer(rootPlayer);

    for (let i = 0; i < rootMoves.length; i++) {
      const cell = rootMoves[i];
      let expired = -1;

      if (rootPlayer === 1) {
        if (len1 === 3) {
          expired = q1[0];
          board[expired] = 0;
          q1[0] = q1[1];
          q1[1] = q1[2];
          q1[2] = cell;
        } else {
          q1[len1++] = cell;
        }
      } else {
        if (len2 === 3) {
          expired = q2[0];
          board[expired] = 0;
          q2[0] = q2[1];
          q2[1] = q2[2];
          q2[2] = cell;
        } else {
          q2[len2++] = cell;
        }
      }
      board[cell] = rootPlayer;

      // Search with slightly relaxed window when looking for tie-breaks among equal best moves
      const searchAlpha = iterBestScore === -Infinity ? -Infinity : iterBestScore - 1;
      const score = -negamax(depth - 1, -beta, -searchAlpha, opp, 1);

      board[cell] = 0;
      if (rootPlayer === 1) {
        if (expired !== -1) {
          q1[2] = q1[1];
          q1[1] = q1[0];
          q1[0] = expired;
          board[expired] = 1;
        } else {
          len1--;
        }
      } else {
        if (expired !== -1) {
          q2[2] = q2[1];
          q2[1] = q2[0];
          q2[0] = expired;
          board[expired] = 2;
        } else {
          len2--;
        }
      }

      if (timedOut) break;

      if (score > iterBestScore) {
        iterBestScore = score;
        iterBestMoves = [cell];
        if (score > alpha) alpha = score;
      } else if (score === iterBestScore) {
        iterBestMoves.push(cell);
      }
    }

    if (!timedOut && iterBestMoves.length > 0) {
      chosenCell = pickRandom(iterBestMoves, rng);
      if (iterBestScore > MATE_THRESHOLD) break; // Forced win found!
    }

    if (timedOut || now() >= deadline - 3) break;
  }

  return { cell: chosenCell, size: 2 };
}

// ============================================================================
// GRANDMASTER OWL ('owl') — Nesting / Gobblet Jr. (Alpha-Beta + Zobrist TT)
// ============================================================================

// Deterministic 53-bit Zobrist tables (21-bit hi + 32-bit lo)
const { Z_CELL_HI, Z_CELL_LO, Z_RES_HI, Z_RES_LO, Z_SIDE_HI, Z_SIDE_LO } = (() => {
  let seed = 0x5f3759df;
  function nextU32() {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return seed >>> 0;
  }
  const cellHi = new Uint32Array(9 * 7);
  const cellLo = new Uint32Array(9 * 7);
  for (let i = 0; i < cellHi.length; i++) {
    cellHi[i] = nextU32() & 0x1fffff;
    cellLo[i] = nextU32();
  }
  const resHi = new Uint32Array(8 * 3);
  const resLo = new Uint32Array(8 * 3);
  for (let i = 0; i < resHi.length; i++) {
    resHi[i] = nextU32() & 0x1fffff;
    resLo[i] = nextU32();
  }
  return {
    Z_CELL_HI: cellHi,
    Z_CELL_LO: cellLo,
    Z_RES_HI: resHi,
    Z_RES_LO: resLo,
    Z_SIDE_HI: nextU32() & 0x1fffff,
    Z_SIDE_LO: nextU32(),
  };
})();

function nestingCellOwner(v) {
  return v === 0 ? 0 : (v <= 3 ? 1 : 2);
}

function nestingCellSize(v) {
  return v === 0 ? 0 : (v <= 3 ? v : v - 3);
}

function hasWonNesting(cells, player) {
  const lo = player === 1 ? 1 : 4;
  const hi = player === 1 ? 3 : 6;
  return (
    (cells[0] >= lo && cells[0] <= hi && cells[1] >= lo && cells[1] <= hi && cells[2] >= lo && cells[2] <= hi) ||
    (cells[3] >= lo && cells[3] <= hi && cells[4] >= lo && cells[4] <= hi && cells[5] >= lo && cells[5] <= hi) ||
    (cells[6] >= lo && cells[6] <= hi && cells[7] >= lo && cells[7] <= hi && cells[8] >= lo && cells[8] <= hi) ||
    (cells[0] >= lo && cells[0] <= hi && cells[3] >= lo && cells[3] <= hi && cells[6] >= lo && cells[6] <= hi) ||
    (cells[1] >= lo && cells[1] <= hi && cells[4] >= lo && cells[4] <= hi && cells[7] >= lo && cells[7] <= hi) ||
    (cells[2] >= lo && cells[2] <= hi && cells[5] >= lo && cells[5] <= hi && cells[8] >= lo && cells[8] <= hi) ||
    (cells[0] >= lo && cells[0] <= hi && cells[4] >= lo && cells[4] <= hi && cells[8] >= lo && cells[8] <= hi) ||
    (cells[2] >= lo && cells[2] <= hi && cells[4] >= lo && cells[4] <= hi && cells[6] >= lo && cells[6] <= hi)
  );
}

function evaluateNesting(cells, res, player) {
  const maxRes1 = res[3] > 0 ? 3 : (res[2] > 0 ? 2 : (res[1] > 0 ? 1 : 0));
  const maxRes2 = res[7] > 0 ? 3 : (res[6] > 0 ? 2 : (res[5] > 0 ? 1 : 0));

  // 1. Reserve conservation (Large pieces in hand are super strong)
  let score =
    (res[1] * 6 + res[2] * 16 + res[3] * 32) -
    (res[5] * 6 + res[6] * 16 + res[7] * 32);

  // 2. Board presence, center/corner control, and gobble vulnerability
  for (let i = 0; i < 9; i++) {
    const v = cells[i];
    if (v === 0) continue;
    const posW = POS_WEIGHT[i];
    if (v <= 3) {
      const s = v;
      let val = (s === 1 ? 8 : (s === 2 ? 17 : 27)) + posW * (s === 3 ? 1.5 : 1);
      if (s === 3 || maxRes2 <= s) val += 5; // Un-gobbleable!
      else val -= 5;
      score += val;
    } else {
      const s = v - 3;
      let val = (s === 1 ? 8 : (s === 2 ? 17 : 27)) + posW * (s === 3 ? 1.5 : 1);
      if (s === 3 || maxRes1 <= s) val += 5;
      else val -= 5;
      score -= val;
    }
  }

  // 3. Line control & immediate gobble/open threats
  let threats1 = 0;
  let threats2 = 0;

  for (let i = 0; i < 8; i++) {
    const [a, b, c] = WIN_LINES[i];
    const va = cells[a];
    const vb = cells[b];
    const vc = cells[c];

    let c1 = 0;
    let c2 = 0;
    let lock1 = 0;
    let lock2 = 0;
    let sFor1 = 0; // size of the non-P1 cell when c1 === 2
    let sFor2 = 0; // size of the non-P2 cell when c2 === 2

    if (va === 0) {
      // empty
    } else if (va <= 3) {
      c1++;
      if (va >= maxRes2) lock1++;
      sFor2 = va;
    } else {
      c2++;
      const s = va - 3;
      if (s >= maxRes1) lock2++;
      sFor1 = s;
    }

    if (vb === 0) {
      // empty
    } else if (vb <= 3) {
      c1++;
      if (vb >= maxRes2) lock1++;
      sFor2 = vb;
    } else {
      c2++;
      const s = vb - 3;
      if (s >= maxRes1) lock2++;
      sFor1 = s;
    }

    if (vc === 0) {
      // empty
    } else if (vc <= 3) {
      c1++;
      if (vc >= maxRes2) lock1++;
      sFor2 = vc;
    } else {
      c2++;
      const s = vc - 3;
      if (s >= maxRes1) lock2++;
      sFor1 = s;
    }

    if (c1 === 2) {
      if (maxRes1 > sFor1) {
        threats1++;
        score += (sFor1 === 0 ? 48 : 40) + lock1 * 10;
      }
    } else if (c2 === 2) {
      if (maxRes2 > sFor2) {
        threats2++;
        score -= (sFor2 === 0 ? 48 : 40) + lock2 * 10;
      }
    } else if (c1 === 1 && c2 === 0) {
      score += 6 + lock1 * 3;
    } else if (c2 === 1 && c1 === 0) {
      score -= 6 + lock2 * 3;
    }
  }

  if (threats1 >= 2) score += 80;
  if (threats2 >= 2) score -= 80;

  if (player === 1 && threats1 > 0) score += 20;
  else if (player === 2 && threats2 > 0) score -= 20;

  return player === 1 ? score : -score;
}

function chooseOwlNesting(state, rng) {
  const rootPlayer = state.currentPlayer;
  const cells = new Int8Array(9);
  for (let i = 0; i < 9; i++) {
    const top = state.board[i];
    if (top) {
      cells[i] = (top.player === 1 ? 0 : 3) + top.size;
    }
  }

  const res = new Int8Array(8);
  res[1] = state.reserves[1][1];
  res[2] = state.reserves[1][2];
  res[3] = state.reserves[1][3];
  res[5] = state.reserves[2][1];
  res[6] = state.reserves[2][2];
  res[7] = state.reserves[2][3];

  // Fast 1-ply win shortcut (prefer smallest winning piece size)
  const rootResBase = rootPlayer === 1 ? 0 : 4;
  const rootCellBase = rootPlayer === 1 ? 0 : 3;
  for (let size = 1; size <= 3; size++) {
    if (res[rootResBase + size] <= 0) continue;
    const winsAtSize = [];
    for (let i = 0; i < 9; i++) {
      const cell = POS_ORDER[i];
      const prev = cells[cell];
      const prevSize = nestingCellSize(prev);
      if (prevSize >= size) continue;
      cells[cell] = rootCellBase + size;
      if (hasWonNesting(cells, rootPlayer)) {
        winsAtSize.push({ cell, size });
      }
      cells[cell] = prev;
    }
    if (winsAtSize.length > 0) {
      return pickRandom(winsAtSize, rng);
    }
  }

  // Initial Zobrist hash
  let hashHi = rootPlayer === 2 ? Z_SIDE_HI : 0;
  let hashLo = rootPlayer === 2 ? Z_SIDE_LO : 0;
  for (let i = 0; i < 9; i++) {
    const idx = i * 7 + cells[i];
    hashHi ^= Z_CELL_HI[idx];
    hashLo ^= Z_CELL_LO[idx];
  }
  for (const rIdx of [1, 2, 3, 5, 6, 7]) {
    const idx = rIdx * 3 + res[rIdx];
    hashHi ^= Z_RES_HI[idx];
    hashLo ^= Z_RES_LO[idx];
  }

  const tt = new Map();
  const deadline = now() + 24;
  let timedOut = false;
  let nodes = 0;
  let allowTimeout = false;

  const MAX_DEPTH = 6;
  const moveBufs = Array.from({ length: MAX_DEPTH + 4 }, () => new Int16Array(27));
  const scoreBufs = Array.from({ length: MAX_DEPTH + 4 }, () => new Int32Array(27));

  function generateOrderedMoves(player, ply, ttBest) {
    const moves = moveBufs[ply];
    const scores = scoreBufs[ply];
    const rBase = player === 1 ? 0 : 4;
    let count = 0;

    for (let size = 1; size <= 3; size++) {
      if (res[rBase + size] <= 0) continue;
      for (let i = 0; i < 9; i++) {
        const cell = POS_ORDER[i];
        const prev = cells[cell];
        const prevSize = nestingCellSize(prev);
        if (prevSize >= size) continue;

        const code = (cell << 2) | size;
        let ord = 0;
        if (code === ttBest) {
          ord = 100000;
        } else if (prev === 0) {
          ord = (cell === 4 ? 34 : (CORNERS.has(cell) ? 20 : 8)) +
            (size === 2 ? 8 : (size === 1 ? 5 : 0));
        } else {
          const prevOwner = nestingCellOwner(prev);
          if (prevOwner !== player) {
            ord = 45 + prevSize * 12 + (cell === 4 ? 16 : (CORNERS.has(cell) ? 8 : 0));
          } else {
            // Covering own piece is mainly defensive; order after active moves
            ord = -12 + (cell === 4 ? 6 : 0);
          }
        }

        // Insertion sort into tiny buffer (max 27 elements)
        let pos = count;
        while (pos > 0 && scores[pos - 1] < ord) {
          scores[pos] = scores[pos - 1];
          moves[pos] = moves[pos - 1];
          pos--;
        }
        moves[pos] = code;
        scores[pos] = ord;
        count++;
      }
    }
    return count;
  }

  function hasAnyNestingMove(player) {
    const rBase = player === 1 ? 0 : 4;
    const maxSize = res[rBase + 3] > 0 ? 3 : (res[rBase + 2] > 0 ? 2 : (res[rBase + 1] > 0 ? 1 : 0));
    if (maxSize === 0) return false;
    for (let i = 0; i < 9; i++) {
      if (nestingCellSize(cells[i]) < maxSize) return true;
    }
    return false;
  }

  function negamax(depth, alpha, beta, player, ply, hHi, hLo) {
    if (allowTimeout && (++nodes & 511) === 0 && now() >= deadline) {
      timedOut = true;
      return 0;
    }

    const key = hHi * 4294967296 + (hLo >>> 0);
    const origAlpha = alpha;
    const entry = tt.get(key);
    let ttBest = -1;
    if (entry !== undefined) {
      ttBest = entry.bestMove;
      if (entry.depth >= depth) {
        let s = entry.score;
        if (s > MATE_THRESHOLD) s -= ply;
        else if (s < -MATE_THRESHOLD) s += ply;

        if (entry.flag === TT_EXACT) return s;
        if (entry.flag === TT_LOWER && s > alpha) alpha = s;
        else if (entry.flag === TT_UPPER && s < beta) beta = s;
        if (alpha >= beta) return s;
      }
    }

    if (depth === 0) {
      if (!hasAnyNestingMove(player)) return 0;
      return evaluateNesting(cells, res, player);
    }

    const count = generateOrderedMoves(player, ply, ttBest);
    if (count === 0) return 0; // Draw: no legal moves for current player

    const moves = moveBufs[ply];
    const rBase = player === 1 ? 0 : 4;
    const cBase = player === 1 ? 0 : 3;
    const opp = otherPlayer(player);

    let bestScore = -Infinity;
    let bestMove = moves[0];

    for (let i = 0; i < count; i++) {
      const code = moves[i];
      const cell = code >> 2;
      const size = code & 3;
      const prev = cells[cell];
      const nextVal = cBase + size;
      const rSlot = rBase + size;
      const prevRes = res[rSlot];
      const nextRes = prevRes - 1;

      cells[cell] = nextVal;
      res[rSlot] = nextRes;

      let score;
      if (hasWonNesting(cells, player)) {
        score = MATE_SCORE - (ply + 1);
      } else {
        const cOff = cell * 7;
        const rOff = rSlot * 3;
        const nHi = hHi ^ Z_SIDE_HI ^ Z_CELL_HI[cOff + prev] ^ Z_CELL_HI[cOff + nextVal] ^ Z_RES_HI[rOff + prevRes] ^ Z_RES_HI[rOff + nextRes];
        const nLo = hLo ^ Z_SIDE_LO ^ Z_CELL_LO[cOff + prev] ^ Z_CELL_LO[cOff + nextVal] ^ Z_RES_LO[rOff + prevRes] ^ Z_RES_LO[rOff + nextRes];
        score = -negamax(depth - 1, -beta, -alpha, opp, ply + 1, nHi, nLo);
      }

      cells[cell] = prev;
      res[rSlot] = prevRes;

      if (timedOut) return 0;

      if (score > bestScore) {
        bestScore = score;
        bestMove = code;
        if (score > alpha) {
          alpha = score;
          if (alpha >= beta) break;
        }
      }
    }

    let storeScore = bestScore;
    if (storeScore > MATE_THRESHOLD) storeScore += ply;
    else if (storeScore < -MATE_THRESHOLD) storeScore -= ply;

    let flag = TT_EXACT;
    if (bestScore <= origAlpha) flag = TT_UPPER;
    else if (bestScore >= beta) flag = TT_LOWER;

    if (tt.size < 50000) {
      tt.set(key, { depth, score: storeScore, flag, bestMove });
    }
    return bestScore;
  }

  // Generate root move list
  const rootCount = generateOrderedMoves(rootPlayer, 0, -1);
  const rootMoves = [];
  for (let i = 0; i < rootCount; i++) {
    rootMoves.push(moveBufs[0][i]);
  }
  if (rootMoves.length === 0) return null;

  let chosenCode = rootMoves[0];
  const targetDepth = rootMoves.length <= 12 ? 6 : 5;

  for (let depth = 1; depth <= targetDepth; depth++) {
    allowTimeout = depth >= 3;
    timedOut = false;

    const bestIdx = rootMoves.indexOf(chosenCode);
    if (bestIdx > 0) {
      rootMoves.splice(bestIdx, 1);
      rootMoves.unshift(chosenCode);
    }

    let iterBestScore = -Infinity;
    let iterBestMoves = [];
    const opp = otherPlayer(rootPlayer);

    for (let i = 0; i < rootMoves.length; i++) {
      const code = rootMoves[i];
      const cell = code >> 2;
      const size = code & 3;
      const prev = cells[cell];
      const nextVal = rootCellBase + size;
      const rSlot = rootResBase + size;
      const prevRes = res[rSlot];
      const nextRes = prevRes - 1;

      cells[cell] = nextVal;
      res[rSlot] = nextRes;

      const cOff = cell * 7;
      const rOff = rSlot * 3;
      const nHi = hashHi ^ Z_SIDE_HI ^ Z_CELL_HI[cOff + prev] ^ Z_CELL_HI[cOff + nextVal] ^ Z_RES_HI[rOff + prevRes] ^ Z_RES_HI[rOff + nextRes];
      const nLo = hashLo ^ Z_SIDE_LO ^ Z_CELL_LO[cOff + prev] ^ Z_CELL_LO[cOff + nextVal] ^ Z_RES_LO[rOff + prevRes] ^ Z_RES_LO[rOff + nextRes];

      const searchAlpha = iterBestScore === -Infinity ? -Infinity : iterBestScore - 1;
      const score = -negamax(depth - 1, -Infinity, -searchAlpha, opp, 1, nHi, nLo);

      cells[cell] = prev;
      res[rSlot] = prevRes;

      if (timedOut) break;

      if (score > iterBestScore) {
        iterBestScore = score;
        iterBestMoves = [code];
      } else if (score === iterBestScore) {
        iterBestMoves.push(code);
      }
    }

    if (!timedOut && iterBestMoves.length > 0) {
      chosenCode = pickRandom(iterBestMoves, rng);
      if (iterBestScore > MATE_THRESHOLD) break;
    }

    if (timedOut || now() >= deadline - 3) break;
  }

  return { cell: chosenCode >> 2, size: chosenCode & 3 };
}

function chooseOwlMove(state, rng) {
  if (state.mode === 'classic') return chooseOwlClassic(state, rng);
  if (state.mode === 'infinity') return chooseOwlInfinity(state, rng);
  return chooseOwlNesting(state, rng);
}

// ============================================================================
// PUBLIC EXPORTS
// ============================================================================

/**
 * Chooses a legal move `{ cell, size }` for `state.currentPlayer` using the
 * requested personality (`'bunny' | 'cat' | 'owl'`), or returns `null` if game over.
 */
export function chooseAIMove(state, personality = 'bunny', rng = Math.random) {
  if (!state || isGameOver(state)) return null;

  const legalMoves = getLegalMoves(state, state.currentPlayer);
  if (legalMoves.length === 0) return null;
  if (legalMoves.length === 1) return { ...legalMoves[0] };

  const rand = typeof rng === 'function' ? rng : Math.random;

  if (personality === 'owl') {
    return chooseOwlMove(state, rand);
  }
  if (personality === 'cat') {
    return chooseCatMove(state, legalMoves, rand);
  }
  return chooseBunnyMove(state, legalMoves, rand);
}

/**
 * Computes the expressive character portrait emotion for the opponent (`aiPlayer`).
 * Returns: 'idle' | 'thinking' | 'nervous' | 'excited' | 'win' | 'lose' | 'draw'
 */
export function getOpponentEmotion(state, aiPlayer = 2) {
  if (!state) return 'idle';
  if (state.winner === aiPlayer) return 'win';
  if (state.winner !== null) return 'lose';
  if (state.isDraw) return 'draw';

  const human = otherPlayer(aiPlayer);
  const aiCanWin = getImmediateWinCells(state, aiPlayer).size > 0;
  const humanCanWin = getImmediateWinCells(state, human).size > 0;

  if (state.currentPlayer === aiPlayer) {
    if (aiCanWin) return 'excited';
    if (humanCanWin) return 'nervous';
    return 'thinking';
  }

  // Human's turn
  if (humanCanWin) return 'nervous';
  if (aiCanWin) return 'excited';
  return 'idle';
}
