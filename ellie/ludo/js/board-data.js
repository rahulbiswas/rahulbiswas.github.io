/**
 * Pure ES Module: Classic 15×15 Ludo Board Geometry in 1500×1500 SVG Space
 * for Ellie's Bengali Kawaii Ludo (লুডো).
 *
 * Grid convention:
 * - Grid cells are [row, col] with row: 0..14 (top -> bottom) and col: 0..14 (left -> right).
 * - Each cell is 100×100 SVG units: center = { x: col * 100 + 50, y: row * 100 + 50 }.
 * - 4 Corners in clockwise order:
 *     red    (Bottom-Left,  rows 9..14, cols 0..5)  -> start (13, 6) [idx 0]
 *     green  (Top-Left,     rows 0..5,  cols 0..5)  -> start (6, 1)  [idx 13]
 *     blue   (Top-Right,    rows 0..5,  cols 9..14) -> start (1, 8)  [idx 26]
 *     yellow (Bottom-Right, rows 9..14, cols 9..14) -> start (8, 13) [idx 39]
 * - Per-token step space:
 *     -1     : Home Yard nest slot (YARD_SLOTS[player][tokenIndex])
 *     0..50  : 51 outer track steps via stepToTrackIndex(player, step) -> 0..51
 *     51..55 : 5 colored Home Column squares (HOME_COLUMNS[player][step - 51])
 *     56     : Center Home finish triangle slot (HOME_FINISH_SLOTS[player][tokenIndex])
 */

export const GRID_DIM = 15;
export const CELL_SIZE = 100;
export const SVG_SIZE = 1500;
export const TRACK_LENGTH = 52;
export const TOKENS_PER_PLAYER = 4;

export const YARD_STEP = -1;
export const MAX_OUTER_STEP = 50;
export const HOME_STEP = 56;

export const PLAYER_ORDER = Object.freeze(['red', 'green', 'blue', 'yellow']);

export const START_INDEX = Object.freeze({
  red: 0,
  green: 13,
  blue: 26,
  yellow: 39,
});

export const HOME_ENTRY_INDEX = Object.freeze({
  red: 50,
  green: 11,
  blue: 24,
  yellow: 37,
});

/**
 * Exact 52-square clockwise outer track as frozen [row, col] tuples.
 * Index 0 is Red's start (13, 6); index 51 is (14, 6), wrapping cleanly back to 0.
 */
export const OUTER_TRACK = Object.freeze([
  // 0..4: up left side of bottom arm (0 = Red start)
  Object.freeze([13, 6]),
  Object.freeze([12, 6]),
  Object.freeze([11, 6]),
  Object.freeze([10, 6]),
  Object.freeze([9, 6]),
  // 5..10: left along bottom of left arm (8 = safe star (8,2))
  Object.freeze([8, 5]),
  Object.freeze([8, 4]),
  Object.freeze([8, 3]),
  Object.freeze([8, 2]),
  Object.freeze([8, 1]),
  Object.freeze([8, 0]),
  // 11: left tip — Green home entry mouth
  Object.freeze([7, 0]),
  // 12..17: right along top of left arm (13 = Green start)
  Object.freeze([6, 0]),
  Object.freeze([6, 1]),
  Object.freeze([6, 2]),
  Object.freeze([6, 3]),
  Object.freeze([6, 4]),
  Object.freeze([6, 5]),
  // 18..23: up left side of top arm (21 = safe star (2,6))
  Object.freeze([5, 6]),
  Object.freeze([4, 6]),
  Object.freeze([3, 6]),
  Object.freeze([2, 6]),
  Object.freeze([1, 6]),
  Object.freeze([0, 6]),
  // 24: top tip — Blue home entry mouth
  Object.freeze([0, 7]),
  // 25..30: down right side of top arm (26 = Blue start)
  Object.freeze([0, 8]),
  Object.freeze([1, 8]),
  Object.freeze([2, 8]),
  Object.freeze([3, 8]),
  Object.freeze([4, 8]),
  Object.freeze([5, 8]),
  // 31..36: right along top of right arm (34 = safe star (6,12))
  Object.freeze([6, 9]),
  Object.freeze([6, 10]),
  Object.freeze([6, 11]),
  Object.freeze([6, 12]),
  Object.freeze([6, 13]),
  Object.freeze([6, 14]),
  // 37: right tip — Yellow home entry mouth
  Object.freeze([7, 14]),
  // 38..43: left along bottom of right arm (39 = Yellow start)
  Object.freeze([8, 14]),
  Object.freeze([8, 13]),
  Object.freeze([8, 12]),
  Object.freeze([8, 11]),
  Object.freeze([8, 10]),
  Object.freeze([8, 9]),
  // 44..49: down right side of bottom arm (47 = safe star (12,8))
  Object.freeze([9, 8]),
  Object.freeze([10, 8]),
  Object.freeze([11, 8]),
  Object.freeze([12, 8]),
  Object.freeze([13, 8]),
  Object.freeze([14, 8]),
  // 50: bottom tip — Red home entry mouth
  Object.freeze([14, 7]),
  // 51: connects back to 0 = (13, 6)
  Object.freeze([14, 6]),
]);

