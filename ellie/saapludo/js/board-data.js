/**
 * Pure ES Module: 10x10 Boustrophedon Board Geometry, Ladders, Snakes & Curve Samplers
 * for Ellie's Bengali Kawaii Saap Ludo (সাপ লুডো).
 *
 * Coordinate system:
 * - Squares 1..100 in classic zigzag (boustrophedon) order:
 *     row 9 (bottom):   1 (col 0) ->  10 (col 9)
 *     row 8:           11 (col 9) ->  20 (col 0)
 *     ...
 *     row 0 (top):    100 (col 0) <-  91 (col 9)
 * - SVG coordinate space: 1000 x 1000, cell size 100 x 100.
 *   Cell center = { x: col * 100 + 50, y: row * 100 + 50 }.
 */

export const BOARD_SIZE = 100;
export const GRID_DIM = 10;
export const CELL_SIZE = 100;
export const SVG_SIZE = 1000;

const BENGALI_DIGITS = Object.freeze(['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯']);

/**
 * Converts a square number (1..100) into zero-based grid coordinates { row: 0..9, col: 0..9 }.
 * row 9 is the bottom row (squares 1..10); row 0 is the top row (squares 91..100).
 *
 * @param {number} sq - Integer in 1..100
 * @returns {{ row: number, col: number }}
 */
export function squareToGrid(sq) {
  if (!Number.isInteger(sq) || sq < 1 || sq > BOARD_SIZE) {
    throw new RangeError(`Invalid square "${sq}". Expected integer 1..${BOARD_SIZE}.`);
  }
  const rowFromBottom = Math.floor((sq - 1) / GRID_DIM);
  const row = GRID_DIM - 1 - rowFromBottom;
  const offsetInRow = (sq - 1) % GRID_DIM;
  const col = rowFromBottom % 2 === 0 ? offsetInRow : GRID_DIM - 1 - offsetInRow;
  return { row, col };
}

/**
 * Inverse of `squareToGrid`: converts zero-based { row: 0..9, col: 0..9 } to square 1..100.
 *
 * @param {number} row - Integer in 0..9 (0 = top, 9 = bottom)
 * @param {number} col - Integer in 0..9 (0 = left, 9 = right)
 * @returns {number} Square number 1..100
 */
export function gridToSquare(row, col) {
  if (
    !Number.isInteger(row) || row < 0 || row >= GRID_DIM ||
    !Number.isInteger(col) || col < 0 || col >= GRID_DIM
  ) {
    throw new RangeError(`Invalid grid cell (${row}, ${col}). Expected integers 0..${GRID_DIM - 1}.`);
  }
  const rowFromBottom = GRID_DIM - 1 - row;
  const offsetInRow = rowFromBottom % 2 === 0 ? col : GRID_DIM - 1 - col;
  return rowFromBottom * GRID_DIM + offsetInRow + 1;
}

/**
 * Returns the exact cell center in 1000x1000 SVG space for square 1..100.
 *
 * @param {number} sq - Integer in 1..100
 * @returns {{ x: number, y: number }}
 */
export function squareToCoords(sq) {
  const { row, col } = squareToGrid(sq);
  return {
    x: col * CELL_SIZE + CELL_SIZE / 2,
    y: row * CELL_SIZE + CELL_SIZE / 2,
  };
}

/**
 * Converts ASCII digits 0-9 inside a number or string into Bengali numerals (০..৯).
 * Example: toBengaliDigits(100) -> '১০০', toBengaliDigits(1) -> '১'.
 *
 * @param {number | string} n
 * @returns {string}
 */
export function toBengaliDigits(n) {
  return String(n).replace(/[0-9]/g, (d) => BENGALI_DIGITS[Number(d)]);
}

/**
 * 7 handcrafted, spatially balanced bamboo ladders (Moi).
 * Guaranteed:
 * - All endpoints in 2..99, 100% distinct from every other ladder & snake endpoint.
 * - Zero crossings anywhere on the board (even against curved snake bodies).
 * - Minimum curve-to-curve clearance >= 80px across all 14 board features.
 * - Mix of early joy climbs, medium climbs, and 1 exciting central hero jump (27 -> 75).
 */
