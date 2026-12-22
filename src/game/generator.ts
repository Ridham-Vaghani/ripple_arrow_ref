import {
  doesRayCrossSelf,
  getLegalMoves,
  ORTHO_DIRS,
  pointKey,
  precomputeLevel,
  validateLevel,
} from './engine';
import { solveFromState } from './solver';
import type { ArrowDef, GridPoint, LevelDef } from './types';

export interface GeneratorOptions {
  id: number;
  size: number;
  title: string;
  cue?: string;
  seed: number;
  minFill?: number;
  minLen?: number;
  maxLen?: number;
  /** Probability of making a turn when extending an arrow (higher = curvier/more tangled). */
  turnBias?: number;
  /** Desired number of orange twist arrows (0 for levels 1..5). */
  orangeCount?: number;
  /** Maximum number of legal first moves (keeps puzzle tighter). */
  maxLegalFirst?: number;
  /** Maximum fraction of winning first moves (e.g. 0.65 ensures genuine traps). */
  requireLosingFirstMove?: boolean;
  /** Maximum generation attempts before falling back to best solvable candidate. */
  maxAttempts?: number;
  isDaily?: boolean;
  dailyDate?: string;
}

/** Deterministic PRNG (Mulberry32) so Daily Puzzles match for everyone. */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashDateSeed(dateStr: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < dateStr.length; i++) {
    h ^= dateStr.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

export function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shuffle<T>(arr: T[], rng: () => number): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
}

/**
 * Generates a tangled packing of continuous orthogonal arrows (length 2..8),
 * never sharing cells, and forbidding self-crossing rays (at both ends for orange).
 */
function packArrows(
  size: number,
  rng: () => number,
  minLen: number,
  maxLen: number,
  turnBias: number,
  targetFill: number
): ArrowDef[] {
  const occupied = new Uint8Array(size * size);
  const arrows: ArrowDef[] = [];
  const totalCells = size * size;
  let filled = 0;

  // Try growing arrows from randomized empty cells until we can't grow any more
  const allIndices = Array.from({ length: totalCells }, (_, i) => i);

  for (let pass = 0; pass < 3; pass++) {
    shuffle(allIndices, rng);
    for (const startIdx of allIndices) {
      if (occupied[startIdx]) continue;
      if (filled / totalCells >= 0.96) break;

      const sr = Math.floor(startIdx / size);
      const sc = startIdx % size;
      const desiredLen = minLen + Math.floor(rng() * (maxLen - minLen + 1));

      const path: GridPoint[] = [{ r: sr, c: sc }];
      const pathSet = new Set<number>([startIdx]);
      let prevDir: GridPoint | null = null;

      while (path.length < desiredLen) {
        const cur = path[path.length - 1];
        const candidates: Array<{ p: GridPoint; dir: GridPoint; isTurn: boolean }> = [];

        for (const d of ORTHO_DIRS) {
          const nr = cur.r + d.r;
          const nc = cur.c + d.c;
          if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
          const key = pointKey(nr, nc, size);
          if (occupied[key] || pathSet.has(key)) continue;
          const isTurn = prevDir !== null && (d.r !== prevDir.r || d.c !== prevDir.c);
          candidates.push({ p: { r: nr, c: nc }, dir: d, isTurn });
        }

        if (candidates.length === 0) break;

        // Bias toward 90° turns for nicely tangled, interlocking shapes
        const turns = candidates.filter((c) => c.isTurn);
        const straights = candidates.filter((c) => !c.isTurn);
        let chosen;
        if (turns.length > 0 && straights.length > 0) {
          const pool = rng() < turnBias ? turns : straights;
          chosen = pool[Math.floor(rng() * pool.length)];
        } else {
          chosen = candidates[Math.floor(rng() * candidates.length)];
        }

        path.push(chosen.p);
        pathSet.add(pointKey(chosen.p.r, chosen.p.c, size));
        prevDir = chosen.dir;
      }

      if (path.length < 2) continue;

      // Trim backward from the tip if the exit line crosses its own body
      let accepted: GridPoint[] | null = null;
      while (path.length >= 2) {
        const candidate: ArrowDef = { id: arrows.length, cells: [...path] };
        if (!doesRayCrossSelf(size, candidate, false)) {
          accepted = candidate.cells;
          break;
        }
        // Try reversing the path before giving up on a nice long curvy shape
        const reversedCells = [...path].reverse();
        const revCandidate: ArrowDef = { id: arrows.length, cells: reversedCells };
        if (!doesRayCrossSelf(size, revCandidate, false)) {
          accepted = reversedCells;
          break;
        }
        path.pop();
      }

      if (!accepted || accepted.length < 2) continue;

      // On first pass, avoid overly short stubs unless we need them to fill gaps
      if (pass === 0 && accepted.length < Math.min(minLen, 3)) continue;

      for (const p of accepted) {
        occupied[pointKey(p.r, p.c, size)] = 1;
      }
      arrows.push({ id: arrows.length, cells: accepted });
      filled += accepted.length;
    }
    if (filled / totalCells >= targetFill) break;
  }

  return arrows;
}

