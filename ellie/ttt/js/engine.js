/**
 * Pure, immutable, zero-DOM game engine for Ellie's Storybook Tic-Tac-Toe Toybox.
 *
 * Modes:
 * - 'classic': Standard 3x3 Tic-Tac-Toe.
 * - 'infinity': Vanishing-3 (each player holds at most 3 pieces in a FIFO queue;
 *   placing a 4th atomically expires their oldest piece before win checking).
 * - 'nesting': Gobblet Jr. (each player has reserves of 2 Small, 2 Medium, 2 Large
 *   pieces and may place on an empty cell or cover any strictly smaller top piece).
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

const VALID_MODES = new Set(['classic', 'infinity', 'nesting']);
const INFINITY_MAX_PIECES = 3;

function otherPlayer(player) {
  return player === 1 ? 2 : 1;
}

function isValidPlayer(player) {
  return player === 1 || player === 2;
}

function isValidCell(cell) {
  return Number.isInteger(cell) && cell >= 0 && cell <= 8;
}

function normalizeMoveSize(mode, rawSize) {
  if (mode === 'nesting') {
    return rawSize === 1 || rawSize === 2 || rawSize === 3 ? rawSize : null;
  }
  if (rawSize === undefined || rawSize === null) {
    return 2;
  }
  return rawSize === 2 ? 2 : null;
}

function freezeReserves(reserves) {
  if (!reserves) return null;
  return Object.freeze({
    1: Object.freeze({ 1: reserves[1][1], 2: reserves[1][2], 3: reserves[1][3] }),
    2: Object.freeze({ 1: reserves[2][1], 2: reserves[2][2], 3: reserves[2][3] }),
  });
}

function freezeQueues(queues) {
  return Object.freeze({
    1: Object.freeze([...queues[1]]),
    2: Object.freeze([...queues[2]]),
  });
}

function freezeState(raw) {
  const frozenStacks = Object.freeze(raw.stacks.map((s) => Object.freeze([...s])));
  const frozenBoard = Object.freeze(
    frozenStacks.map((s) => (s.length > 0 ? s[s.length - 1] : null)),
  );
  return Object.freeze({
    mode: raw.mode,
    board: frozenBoard,
    stacks: frozenStacks,
    queues: freezeQueues(raw.queues),
    reserves: freezeReserves(raw.reserves),
    currentPlayer: raw.currentPlayer,
    winner: raw.winner,
    winLine: raw.winLine ? Object.freeze({ ...raw.winLine, cells: Object.freeze([...raw.winLine.cells]) }) : null,
    isDraw: raw.isDraw,
    moveCount: raw.moveCount,
    lastMove: raw.lastMove ? Object.freeze({ ...raw.lastMove }) : null,
    nextPieceId: raw.nextPieceId,
  });
}

/**
 * Check if a 9-element board (array of null | { player }) has a winning 3-in-a-row.
 * Accepts either a full state object or a raw 9-element board array.
 */
