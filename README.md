# Ripple Arrows

A clean, tactile, portrait-first puzzle game built with React, TypeScript, Tailwind CSS, and SVG—structured so it can be wrapped with Capacitor for Android.

## Gameplay Rules

- **Tangled Arrows**: Each arrow is a continuous rounded line spanning **2 to 8 grid cells** with horizontal and vertical segments and 90° turns. Arrows never share a cell and are packed densely (at least **75%** of the board filled).
- **Selecting & Escaping**: Tap anywhere on an arrow to try to release it. An arrow can escape only if every cell in a straight line from its **arrowhead** to the board edge is empty.
- **Snake-Follow Exit**: Free arrows slide out head-first, with the body tracing its own path around every bend off the board.
- **Blocked Arrows**: If another arrow blocks its exit path, the arrow bumps forward toward the blocker, flashes red with a dashed blocker indicator, and nothing changes.
- **Orange Arrow Twist** (introduced in Level 4 of the showcase / planned from Level 6 in the full campaign):
  - Orange arrows have a hollow ring marker at their tail end.
  - Whenever an arrow occupying any orthogonally adjacent cell (up, down, left, or right—not diagonal) escapes, each touching remaining orange arrow **swaps its head and tail once per escape**, animated smoothly along its path.
- **No Self-Crossing**: No arrow's exit line may cross its own body (checked from **both ends** for orange arrows).
- **Win & Stuck States**: Clear every arrow to win. If no remaining arrow has a clear path out, a **Stuck** dialog offers **Undo** and **Restart**.

## Features Included

- **5 Solver-Verified Showcase Levels** (5×5 to 7×7, 89.8%–100% fill):
  1. **First Escape** (5×5) — 92.0% fill, 6 arrows, 0 orange
  2. **Tangled Turns** (5×5) — 100.0% fill, 5 arrows, 0 orange
  3. **Tight Knot** (6×6) — 97.2% fill, 7 arrows, 0 orange
  4. **Orange Flip** (6×6) — 91.7% fill, 7 arrows, 2 orange (includes dead-end trap)
  5. **Crossed Currents** (7×7) — 89.8% fill, 9 arrows, 4 orange (includes dead-end trap)
- **Date-Seeded Daily Puzzle**: Deterministically generated from the current `YYYY-MM-DD` date so every player gets the same verified puzzle.
- **Memoized DFS Solver & Smart Hints**: Uses a `bigint` bitmask of removed arrows to represent states (exploiting commutativity of orange arrow head/tail swaps). The **Hint** button highlights a move leading to a solution—or warns you and highlights **Undo** if the current state is unsolvable.
- **Unlimited Undo & Restart**: Reversing a move cleanly re-swaps any affected orange arrows with animated arrowhead travel.
- **Star Rating System**:
  - 3 stars: 0 undos
  - 2 stars: 1–3 undos
  - 1 star: 4+ undos
- **Zoom & Pan**: Pinch-to-zoom, mouse wheel zoom, single-finger drag panning, double-tap reset, and compact `−` / `%` / `+` controls for larger grids (6×6+).
- **Procedural Offline Audio**: Synthesized Web Audio sound effects (escape slide, orange flip cue, blocked bump, undo, hint, stuck, victory) with a persistent mute toggle. No external audio files required.
- **Local Progress Saving**: Stars, completion status, and mute preference persist in `localStorage` via an isolated storage module (`src/game/storage.ts`) ready to swap for `@capacitor/preferences`.
- **Original Artwork & Accessibility**: Crisp inline SVG rounded lines, directional arrowheads, shape cues for orange tails (hollow ring), generous invisible tap targets, safe-area padding for notched mobile displays, and `prefers-reduced-motion` support.

## Project Structure

- `src/game/types.ts` — Core TypeScript interfaces for arrows, levels, solver output, and saved progress
- `src/game/engine.ts` — Pure game rules, precomputed `bigint` ray-blocker and adjacency tables, orange flip logic, and strict level validator
- `src/game/solver.ts` — Memoized depth-first search solver and level analyzer
- `src/game/generator.ts` — Deterministic tangled-arrow level generator (5×5 to 10×10) and date-seeded Daily Puzzle builder
- `src/game/levels.ts` — The 5 baked, verified showcase levels
- `src/game/polyline.ts` — Pure-math Manhattan polyline sampling, slicing, and rounded-corner SVG path builder
- `src/game/audio.ts` — Offline Web Audio sound synthesizer
- `src/game/storage.ts` — Isolated `localStorage` persistence wrapper
- `src/components/TangledBoard.tsx` — SVG board renderer, snake-escape and orange-flip animations, blocked bump feedback, and zoom/pan controls
- `src/components/GameScreen.tsx` — Portrait HUD, level/daily selector, Stuck and Level Complete overlays, and thumb-zone controls

## Development

```bash
npm install
npm run dev
npm run build
```

## Planned Next Steps

- Full campaign expansion up to 10×10 grids (with orange arrows starting at Level 6)
- Dedicated Home, Level Select, and Level Complete screens
- Offline PWA manifest and service worker
- Capacitor Android packaging
