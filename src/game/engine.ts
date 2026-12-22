import type { ArrowDef, GridPoint, LevelDef, MoveResult } from './types';

export const ORTHO_DIRS: ReadonlyArray<GridPoint> = [
  { r: -1, c: 0 },
  { r: 0, c: 1 },
  { r: 1, c: 0 },
  { r: 0, c: -1 },
];

export interface PrecomputedLevel {
  size: number;
  arrows: ArrowDef[];
  totalArrows: number;
  allRemovedMask: bigint;
  /** Bitmask of cell index -> arrow ID (-1 if empty initially). */
  cellOwner: Int16Array;
  /** Bitmask of arrows whose body occupies each ray cell when checking exit from non-reversed head. */
  forwardRayBlockers: bigint[];
  /** Bitmask of arrows whose body occupies each ray cell when checking exit from reversed head (tail end). */
  reverseRayBlockers: bigint[];
  /** For each arrow i, bitmask of all arrows j != i that orthogonally touch arrow i. */
  touchingMask: bigint[];
  /** Bitmask of all orange arrows. */
  orangeMask: bigint;
  /** For each arrow i, array of IDs of orange arrows touching i. */
  touchingOrangeIds: number[][];
}

export function pointKey(r: number, c: number, size: number): number {
  return r * size + c;
}

export function arrowBit(id: number): bigint {
  return 1n << BigInt(id);
}

export function isRemoved(removedMask: bigint, id: number): boolean {
  return (removedMask & (1n << BigInt(id))) !== 0n;
}

export function addRemoved(removedMask: bigint, id: number): bigint {
  return removedMask | (1n << BigInt(id));
}

export function popcountBigInt(v: bigint): number {
  let count = 0;
  let x = v;
  while (x > 0n) {
    x &= x - 1n;
    count++;
  }
  return count;
}

/**
 * Returns the unit direction vector pointing outward from the end of an arrow.
 * reversed = false -> head is cells[len - 1]
 * reversed = true  -> head is cells[0]
 */
export function getHeadAndDir(
  arrow: ArrowDef,
  reversed: boolean
): { head: GridPoint; dir: GridPoint } {
  const len = arrow.cells.length;
  if (!reversed) {
    const head = arrow.cells[len - 1];
    const prev = arrow.cells[len - 2];
    return {
      head,
      dir: { r: head.r - prev.r, c: head.c - prev.c },
    };
  }
  const head = arrow.cells[0];
  const next = arrow.cells[1];
  return {
    head,
    dir: { r: head.r - next.r, c: head.c - next.c },
  };
}

/**
 * Straight ray cells strictly from the given end toward the board edge.
 */
export function getRayCells(size: number, head: GridPoint, dir: GridPoint): GridPoint[] {
  const cells: GridPoint[] = [];
  let r = head.r + dir.r;
  let c = head.c + dir.c;
  while (r >= 0 && r < size && c >= 0 && c < size) {
    cells.push({ r, c });
    r += dir.r;
    c += dir.c;
  }
  return cells;
}

/**
 * Checks whether an arrow's ray from the specified end crosses its own body.
 */
export function doesRayCrossSelf(size: number, arrow: ArrowDef, reversed: boolean): boolean {
  const { head, dir } = getHeadAndDir(arrow, reversed);
  const body = new Set<number>(arrow.cells.map((p) => pointKey(p.r, p.c, size)));
  const ray = getRayCells(size, head, dir);
  for (const p of ray) {
    if (body.has(pointKey(p.r, p.c, size))) {
      return true;
    }
  }
  return false;
}

/**
 * Precomputes fast bitmask lookup tables for a level so both the UI and DFS
 * solver execute in microseconds even on 10x10 boards.
 */