export function getWinningLine(stateOrBoard) {
  const board = Array.isArray(stateOrBoard) ? stateOrBoard : stateOrBoard?.board;
  if (!board || board.length !== 9) return null;

  for (let i = 0; i < WIN_LINES.length; i++) {
    const [a, b, c] = WIN_LINES[i];
    const pa = board[a];
    if (!pa) continue;
    const pb = board[b];
    if (!pb || pb.player !== pa.player) continue;
    const pc = board[c];
    if (!pc || pc.player !== pa.player) continue;
    return Object.freeze({
      winner: pa.player,
      cells: Object.freeze([a, b, c]),
      lineIndex: i,
      lineType: LINE_TYPES[i],
    });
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
 * Creates a fresh immutable game state.
 */
export function createGame(mode = 'classic', startingPlayer = 1) {
  if (!VALID_MODES.has(mode)) {
    throw new RangeError(`Invalid mode "${mode}". Expected 'classic', 'infinity', or 'nesting'.`);
  }
  if (!isValidPlayer(startingPlayer)) {
    throw new RangeError(`Invalid startingPlayer "${startingPlayer}". Expected 1 or 2.`);
  }

  const stacks = Array.from({ length: 9 }, () => []);
  const reserves = mode === 'nesting'
    ? { 1: { 1: 2, 2: 2, 3: 2 }, 2: { 1: 2, 2: 2, 3: 2 } }
    : null;

  return freezeState({
    mode,
    stacks,
    queues: { 1: [], 2: [] },
    reserves,
    currentPlayer: startingPlayer,
    winner: null,
    winLine: null,
    isDraw: false,
    moveCount: 0,
    lastMove: null,
    nextPieceId: 1,
  });
}

/**
 * In Infinity mode, returns the cell index that will vanish on `player`'s next placement
 * (i.e. `queues[player][0]` when `queues[player].length === 3`), or null otherwise.
 */
export function getExpiringCell(state, player = state?.currentPlayer) {
  if (!state || state.mode !== 'infinity' || isGameOver(state) || !isValidPlayer(player)) {
    return null;
  }
  const q = state.queues[player];
  return q && q.length >= INFINITY_MAX_PIECES ? q[0] : null;
}

/**
 * Checks whether `move` ({ cell, size? }) is legal for `player` in `state`.
 */
export function isLegalMove(state, move, player = state?.currentPlayer) {
  if (!state || isGameOver(state) || !isValidPlayer(player) || !move || typeof move !== 'object') {
    return false;
  }
  const { cell } = move;
  if (!isValidCell(cell)) return false;

  const size = normalizeMoveSize(state.mode, move.size);
  if (size === null) return false;

  if (state.mode === 'nesting') {
    if (!state.reserves || state.reserves[player][size] <= 0) return false;
    const top = state.board[cell];
    return top === null || top.size < size;
  }

  // Classic and Infinity: any currently empty cell is legal.
  return state.board[cell] === null;
}

/**
 * Returns all legal moves for `player` in `state` as an array of `{ cell, size }`.
 */
export function getLegalMoves(state, player = state?.currentPlayer) {
  if (!state || isGameOver(state) || !isValidPlayer(player)) {
    return [];
  }

  const moves = [];
  if (state.mode === 'nesting') {
    const res = state.reserves[player];
    for (let cell = 0; cell < 9; cell++) {
      const top = state.board[cell];
      const minSize = top ? top.size + 1 : 1;
      for (let size = minSize; size <= 3; size++) {
        if (res[size] > 0) {
          moves.push({ cell, size });
        }
      }
    }
    return moves;
  }

  for (let cell = 0; cell < 9; cell++) {
    if (state.board[cell] === null) {
      moves.push({ cell, size: 2 });
    }
  }
  return moves;
}

/**
 * Applies `move` for `state.currentPlayer`, returning `{ state: nextState, meta }`.
 * Never mutates input `state`. If the move is illegal, returns `{ state, meta: { ..., illegal: true } }`.
 */
export function applyMove(state, move) {
  if (!state || !isLegalMove(state, move, state.currentPlayer)) {
    return {
      state,
      meta: Object.freeze({
        move: move ?? null,
        expiredCell: null,
        expiredPiece: null,
        gobbled: null,
        winner: state ? state.winner : null,
        winLine: state ? state.winLine : null,
        isDraw: state ? state.isDraw : false,
        illegal: true,
      }),
    };
  }

  const player = state.currentPlayer;
  const cell = move.cell;
  const size = normalizeMoveSize(state.mode, move.size);
  const piece = Object.freeze({ player, size, id: state.nextPieceId });

  const nextStacks = state.stacks.map((s) => [...s]);
  const nextQueues = {
    1: [...state.queues[1]],
    2: [...state.queues[2]],
  };
  const nextReserves = state.reserves
    ? {
        1: { ...state.reserves[1] },
        2: { ...state.reserves[2] },
      }
    : null;

  let expiredCell = null;
  let expiredPiece = null;
  let gobbled = null;

  if (state.mode === 'infinity') {
    const pq = nextQueues[player];
    if (pq.length >= INFINITY_MAX_PIECES) {
      expiredCell = pq.shift();
      expiredPiece = nextStacks[expiredCell].pop() ?? null;
    }
    nextStacks[cell].push(piece);
    pq.push(cell);
  } else if (state.mode === 'nesting') {
    const stack = nextStacks[cell];
    gobbled = stack.length > 0 ? stack[stack.length - 1] : null;
    stack.push(piece);
    nextReserves[player][size] -= 1;
  } else {
    // Classic
    nextStacks[cell].push(piece);
  }

  const nextBoard = nextStacks.map((s) => (s.length > 0 ? s[s.length - 1] : null));
  const winLine = getWinningLine(nextBoard);
  const winner = winLine ? winLine.winner : null;
  const nextPlayer = otherPlayer(player);

  // Determine draw: no winner and the next player has zero legal moves.
  let isDraw = false;
  if (winner === null) {
    if (state.mode === 'classic') {
      isDraw = nextBoard.every((c) => c !== null);
    } else if (state.mode === 'infinity') {
      isDraw = nextBoard.every((c) => c !== null);
    } else {
      // Nesting: check if nextPlayer has any legal placement left.
      const nr = nextReserves[nextPlayer];
      let hasAny = false;
      for (let i = 0; i < 9 && !hasAny; i++) {
        const top = nextBoard[i];
        const minSize = top ? top.size + 1 : 1;
        for (let s = minSize; s <= 3; s++) {
          if (nr[s] > 0) {
            hasAny = true;
            break;
          }
        }
      }
      isDraw = !hasAny;
    }
  }

  const moveRecord = Object.freeze({
    player,
    cell,
    size,
    id: piece.id,
    expiredCell,
    gobbled,
  });

  const nextState = freezeState({
    mode: state.mode,
    stacks: nextStacks,
    queues: nextQueues,
    reserves: nextReserves,
    currentPlayer: nextPlayer,
    winner,
    winLine,
    isDraw,
    moveCount: state.moveCount + 1,
    lastMove: moveRecord,
    nextPieceId: state.nextPieceId + 1,
  });

  return {
    state: nextState,
    meta: Object.freeze({
      move: Object.freeze({ player, cell, size, id: piece.id }),
      expiredCell,
      expiredPiece,
      gobbled,
      winner,
      winLine: nextState.winLine,
      isDraw,
      illegal: false,
    }),
  };
}

/**
 * Internal helper: returns true if `player` placing on `cell` (already verified legal)
 * immediately creates a 3-in-a-row for `player`, accounting for Infinity expiry.
 */
function wouldPlacementWin(state, player, cell) {
  const expiring = state.mode === 'infinity' && state.queues[player].length >= INFINITY_MAX_PIECES
    ? state.queues[player][0]
    : -1;

  for (let i = 0; i < WIN_LINES.length; i++) {
    const [a, b, c] = WIN_LINES[i];
    if (a !== cell && b !== cell && c !== cell) continue;

    let match = true;
    const line = WIN_LINES[i];
    for (let k = 0; k < 3; k++) {
      const idx = line[k];
      if (idx === cell) continue;
      if (idx === expiring) {
        match = false;
        break;
      }
      const occupant = state.board[idx];
      if (!occupant || occupant.player !== player) {
        match = false;
        break;
      }
    }
    if (match) return true;
  }
  return false;
}

/**
 * Returns cells where `player` can immediately win right now (`kind: 'win'`)
 * or where the opponent has an immediate winning threat (`kind: 'block'`),
 * accounting for Infinity expiring cells and Nesting piece sizes.
 *
 * Each cell appears at most once; `'win'` takes priority over `'block'`.
 *
 * @returns {Array<{ cell: number, forPlayer: 1|2, kind: 'win'|'block' }>}
 */
export function getThreatCells(state, player = state?.currentPlayer) {
  if (!state || isGameOver(state) || !isValidPlayer(player)) {
    return [];
  }

  const opp = otherPlayer(player);
  const winCellSet = new Set();
  const blockCellSet = new Set();

  // 1. Cells where `player` can legally play right now and win immediately.
  const myMoves = getLegalMoves(state, player);
  for (let i = 0; i < myMoves.length; i++) {
    const { cell } = myMoves[i];
    if (winCellSet.has(cell)) continue;
    if (wouldPlacementWin(state, player, cell)) {
      winCellSet.add(cell);
    }
  }

  // 2. Cells where `opp` can legally play (with current board & reserves/expiry) and win immediately.
  const oppMoves = getLegalMoves(state, opp);
  for (let i = 0; i < oppMoves.length; i++) {
    const { cell } = oppMoves[i];
    if (winCellSet.has(cell) || blockCellSet.has(cell)) continue;
    if (wouldPlacementWin(state, opp, cell)) {
      blockCellSet.add(cell);
    }
  }

  const result = [];
  const sortedWins = [...winCellSet].sort((a, b) => a - b);
  for (const cell of sortedWins) {
    result.push({ cell, forPlayer: player, kind: 'win' });
  }
  const sortedBlocks = [...blockCellSet].sort((a, b) => a - b);
  for (const cell of sortedBlocks) {
    result.push({ cell, forPlayer: opp, kind: 'block' });
  }
  return result;
}
