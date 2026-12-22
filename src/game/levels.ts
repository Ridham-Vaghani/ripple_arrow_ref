import type { LevelDef } from './types';

/**
 * Five solver-verified tangled arrow showcase levels.
 * Every level satisfies:
 *  - Continuous orthogonal arrows of length 2..8
 *  - Zero overlapping cells
 *  - Fill ratio >= 75% (actual range: 89.8% to 100.0%)
 *  - No arrow's exit line crosses its own body (either end for orange arrows)
 *  - Levels 1-3: standard arrows only (no orange twist)
 *  - Levels 4-5: orange arrows that swap head & tail when a neighbor escapes
 */
export const SHOWCASE_LEVELS: LevelDef[] = [
  {
    id: 1,
    size: 5,
    title: 'First Escape',
    cue: 'Tap an arrow with a clear path out.',
    arrows: [
      { id: 0, cells: [{ r: 0, c: 3 }, { r: 0, c: 4 }, { r: 1, c: 4 }, { r: 2, c: 4 }] },
      { id: 1, cells: [{ r: 1, c: 1 }, { r: 1, c: 0 }, { r: 2, c: 0 }, { r: 2, c: 1 }, { r: 2, c: 2 }, { r: 1, c: 2 }] },
      { id: 2, cells: [{ r: 3, c: 1 }, { r: 3, c: 2 }, { r: 4, c: 2 }, { r: 4, c: 3 }] },
      { id: 3, cells: [{ r: 3, c: 3 }, { r: 2, c: 3 }, { r: 1, c: 3 }] },
      { id: 4, cells: [{ r: 4, c: 1 }, { r: 4, c: 0 }, { r: 3, c: 0 }] },
      { id: 5, cells: [{ r: 0, c: 2 }, { r: 0, c: 1 }, { r: 0, c: 0 }] },
    ],
  },
  {
    id: 2,
    size: 5,
    title: 'Tangled Turns',
    cue: 'Blocked arrows bump and flash red.',
    arrows: [
      { id: 0, cells: [{ r: 4, c: 4 }, { r: 3, c: 4 }, { r: 2, c: 4 }, { r: 2, c: 3 }, { r: 1, c: 3 }, { r: 1, c: 2 }, { r: 0, c: 2 }] },
      { id: 1, cells: [{ r: 0, c: 1 }, { r: 0, c: 0 }, { r: 1, c: 0 }, { r: 1, c: 1 }, { r: 2, c: 1 }, { r: 2, c: 0 }, { r: 3, c: 0 }] },
      { id: 2, cells: [{ r: 2, c: 2 }, { r: 3, c: 2 }, { r: 3, c: 3 }, { r: 4, c: 3 }, { r: 4, c: 2 }] },
      { id: 3, cells: [{ r: 1, c: 4 }, { r: 0, c: 4 }, { r: 0, c: 3 }] },
      { id: 4, cells: [{ r: 3, c: 1 }, { r: 4, c: 1 }, { r: 4, c: 0 }] },
    ],
  },
  {
    id: 3,
    size: 6,
    title: 'Tight Knot',
    arrows: [
      { id: 0, cells: [{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 1, c: 1 }, { r: 1, c: 0 }, { r: 2, c: 0 }, { r: 2, c: 1 }, { r: 3, c: 1 }] },
      { id: 1, cells: [{ r: 0, c: 2 }, { r: 0, c: 3 }, { r: 1, c: 3 }, { r: 1, c: 4 }, { r: 0, c: 4 }, { r: 0, c: 5 }, { r: 1, c: 5 }] },
      { id: 2, cells: [{ r: 4, c: 0 }, { r: 4, c: 1 }, { r: 5, c: 1 }, { r: 5, c: 0 }] },
      { id: 3, cells: [{ r: 3, c: 2 }, { r: 3, c: 3 }, { r: 2, c: 3 }] },
      { id: 4, cells: [{ r: 5, c: 5 }, { r: 5, c: 4 }, { r: 4, c: 4 }, { r: 4, c: 5 }, { r: 3, c: 5 }, { r: 3, c: 4 }, { r: 2, c: 4 }, { r: 2, c: 5 }] },
      { id: 5, cells: [{ r: 4, c: 2 }, { r: 4, c: 3 }, { r: 5, c: 3 }, { r: 5, c: 2 }] },
      { id: 6, cells: [{ r: 1, c: 2 }, { r: 2, c: 2 }] },
    ],
  },
  {
    id: 4,
    size: 6,
    title: 'Orange Flip',
    cue: 'Orange arrows swap ends when a neighbor escapes.',
    arrows: [
      { id: 0, cells: [{ r: 0, c: 5 }, { r: 1, c: 5 }, { r: 1, c: 4 }, { r: 1, c: 3 }, { r: 2, c: 3 }] },
      { id: 1, cells: [{ r: 0, c: 2 }, { r: 0, c: 3 }, { r: 0, c: 4 }] },
      { id: 2, cells: [{ r: 3, c: 4 }, { r: 3, c: 3 }, { r: 4, c: 3 }, { r: 5, c: 3 }, { r: 5, c: 4 }], orange: true },
      { id: 3, cells: [{ r: 1, c: 1 }, { r: 1, c: 2 }, { r: 2, c: 2 }, { r: 3, c: 2 }] },
      { id: 4, cells: [{ r: 3, c: 1 }, { r: 2, c: 1 }, { r: 2, c: 0 }, { r: 1, c: 0 }, { r: 0, c: 0 }, { r: 0, c: 1 }], orange: true },
      { id: 5, cells: [{ r: 3, c: 0 }, { r: 4, c: 0 }, { r: 4, c: 1 }, { r: 5, c: 1 }, { r: 5, c: 0 }] },
      { id: 6, cells: [{ r: 4, c: 4 }, { r: 4, c: 5 }, { r: 3, c: 5 }, { r: 2, c: 5 }, { r: 2, c: 4 }] },
    ],
  },
  {
    id: 5,
    size: 7,
    title: 'Crossed Currents',
    arrows: [
      { id: 0, cells: [{ r: 2, c: 6 }, { r: 2, c: 5 }, { r: 1, c: 5 }, { r: 1, c: 6 }] },
      { id: 1, cells: [{ r: 6, c: 4 }, { r: 6, c: 5 }, { r: 5, c: 5 }, { r: 5, c: 6 }, { r: 4, c: 6 }, { r: 4, c: 5 }] },
      { id: 2, cells: [{ r: 0, c: 5 }, { r: 0, c: 4 }, { r: 1, c: 4 }, { r: 1, c: 3 }, { r: 0, c: 3 }] },
      { id: 3, cells: [{ r: 6, c: 0 }, { r: 5, c: 0 }, { r: 5, c: 1 }, { r: 5, c: 2 }, { r: 5, c: 3 }, { r: 5, c: 4 }, { r: 4, c: 4 }] },
      { id: 4, cells: [{ r: 0, c: 2 }, { r: 0, c: 1 }, { r: 1, c: 1 }, { r: 1, c: 2 }, { r: 2, c: 2 }] },
      { id: 5, cells: [{ r: 3, c: 3 }, { r: 4, c: 3 }, { r: 4, c: 2 }, { r: 3, c: 2 }, { r: 3, c: 1 }], orange: true },
      { id: 6, cells: [{ r: 6, c: 1 }, { r: 6, c: 2 }, { r: 6, c: 3 }], orange: true },
      { id: 7, cells: [{ r: 3, c: 4 }, { r: 3, c: 5 }, { r: 3, c: 6 }], orange: true },
      { id: 8, cells: [{ r: 0, c: 0 }, { r: 1, c: 0 }, { r: 2, c: 0 }, { r: 3, c: 0 }, { r: 4, c: 0 }, { r: 4, c: 1 }], orange: true },
    ],
  },
];