export function precomputeLevel(level: LevelDef): PrecomputedLevel {
  const { size, arrows } = level;
  const totalArrows = arrows.length;
  const allRemovedMask = (1n << BigInt(totalArrows)) - 1n;
  const cellOwner = new Int16Array(size * size).fill(-1);

  for (const arrow of arrows) {
    for (const p of arrow.cells) {
      cellOwner[pointKey(p.r, p.c, size)] = arrow.id;
    }
  }

  const forwardRayBlockers: bigint[] = new Array(totalArrows).fill(0n);
  const reverseRayBlockers: bigint[] = new Array(totalArrows).fill(0n);
  const touchingMask: bigint[] = new Array(totalArrows).fill(0n);
  const touchingOrangeIds: number[][] = new Array(totalArrows);
  let orangeMask = 0n;

  for (const arrow of arrows) {
    if (arrow.orange) {
      orangeMask |= arrowBit(arrow.id);
    }

    // Ray blockers (excluding self; self-crossing is forbidden by level validator)
    const fwd = getHeadAndDir(arrow, false);
    for (const p of getRayCells(size, fwd.head, fwd.dir)) {
      const owner = cellOwner[pointKey(p.r, p.c, size)];
      if (owner >= 0 && owner !== arrow.id) {
        forwardRayBlockers[arrow.id] |= arrowBit(owner);
      }
    }

    const rev = getHeadAndDir(arrow, true);
    for (const p of getRayCells(size, rev.head, rev.dir)) {
      const owner = cellOwner[pointKey(p.r, p.c, size)];
      if (owner >= 0 && owner !== arrow.id) {
        reverseRayBlockers[arrow.id] |= arrowBit(owner);
      }
    }

    // Orthogonal adjacency between distinct arrows (any touching cell pair -> bit set once)
    let touch = 0n;
    for (const p of arrow.cells) {
      for (const d of ORTHO_DIRS) {
        const nr = p.r + d.r;
        const nc = p.c + d.c;
        if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
        const owner = cellOwner[pointKey(nr, nc, size)];
        if (owner >= 0 && owner !== arrow.id) {
          touch |= arrowBit(owner);
        }
      }
    }
    touchingMask[arrow.id] = touch;
  }

  for (let i = 0; i < totalArrows; i++) {
    const list: number[] = [];
    const masked = touchingMask[i] & orangeMask;
    for (let j = 0; j < totalArrows; j++) {
      if ((masked & arrowBit(j)) !== 0n) {
        list.push(j);
      }
    }
    touchingOrangeIds[i] = list;
  }

  return {
    size,
    arrows,
    totalArrows,
    allRemovedMask,
    cellOwner,
    forwardRayBlockers,
    reverseRayBlockers,
    touchingMask,
    orangeMask,
    touchingOrangeIds,
  };
}

/**
 * Because swapping head and tail is an involution (toggle mod 2), it commutes.
 * Thus an orange arrow is reversed iff an ODD number of distinct touching
 * neighbor arrows have been removed.
 * The set of removed arrows (`removedMask`) completely describes every state!
 */
export function isArrowReversed(
  pre: PrecomputedLevel,
  removedMask: bigint,
  arrowId: number
): boolean {
  const arrow = pre.arrows[arrowId];
  if (!arrow.orange) return false;
  const removedNeighbors = pre.touchingMask[arrowId] & removedMask;
  return (popcountBigInt(removedNeighbors) & 1) === 1;
}

/**
 * Checks whether an arrow's straight line from its current head to the board
 * edge is completely clear of remaining arrows.
 */
export function isArrowFree(
  pre: PrecomputedLevel,
  removedMask: bigint,
  arrowId: number
): boolean {
  if (isRemoved(removedMask, arrowId)) return false;
  const reversed = isArrowReversed(pre, removedMask, arrowId);
  const blockers = reversed
    ? pre.reverseRayBlockers[arrowId]
    : pre.forwardRayBlockers[arrowId];
  const activeMask = pre.allRemovedMask ^ removedMask;
  return (blockers & activeMask) === 0n;
}

/**
 * Returns the first blocking cell (nearest to the arrow's head) if blocked,
 * or null if the path to the edge is completely clear.
 */
export function getFirstBlockingCell(
  pre: PrecomputedLevel,
  removedMask: bigint,
  arrowId: number
): { cell: GridPoint; blockerArrowId: number } | null {
  if (isRemoved(removedMask, arrowId)) return null;
  const arrow = pre.arrows[arrowId];
  const reversed = isArrowReversed(pre, removedMask, arrowId);
  const { head, dir } = getHeadAndDir(arrow, reversed);
  const ray = getRayCells(pre.size, head, dir);
  for (const p of ray) {
    const owner = pre.cellOwner[pointKey(p.r, p.c, pre.size)];
    if (owner >= 0 && owner !== arrowId && !isRemoved(removedMask, owner)) {
      return { cell: p, blockerArrowId: owner };
    }
  }
  return null;
}