export const LADDERS = Object.freeze([
  Object.freeze({ id: 'l1', from: 2,  to: 21, color: '#E2A856' }), // BL early joy (+19)
  Object.freeze({ id: 'l2', from: 9,  to: 30, color: '#D99B4E' }), // BR early boost (+21)
  Object.freeze({ id: 'l3', from: 27, to: 75, color: '#E8B44F' }), // Center HERO big jump (+48)
  Object.freeze({ id: 'l4', from: 41, to: 62, color: '#D69A5C' }), // ML climb (+21)
  Object.freeze({ id: 'l5', from: 50, to: 69, color: '#E0A653' }), // MR climb (+19)
  Object.freeze({ id: 'l6', from: 57, to: 96, color: '#DBA052' }), // TL/Center tall climb (+39)
  Object.freeze({ id: 'l7', from: 71, to: 92, color: '#E5AE58' }), // TR sprint into 90s (+21)
]);

/**
 * 7 adorable smiling kawaii snakes (Saap).
 * - `colorIndex` cycles across 0..3 matching KAWAII_BENGAL.colors.snakeColors,
 *   assigned so no two neighboring snakes share a color.
 * - `bend` is the perpendicular cubic-Bezier control offset (in 1000x1000 SVG units),
 *   producing a plump, playful ±22..30px S-curve swing with zero crossings.
 * - Includes the classic Bengali Saap Ludo heartbreaker near 100: s7 (98 -> 79).
 */
export const SNAKES = Object.freeze([
  Object.freeze({ id: 's1', from: 36, to: 5,  colorIndex: 0, bend: 105 }), // BC playful 3-row drop (-31)
  Object.freeze({ id: 's2', from: 38, to: 18, colorIndex: 1, bend: -84 }), // BL-Center (-20)
  Object.freeze({ id: 's3', from: 48, to: 29, colorIndex: 2, bend: 78  }), // BR-Center (-19)
  Object.freeze({ id: 's4', from: 63, to: 43, colorIndex: 3, bend: 84  }), // ML (-20)
  Object.freeze({ id: 's5', from: 73, to: 53, colorIndex: 1, bend: -84 }), // MR-Upper (-20)
  Object.freeze({ id: 's6', from: 87, to: 67, colorIndex: 2, bend: 78  }), // TR-Center (-20)
  Object.freeze({ id: 's7', from: 98, to: 79, colorIndex: 0, bend: 88  }), // TL Classic Heartbreaker (-19)
]);

const LADDER_BY_ID = new Map(LADDERS.map((l) => [l.id, l]));
const SNAKE_BY_ID = new Map(SNAKES.map((s) => [s.id, s]));

const JUMP_BY_SQUARE = new Map([
  ...LADDERS.map((l) => [l.from, Object.freeze({ type: 'ladder', ...l })]),
  ...SNAKES.map((s) => [s.from, Object.freeze({ type: 'snake', ...s })]),
]);

/**
 * Looks up whether landing on `square` triggers a ladder or snake jump.
 *
 * @param {number} square
 * @returns {Readonly<{ type: 'ladder', id: string, from: number, to: number, color: string } | { type: 'snake', id: string, from: number, to: number, colorIndex: number, bend: number }> | null}
 */
export function getJumpAt(square) {
  return JUMP_BY_SQUARE.get(square) ?? null;
}

function clamp01(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t;
}

function fmt(n) {
  return Number(n.toFixed(2));
}

/**
 * Computes the deterministic cubic-Bezier S-curve for a snake (from head `from` to tail `to`).
 * Provides both ready-to-render SVG path data (`d`, `points`, `cp1`, `cp2`) and an exact
 * parametric sampler `sample(t) -> { x, y, angle }` so character slides match the snake 1:1.
 *
 * @param {string | { from: number, to: number, bend?: number }} snakeOrId
 * @returns {{
 *   head: { x: number, y: number },
 *   tail: { x: number, y: number },
 *   cp1: { x: number, y: number },
 *   cp2: { x: number, y: number },
 *   points: ReadonlyArray<Readonly<{ x: number, y: number }>>,
 *   d: string,
 *   length: number,
 *   sample: (t: number) => { x: number, y: number, angle: number }
 * }}
 */
