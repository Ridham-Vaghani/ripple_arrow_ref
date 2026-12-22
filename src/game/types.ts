export interface GridPoint {
  r: number;
  c: number;
}

export interface ArrowDef {
  /** Zero-based index inside level.arrows. */
  id: number;
  /**
   * Ordered continuous orthogonal cells from initial TAIL (cells[0])
   * to initial HEAD (cells[cells.length - 1]).
   * Length is always 2..8.
   */
  cells: GridPoint[];
  /**
   * Orange twist arrow: whenever a touching orthogonal neighbor arrow escapes,
   * this arrow swaps its head and tail once.
   */
  orange?: boolean;
}

export interface LevelDef {
  id: number;
  size: number;
  title: string;
  cue?: string;
  arrows: ArrowDef[];
  /** True for the date-seeded daily puzzle. */
  isDaily?: boolean;
  /** Date string (YYYY-MM-DD) for daily puzzles. */
  dailyDate?: string;
}

export interface MoveResult {
  nextMask: bigint;
  /** Arrow IDs of remaining orange arrows that swapped head and tail on this escape. */
  flippedOrangeIds: number[];
  /** Current head point and exit unit vector of the escaping arrow. */
  head: GridPoint;
  exitDir: GridPoint;
  /** Whether the escaping arrow was reversed at the moment of exit. */
  wasReversed: boolean;
}

export interface SolverResult {
  solvable: boolean;
  /** Sequence of arrow IDs that clears the board from the queried state. */
  path: number[];
  statesVisited: number;
  truncated?: boolean;
}

export interface LevelAnalysis {
  id: number;
  size: number;
  arrowCount: number;
  filledCells: number;
  totalCells: number;
  fillRatio: number;
  orangeCount: number;
  solvable: boolean;
  legalFirstMoves: number[];
  winningFirstMoves: number[];
  losingFirstMoves: number[];
  deadEndStatesSampled: number;
  exampleSolution: number[];
}

export interface LevelProgress {
  completed: boolean;
  bestStars: number;
  bestUndos: number;
}

export interface StoredProgress {
  muted: boolean;
  levels: Record<string, LevelProgress>;
}