export function getLegalMoves(pre: PrecomputedLevel, removedMask: bigint): number[] {
  const moves: number[] = [];
  for (let i = 0; i < pre.totalArrows; i++) {
    if (isArrowFree(pre, removedMask, i)) {
      moves.push(i);
    }
  }
  return moves;
}

export function getRemainingCount(pre: PrecomputedLevel, removedMask: bigint): number {
  return pre.totalArrows - popcountBigInt(removedMask);
}

export function isWon(pre: PrecomputedLevel, removedMask: bigint): boolean {
  return removedMask === pre.allRemovedMask;
}

export function isStuck(pre: PrecomputedLevel, removedMask: bigint): boolean {
  if (isWon(pre, removedMask)) return false;
  return getLegalMoves(pre, removedMask).length === 0;
}

/**
 * Applies escaping `arrowId` if legal; returns the new mask and which
 * remaining orange arrows swapped head and tail (each at most once per escape).
 */
export function applyMove(
  pre: PrecomputedLevel,
  removedMask: bigint,
  arrowId: number
): MoveResult | null {
  if (!isArrowFree(pre, removedMask, arrowId)) return null;
  const arrow = pre.arrows[arrowId];
  const wasReversed = isArrowReversed(pre, removedMask, arrowId);
  const { head, dir } = getHeadAndDir(arrow, wasReversed);
  const nextMask = addRemoved(removedMask, arrowId);

  const flippedOrangeIds: number[] = [];
  for (const orangeId of pre.touchingOrangeIds[arrowId]) {
    if (!isRemoved(nextMask, orangeId)) {
      flippedOrangeIds.push(orangeId);
    }
  }

  return {
    nextMask,
    flippedOrangeIds,
    head,
    exitDir: dir,
    wasReversed,
  };
}

export function getOrderedPoints(arrow: ArrowDef, reversed: boolean): GridPoint[] {
  return reversed ? [...arrow.cells].reverse() : arrow.cells;
}

export function calculateStars(undosUsed: number): number {
  if (undosUsed <= 0) return 3;
  if (undosUsed <= 3) return 2;
  return 1;
}

/**
 * Strict validator for all structural level rules.
 */
export function validateLevel(level: LevelDef): {
  valid: boolean;
  errors: string[];
  fillRatio: number;
} {
  const errors: string[] = [];
  const { size, arrows } = level;
  const used = new Set<number>();
  let filled = 0;

  arrows.forEach((arrow, idx) => {
    if (arrow.id !== idx) {
      errors.push(`Arrow index mismatch at ${idx} (id=${arrow.id})`);
    }
    if (arrow.cells.length < 2 || arrow.cells.length > 8) {
      errors.push(`Arrow ${arrow.id} length ${arrow.cells.length} out of range 2..8`);
    }
    for (let i = 0; i < arrow.cells.length; i++) {
      const p = arrow.cells[i];
      if (p.r < 0 || p.r >= size || p.c < 0 || p.c >= size) {
        errors.push(`Arrow ${arrow.id} cell (${p.r},${p.c}) out of bounds`);
      }
      const key = pointKey(p.r, p.c, size);
      if (used.has(key)) {
        errors.push(`Overlapping cell (${p.r},${p.c}) at arrow ${arrow.id}`);
      }
      used.add(key);
      filled++;

      if (i > 0) {
        const prev = arrow.cells[i - 1];
        const dist = Math.abs(p.r - prev.r) + Math.abs(p.c - prev.c);
        if (dist !== 1) {
          errors.push(`Arrow ${arrow.id} segment not orthogonally adjacent at step ${i}`);
        }
      }
    }

    if (doesRayCrossSelf(size, arrow, false)) {
      errors.push(`Arrow ${arrow.id} forward exit crosses its own body`);
    }
    if (arrow.orange && doesRayCrossSelf(size, arrow, true)) {
      errors.push(`Orange arrow ${arrow.id} reverse exit crosses its own body`);
    }
  });

  const fillRatio = filled / (size * size);
  if (fillRatio < 0.75) {
    errors.push(`Fill ratio ${(fillRatio * 100).toFixed(1)}% is below 75%`);
  }

  return { valid: errors.length === 0, errors, fillRatio };
}