/**
 * Generates a single strictly validated, DFS-solver-verified level.
 */
export function generateVerifiedLevel(opts: GeneratorOptions): LevelDef {
  const {
    id,
    size,
    title,
    cue,
    seed,
    minFill = 0.78,
    minLen = 3,
    maxLen = 7,
    turnBias = 0.68,
    orangeCount = 0,
    maxLegalFirst,
    requireLosingFirstMove = false,
    maxAttempts = 180,
    isDaily,
    dailyDate,
  } = opts;

  const rng = createRng(seed);
  let fallback: LevelDef | null = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const arrows = packArrows(size, rng, minLen, maxLen, turnBias, minFill + 0.08);
    const totalFilled = arrows.reduce((acc, a) => acc + a.cells.length, 0);
    if (totalFilled / (size * size) < minFill) continue;

    // Assign orange arrows only among candidates where NEITHER end crosses self
    if (orangeCount > 0) {
      const eligibleIds = arrows
        .filter((a) => !doesRayCrossSelf(size, a, false) && !doesRayCrossSelf(size, a, true))
        .map((a) => a.id);
      if (eligibleIds.length < orangeCount) continue;
      shuffle(eligibleIds, rng);
      for (let i = 0; i < orangeCount; i++) {
        arrows[eligibleIds[i]].orange = true;
      }
    }

    const level: LevelDef = { id, size, title, cue, arrows, isDaily, dailyDate };
    const check = validateLevel(level);
    if (!check.valid) continue;

    const pre = precomputeLevel(level);
    const legalFirst = getLegalMoves(pre, 0n);
    if (legalFirst.length === 0) continue;
    if (maxLegalFirst !== undefined && legalFirst.length > maxLegalFirst) continue;

    const solved = solveFromState(pre, 0n, 35000);
    if (!solved.solvable) continue;

    // Save first valid solvable board as fallback
    if (!fallback) fallback = level;

    // Extra interestingness check: if we want losing openings, verify at least one
    if (requireLosingFirstMove && legalFirst.length >= 2) {
      let hasLosing = false;
      for (const m of legalFirst) {
        const sub = solveFromState(pre, 1n << BigInt(m), 18000);
        if (!sub.solvable && !sub.truncated) {
          hasLosing = true;
          break;
        }
      }
      if (!hasLosing) continue;
    }

    return level;
  }

  if (fallback) return fallback;
  throw new Error(`Could not generate verified ${size}x${size} level (seed=${seed})`);
}

/**
 * Generates the date-seeded Daily Puzzle (same for everyone on the same YYYY-MM-DD).
 */
export function generateDailyLevel(dateStr = getTodayDateString()): LevelDef {
  const seed = hashDateSeed(`ripple-arrows-daily:${dateStr}`);
  const dayNum = seed % 3; // rotates 6x6 or 7x7 with orange arrows
  const size = dayNum === 0 ? 7 : 6;
  const orangeCount = dayNum === 0 ? 3 : 2;
  return generateVerifiedLevel({
    id: 0,
    size,
    title: 'Daily Puzzle',
    cue: dateStr,
    seed,
    minFill: 0.78,
    minLen: 3,
    maxLen: size >= 7 ? 8 : 7,
    turnBias: 0.68,
    orangeCount,
    maxLegalFirst: size >= 7 ? 5 : 4,
    requireLosingFirstMove: true,
    maxAttempts: 240,
    isDaily: true,
    dailyDate: dateStr,
  });
}