export function getSnakeCurve(snakeOrId) {
  const snake = typeof snakeOrId === 'string' ? SNAKE_BY_ID.get(snakeOrId) : snakeOrId;
  if (!snake || !Number.isInteger(snake.from) || !Number.isInteger(snake.to)) {
    throw new TypeError(`Invalid snake reference: "${String(snakeOrId)}".`);
  }

  const head = Object.freeze(squareToCoords(snake.from));
  const tail = Object.freeze(squareToCoords(snake.to));
  const bend = typeof snake.bend === 'number' ? snake.bend : 84;

  const dx = tail.x - head.x;
  const dy = tail.y - head.y;
  const chord = Math.hypot(dx, dy) || 1;
  const nx = -dy / chord;
  const ny = dx / chord;

  const cp1 = Object.freeze({
    x: head.x + dx * 0.28 + nx * bend,
    y: head.y + dy * 0.28 + ny * bend,
  });
  const cp2 = Object.freeze({
    x: head.x + dx * 0.72 - nx * bend,
    y: head.y + dy * 0.72 - ny * bend,
  });

  const points = Object.freeze([head, cp1, cp2, tail]);
  const d = `M ${fmt(head.x)} ${fmt(head.y)} C ${fmt(cp1.x)} ${fmt(cp1.y)}, ${fmt(cp2.x)} ${fmt(cp2.y)}, ${fmt(tail.x)} ${fmt(tail.y)}`;

  function sample(rawT) {
    const t = clamp01(rawT);
    const u = 1 - t;
    const u2 = u * u;
    const t2 = t * t;

    const x = t === 0 ? head.x : t === 1 ? tail.x
      : u2 * u * head.x + 3 * u2 * t * cp1.x + 3 * u * t2 * cp2.x + t2 * t * tail.x;
    const y = t === 0 ? head.y : t === 1 ? tail.y
      : u2 * u * head.y + 3 * u2 * t * cp1.y + 3 * u * t2 * cp2.y + t2 * t * tail.y;

    const dxdt =
      3 * u2 * (cp1.x - head.x) +
      6 * u * t * (cp2.x - cp1.x) +
      3 * t2 * (tail.x - cp2.x);
    const dydt =
      3 * u2 * (cp1.y - head.y) +
      6 * u * t * (cp2.y - cp1.y) +
      3 * t2 * (tail.y - cp2.y);

    return { x, y, angle: Math.atan2(dydt, dxdt) };
  }

  // Approximate arc length via 32-step polyline integration.
  let length = 0;
  let prev = head;
  for (let i = 1; i <= 32; i++) {
    const cur = sample(i / 32);
    length += Math.hypot(cur.x - prev.x, cur.y - prev.y);
    prev = cur;
  }

  return Object.freeze({
    head,
    tail,
    cp1,
    cp2,
    points,
    d,
    length,
    sample,
  });
}

/**
 * Computes the straight climbing line and geometry helpers for a bamboo ladder
 * (from base `from` up to top `to`).
 *
 * @param {string | { from: number, to: number }} ladderOrId
 * @returns {{
 *   start: { x: number, y: number },
 *   end: { x: number, y: number },
 *   length: number,
 *   angle: number,
 *   normal: Readonly<{ x: number, y: number }>,
 *   sample: (t: number) => { x: number, y: number }
 * }}
 */
export function getLadderCurve(ladderOrId) {
  const ladder = typeof ladderOrId === 'string' ? LADDER_BY_ID.get(ladderOrId) : ladderOrId;
  if (!ladder || !Number.isInteger(ladder.from) || !Number.isInteger(ladder.to)) {
    throw new TypeError(`Invalid ladder reference: "${String(ladderOrId)}".`);
  }

  const start = Object.freeze(squareToCoords(ladder.from));
  const end = Object.freeze(squareToCoords(ladder.to));
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  const safeLen = length || 1;
  const angle = Math.atan2(dy, dx);
  const normal = Object.freeze({ x: -dy / safeLen, y: dx / safeLen });

  function sample(rawT) {
    const t = clamp01(rawT);
    if (t === 0) return { x: start.x, y: start.y };
    if (t === 1) return { x: end.x, y: end.y };
    return {
      x: start.x + dx * t,
      y: start.y + dy * t,
    };
  }

  return Object.freeze({
    start,
    end,
    length,
    angle,
    normal,
    sample,
  });
}
