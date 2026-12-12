/**
 * Pure, immutable, zero-DOM Classic 3x3 Tic-Tac-Toe engine
 * for Ellie's Kawaii Tic-Tac-Toe Toybox.
 */

export const WIN_LINES = Object.freeze([
  Object.freeze([0, 1, 2]),
  Object.freeze([3, 4, 5]),
  Object.freeze([6, 7, 8]),
  Object.freeze([0, 3, 6]),
  Object.freeze([1, 4, 7]),
  Object.freeze([2, 5, 8]),
  Object.freeze([0, 4, 8]),
  Object.freeze([2, 4, 6]),
]);

export const LINE_TYPES = Object.freeze([
  'h0', 'h1', 'h2',
  'v0', 'v1', 'v2',
  'd0', 'd1',
]);

function otherPlayer(player) {
  return player === 1 ? 2 : 1;
}

function isValidPlayer(player) {
  return player === 1 || player === 2;
}

function isValidCell(cell) {
  return Number.isInteger(cell) && cell >= 0 && cell <= 8;
}

/**
 * Checks a state object (or raw 9-cell board array) for a winning 3-in-a-row.
 * @returns {{ winner: 1|2, cells: readonly [number, number, number], lineIndex: number, lineType: string } | null}
 */
export function getWinningLine(stateOrBoard) {
  const board = Array.isArray(stateOrBoard) ? stateOrBoard : stateOrBoard?.board;
  if (!board || board.length !== 9) return null;

  for (let i = 0; i < WIN_LINES.length; i++) {
    const [a, b, c] = WIN_LINES[i];
    const p = board[a];
    if (p !== null && p === board[b] && p === board[c]) {
      return Object.freeze({
        winner: p,
        cells: WIN_LINES[i],
        lineIndex: i,
        lineType: LINE_TYPES[i],
      });
    }
  }
  return null;
}

/**
 * Returns true if the game has ended in a win or draw.
 */
export function isGameOver(state) {
  return Boolean(state && (state.winner !== null || state.isDraw));
}

/**
 * Creates a fresh immutable Classic 3x3 game state.
 * Each cell in `board` is `null`, `1` (P1 / Unicorn), or `2` (P2 / Bunny).
 */
export function createGame(startingPlayer = 1) {
  if (!isValidPlayer(startingPlayer)) {
    throw new RangeError(`Invalid startingPlayer "${startingPlayer}". Expected 1 or 2.`);
  }

  return Object.freeze({
    board: Object.freeze([null, null, null, null, null, null, null, null, null]),
    currentPlayer: startingPlayer,
    winner: null,
    winLine: null,
    isDraw: false,
    moveCount: 0,
    lastMove: null,
  });
}

/**
 * Returns true if `cell` (0..8) is a legal placement in `state`.
 */
export function isLegalMove(state, cell) {
  if (!state || isGameOver(state) || !isValidCell(cell)) {
    return false;
  }
  return state.board[cell] === null;
}

/**
 * Returns all legal cell indices (0..8) in `state`.
 * @returns {number[]}
 */
export function getLegalMoves(state) {
  if (!state || isGameOver(state)) return [];
  const moves = [];
  for (let i = 0; i < 9; i++) {
    if (state.board[i] === null) moves.push(i);
  }
  return moves;
}

/**
 * Applies a placement at `cell` for `state.currentPlayer`.
 * Never mutates input `state`. On illegal input, returns `state` unchanged with `meta.illegal: true`.
 */
export function applyMove(state, cell) {
  if (!state || !isLegalMove(state, cell)) {
    return {
      state,
      meta: Object.freeze({
        cell: cell ?? null,
        winner: state ? state.winner : null,
        winLine: state ? state.winLine : null,
        isDraw: state ? state.isDraw : false,
        illegal: true,
      }),
    };
  }

  const player = state.currentPlayer;
  const nextBoard = [...state.board];
  nextBoard[cell] = player;

  const winLine = getWinningLine(nextBoard);
  const winner = winLine ? winLine.winner : null;
  const moveCount = state.moveCount + 1;
  const isDraw = winner === null && moveCount === 9;

  const nextState = Object.freeze({
    board: Object.freeze(nextBoard),
    currentPlayer: otherPlayer(player),
    winner,
    winLine,
    isDraw,
    moveCount,
    lastMove: Object.freeze({ player, cell }),
  });

  return {
    state: nextState,
    meta: Object.freeze({
      cell,
      winner,
      winLine,
      isDraw,
      illegal: false,
    }),
  };
}

/**
 * Returns empty cells where `player` can win immediately (`kind: 'win'`)
 * or where the opponent threatens to win next turn (`kind: 'block'`).
 * Each cell appears at most once; `'win'` takes priority over `'block'`.
 *
 * @returns {Array<{ cell: number, forPlayer: 1|2, kind: 'win'|'block' }>}
 */
export function getThreatCells(state, player = state?.currentPlayer) {
  if (!state || isGameOver(state) || !isValidPlayer(player)) {
    return [];
  }

  const opp = otherPlayer(player);
  const board = state.board;
  const winCells = new Set();
  const blockCells = new Set();

  for (let i = 0; i < WIN_LINES.length; i++) {
    const [a, b, c] = WIN_LINES[i];
    const va = board[a];
    const vb = board[b];
    const vc = board[c];

    let empty = -1;
    let emptyCount = 0;
    let myCount = 0;
    let oppCount = 0;

    if (va === null) { empty = a; emptyCount++; }
    else if (va === player) myCount++;
    else oppCount++;

    if (vb === null) { empty = b; emptyCount++; }
    else if (vb === player) myCount++;
    else oppCount++;

    if (vc === null) { empty = c; emptyCount++; }
    else if (vc === player) myCount++;
    else oppCount++;

    if (emptyCount === 1) {
      if (myCount === 2) winCells.add(empty);
      else if (oppCount === 2) blockCells.add(empty);
    }
  }

  const result = [];
  for (const cell of [...winCells].sort((a, b) => a - b)) {
    result.push({ cell, forPlayer: player, kind: 'win' });
  }
  for (const cell of [...blockCells].sort((a, b) => a - b)) {
    if (!winCells.has(cell)) {
      result.push({ cell, forPlayer: opp, kind: 'block' });
    }
  }
  return result;
}