/**
 * 5-square colored Home Columns leading from each player's home entry mouth
 * cleanly up to the edge of the 3×3 Center Home box (rows 6..8, cols 6..8).
 * Corresponds to steps 51..55.
 */
export const HOME_COLUMNS = Object.freeze({
  red: Object.freeze([
    Object.freeze([13, 7]),
    Object.freeze([12, 7]),
    Object.freeze([11, 7]),
    Object.freeze([10, 7]),
    Object.freeze([9, 7]),
  ]),
  green: Object.freeze([
    Object.freeze([7, 1]),
    Object.freeze([7, 2]),
    Object.freeze([7, 3]),
    Object.freeze([7, 4]),
    Object.freeze([7, 5]),
  ]),
  blue: Object.freeze([
    Object.freeze([1, 7]),
    Object.freeze([2, 7]),
    Object.freeze([3, 7]),
    Object.freeze([4, 7]),
    Object.freeze([5, 7]),
  ]),
  yellow: Object.freeze([
    Object.freeze([7, 13]),
    Object.freeze([7, 12]),
    Object.freeze([7, 11]),
    Object.freeze([7, 10]),
    Object.freeze([7, 9]),
  ]),
});

/**
 * Classic 8 safe outer-track indices (4 colored start squares + 4 mid-arm stars).
 */
export const STAR_ONLY_INDICES = Object.freeze([8, 21, 34, 47]);
export const SAFE_TRACK_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

/**
 * Four neatly spaced { x, y } nest coordinates in 1500×1500 SVG space
 * inside each 6×6 corner Home Yard (center ± 100 in each 600×600 yard).
 */
export const YARD_SLOTS = Object.freeze({
  red: Object.freeze([
    Object.freeze({ x: 200, y: 1100 }),
    Object.freeze({ x: 400, y: 1100 }),
    Object.freeze({ x: 200, y: 1300 }),
    Object.freeze({ x: 400, y: 1300 }),
  ]),
  green: Object.freeze([
    Object.freeze({ x: 200, y: 200 }),
    Object.freeze({ x: 400, y: 200 }),
    Object.freeze({ x: 200, y: 400 }),
    Object.freeze({ x: 400, y: 400 }),
  ]),
  blue: Object.freeze([
    Object.freeze({ x: 1100, y: 200 }),
    Object.freeze({ x: 1300, y: 200 }),
    Object.freeze({ x: 1100, y: 400 }),
    Object.freeze({ x: 1300, y: 400 }),
  ]),
  yellow: Object.freeze([
    Object.freeze({ x: 1100, y: 1100 }),
    Object.freeze({ x: 1300, y: 1100 }),
    Object.freeze({ x: 1100, y: 1300 }),
    Object.freeze({ x: 1300, y: 1300 }),
  ]),
});

/**
 * Four 4-fold symmetric { x, y } finish slots inside each player's own
 * Center Home triangle (600..900 × 600..900, center (750, 750)), arranged in
 * a neat 1-front + 3-back fan leaving clear room for the central lotus crown.
 */
