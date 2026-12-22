import {
  addRemoved,
  getLegalMoves,
  isRemoved,
  precomputeLevel,
  type PrecomputedLevel,
} from './engine';
import type { LevelAnalysis, LevelDef, SolverResult } from './types';

/**
 * Depth-first search solver with memoization of dead-end states.
 * The set of removed arrows (`removedMask: bigint`) completely describes a state
 * because orange arrow head/tail swaps are mod-2 toggles (commutative).
 */
export function solveFromState(
  pre: PrecomputedLevel,
  startMask: bigint,
  maxStates = 120000
): SolverResult {
  if (startMask === pre.allRemovedMask) {
    return { solvable: true, path: [], statesVisited: 1 };
  }

  const deadStates = new Set<bigint>();
  const path: number[] = [];
  let statesVisited = 0;
  let truncated = false;

  // Quick heuristic: explore non-orange removals last? No — prefer moves that
  // do not flip orange arrows? Actually try moves that immediately unblock
  // fewer deadlocks: simply sort by how many remaining arrows touch this one (more unlocks!).
  const moveOrderBonus = new Int16Array(pre.totalArrows);

  function dfs(mask: bigint): boolean {
    if (mask === pre.allRemovedMask) return true;
    if (deadStates.has(mask)) return false;

    if (statesVisited >= maxStates) {
      truncated = true;
      return false;
    }
    statesVisited++;

    const moves = getLegalMoves(pre, mask);
    if (moves.length === 0) {
      deadStates.add(mask);
      return false;
    }

    // Prioritize arrows whose removal clears the ray of currently blocked arrows
    if (moves.length > 1) {
      const active = pre.allRemovedMask ^ mask;
      for (let i = 0; i < moves.length; i++) {
        const id = moves[i];
        let score = 0;
        const nextActive = active ^ (1n << BigInt(id));
        for (let j = 0; j < pre.totalArrows; j++) {
          if (j === id || isRemoved(mask, j)) continue;
          // Small boost for clearing orthogonal neighbors of standard arrows
          if ((pre.forwardRayBlockers[j] & (1n << BigInt(id))) !== 0n) score += 2;
          if (pre.arrows[j].orange && (pre.reverseRayBlockers[j] & (1n << BigInt(id))) !== 0n) {
            score += 1;
          }
        }
        // Slight preference when nextActive leaves zero blockers? Already handled in next call
        void nextActive;
        moveOrderBonus[id] = score;
      }
      moves.sort((a, b) => moveOrderBonus[b] - moveOrderBonus[a]);
    }

    for (let i = 0; i < moves.length; i++) {
      const move = moves[i];
      const nextMask = addRemoved(mask, move);
      path.push(move);
      if (dfs(nextMask)) {
        return true;
      }
      path.pop();
      if (truncated) return false;
    }

    deadStates.add(mask);
    return false;
  }

  const solvable = dfs(startMask);
  return {
    solvable,
    path: solvable ? path : [],
    statesVisited,
    truncated,
  };
}

export function solveLevel(level: LevelDef, maxStates = 120000): SolverResult {
  const pre = precomputeLevel(level);
  return solveFromState(pre, 0n, maxStates);
}

/**
 * Analyzes a level's opening moves, fill ratio, orange arrow count, and
 * solvability (sampling dead ends cleanly without hanging on large grids).
 */
export function analyzeLevel(level: LevelDef, maxStatesPerMove = 40000): LevelAnalysis {
  const pre = precomputeLevel(level);
  const legalFirstMoves = getLegalMoves(pre, 0n);
  const winningFirstMoves: number[] = [];
  const losingFirstMoves: number[] = [];
  let exampleSolution: number[] = [];
  let deadEndStatesSampled = 0;

  for (const move of legalFirstMoves) {
    const res = solveFromState(pre, addRemoved(0n, move), maxStatesPerMove);
    if (res.solvable) {
      winningFirstMoves.push(move);
      if (exampleSolution.length === 0) {
        exampleSolution = [move, ...res.path];
      }
    } else if (!res.truncated) {
      losingFirstMoves.push(move);
      deadEndStatesSampled += Math.min(res.statesVisited, 50);
    }
  }

  const filledCells = level.arrows.reduce((acc, a) => acc + a.cells.length, 0);
  const totalCells = level.size * level.size;
  const orangeCount = level.arrows.filter((a) => a.orange).length;

  return {
    id: level.id,
    size: level.size,
    arrowCount: level.arrows.length,
    filledCells,
    totalCells,
    fillRatio: filledCells / totalCells,
    orangeCount,
    solvable: winningFirstMoves.length > 0,
    legalFirstMoves,
    winningFirstMoves,
    losingFirstMoves,
    deadEndStatesSampled,
    exampleSolution,
  };
}
