/**
 * Pure ES module Kawaii Bunny Bot & companion emotion engine
 * for Ellie's Classic 3x3 Kawaii Tic-Tac-Toe Toybox.
 *
 * Tuned for a 5-year-old player:
 * - Takes an immediate winning move ~15% of the time.
 * - Blocks an immediate player win ~20% of the time.
 * - Otherwise picks playful, varied moves so a naive player wins ~75–80% of games.
 */

import {
  WIN_LINES,
  getLegalMoves,
  getThreatCells,
  isGameOver,
} from './engine.js';

const CORNERS = new Set([0, 2, 6, 8]);
const EDGES = new Set([1, 3, 5, 7]);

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

/**
 * Returns all empty cells where `player` would immediately complete a 3-in-a-row.
 */
function findImmediateWinCells(board, player) {
  const cells = new Set();
  for (let i = 0; i < WIN_LINES.length; i++) {
    const [a, b, c] = WIN_LINES[i];
    const va = board[a];
    const vb = board[b];
    const vc = board[c];
    if (va === null && vb === player && vc === player) cells.add(a);
    else if (vb === null && va === player && vc === player) cells.add(b);
    else if (vc === null && va === player && vb === player) cells.add(c);
  }
  return [...cells];
}

/**
 * Counts how many immediate winning threats `player` would have after placing at `cell`.
 */
function countThreatsAfter(board, cell, player) {
  let threats = 0;
  for (let i = 0; i < WIN_LINES.length; i++) {
    const [a, b, c] = WIN_LINES[i];
    let myCount = 0;
    let emptyCount = 0;

    for (const idx of [a, b, c]) {
      const v = idx === cell ? player : board[idx];
      if (v === player) myCount++;
      else if (v === null) emptyCount++;
    }

    if (myCount === 2 && emptyCount === 1) threats++;
  }
  return threats;
}

function pickPlayfulMove(board, candidates, player, rng) {
  const weights = new Array(candidates.length);
  for (let i = 0; i < candidates.length; i++) {
    const cell = candidates[i];
    let w = 10;

    // Gentle, natural spread with slight preference for edges/corners over hogging center
    if (EDGES.has(cell)) w *= 1.15;
    else if (CORNERS.has(cell)) w *= 1.0;
    else w *= 0.85;

    // Avoid accidentally building unstoppable double-threats too frequently
    const nextThreats = countThreatsAfter(board, cell, player);
    if (nextThreats >= 2) w *= 0.65;

    weights[i] = w;
  }
  return pickWeighted(candidates, weights, rng);
}

/**
 * Chooses a legal cell index (0..8) for the Kawaii Bunny bot, or `null` if the game is over.
 *
 * @param {object} state
 * @param {() => number} [rng=Math.random]
 * @returns {number | null}
 */
export function chooseBotMove(state, rng = Math.random) {
  if (!state || isGameOver(state)) return null;

  const legal = getLegalMoves(state);
  if (legal.length === 0) return null;
  if (legal.length === 1) return legal[0];

  const rand = typeof rng === 'function' ? rng : Math.random;
  const player = state.currentPlayer;
  const opp = otherPlayer(player);
  const board = state.board;

  const winCells = findImmediateWinCells(board, player);
  const winSet = new Set(winCells);
  const nonWinning = legal.filter((c) => !winSet.has(c));

  // ~15% chance to take an immediate winning move
  if (winCells.length > 0) {
    if (nonWinning.length === 0 || rand() < 0.15) {
      return pickRandom(winCells, rand);
    }
  }

  // ~20% chance to block an opponent's immediate win
  const oppWinCells = findImmediateWinCells(board, opp);
  const blockCells = oppWinCells.filter((c) => !winSet.has(c));
  if (blockCells.length > 0) {
    if (rand() < 0.20) {
      return pickRandom(blockCells, rand);
    }
    const blockSet = new Set(blockCells);
    const nonBlocking = nonWinning.filter((c) => !blockSet.has(c));
    if (nonBlocking.length > 0) {
      return pickPlayfulMove(board, nonBlocking, player, rand);
    }
  }

  const pool = nonWinning.length > 0 ? nonWinning : legal;
  return pickPlayfulMove(board, pool, player, rand);
}

/**
 * Computes the Kawaii Bunny companion's portrait emotion for `botPlayer`.
 *
 * @returns {'idle' | 'thinking' | 'nervous' | 'excited' | 'win' | 'lose' | 'draw'}
 */
export function getBotEmotion(state, botPlayer = 2) {
  if (!state) return 'idle';
  if (state.winner === botPlayer) return 'win';
  if (state.winner !== null) return 'lose';
  if (state.isDraw) return 'draw';

  const human = otherPlayer(botPlayer);
  const botCanWin = getThreatCells(state, botPlayer).some(
    (t) => t.forPlayer === botPlayer && t.kind === 'win',
  );
  const humanCanWin = getThreatCells(state, human).some(
    (t) => t.forPlayer === human && t.kind === 'win',
  );

  if (state.currentPlayer === botPlayer) {
    if (botCanWin) return 'excited';
    if (humanCanWin) return 'nervous';
    return 'thinking';
  }

  // Human's turn
  if (humanCanWin) return 'nervous';
  if (botCanWin) return 'excited';
  return 'idle';
}