export const HOME_FINISH_SLOTS = Object.freeze({
  red: Object.freeze([
    Object.freeze({ x: 750, y: 814 }),
    Object.freeze({ x: 686, y: 866 }),
    Object.freeze({ x: 750, y: 868 }),
    Object.freeze({ x: 814, y: 866 }),
  ]),
  green: Object.freeze([
    Object.freeze({ x: 686, y: 750 }),
    Object.freeze({ x: 634, y: 686 }),
    Object.freeze({ x: 632, y: 750 }),
    Object.freeze({ x: 634, y: 814 }),
  ]),
  blue: Object.freeze([
    Object.freeze({ x: 750, y: 686 }),
    Object.freeze({ x: 686, y: 634 }),
    Object.freeze({ x: 750, y: 632 }),
    Object.freeze({ x: 814, y: 634 }),
  ]),
  yellow: Object.freeze([
    Object.freeze({ x: 814, y: 750 }),
    Object.freeze({ x: 866, y: 686 }),
    Object.freeze({ x: 868, y: 750 }),
    Object.freeze({ x: 866, y: 814 }),
  ]),
});

function assertValidPlayer(playerId) {
  if (!Object.prototype.hasOwnProperty.call(START_INDEX, playerId)) {
    throw new RangeError(
      `Invalid playerId "${String(playerId)}". Expected one of ${PLAYER_ORDER.join(', ')}.`,
    );
  }
}

/**
 * Converts a 15×15 grid cell (row: 0..14, col: 0..14) into its exact center
 * in 1500×1500 SVG coordinate space.
 *
 * @param {number} row
 * @param {number} col
 * @returns {{ x: number, y: number }}
 */
export function cellToCoords(row, col) {
  if (
    !Number.isInteger(row) || row < 0 || row >= GRID_DIM ||
    !Number.isInteger(col) || col < 0 || col >= GRID_DIM
  ) {
    throw new RangeError(
      `Invalid grid cell (${row}, ${col}). Expected integers in 0..${GRID_DIM - 1}.`,
    );
  }
  return {
    x: col * CELL_SIZE + CELL_SIZE / 2,
    y: row * CELL_SIZE + CELL_SIZE / 2,
  };
}

/**
 * Returns true if the given outer-track index (0..51) is one of the 8 safe squares.
 *
 * @param {number | null | undefined} trackIndex
 * @returns {boolean}
 */
export function isSafeTrackIndex(trackIndex) {
  return Number.isInteger(trackIndex) && SAFE_TRACK_INDICES.has(trackIndex);
}

/**
 * Maps a player's per-token step into the shared 52-square outer track index (0..51).
 * Returns `null` when the token is in the Yard (`-1`), inside its private Home Column
 * (`51..55`), or already finished at Center Home (`56`).
 *
 * @param {'red' | 'green' | 'blue' | 'yellow'} playerId
 * @param {number} step
 * @returns {number | null}
 */
export function stepToTrackIndex(playerId, step) {
  assertValidPlayer(playerId);
  if (!Number.isInteger(step) || step < 0 || step > MAX_OUTER_STEP) {
    return null;
  }
  return (START_INDEX[playerId] + step) % TRACK_LENGTH;
}

/**
 * Returns the exact { x, y } center coordinate in 1500×1500 SVG space for a token.
 *
 * @param {'red' | 'green' | 'blue' | 'yellow'} playerId
 * @param {number} tokenIndex - Integer 0..3
 * @param {number} step - Integer -1..56
 * @returns {{ x: number, y: number }}
 */
export function tokenCoords(playerId, tokenIndex, step) {
  assertValidPlayer(playerId);
  if (!Number.isInteger(tokenIndex) || tokenIndex < 0 || tokenIndex >= TOKENS_PER_PLAYER) {
    throw new RangeError(
      `Invalid tokenIndex "${tokenIndex}". Expected integer in 0..${TOKENS_PER_PLAYER - 1}.`,
    );
  }
  if (!Number.isInteger(step) || step < YARD_STEP || step > HOME_STEP) {
    throw new RangeError(
      `Invalid step "${step}". Expected integer in ${YARD_STEP}..${HOME_STEP}.`,
    );
  }

  if (step === YARD_STEP) {
    const slot = YARD_SLOTS[playerId][tokenIndex];
    return { x: slot.x, y: slot.y };
  }

  if (step <= MAX_OUTER_STEP) {
    const trackIdx = stepToTrackIndex(playerId, step);
    const [row, col] = OUTER_TRACK[trackIdx];
    return cellToCoords(row, col);
  }

  if (step < HOME_STEP) {
    const [row, col] = HOME_COLUMNS[playerId][step - (MAX_OUTER_STEP + 1)];
    return cellToCoords(row, col);
  }

  const slot = HOME_FINISH_SLOTS[playerId][tokenIndex];
  return { x: slot.x, y: slot.y };
}
