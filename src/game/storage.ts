import type { LevelProgress, StoredProgress } from './types';

const STORAGE_KEY = 'ripple-arrows-tangled-v1';

const DEFAULT_PROGRESS: StoredProgress = {
  muted: false,
  levels: {},
};

/**
 * Simple localStorage persistence wrapper isolated in one module so it can
 * later be swapped with @capacitor/preferences with zero UI changes.
 */
export function loadProgress(): StoredProgress {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_PROGRESS, levels: {} };
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PROGRESS, levels: {} };
    const parsed = JSON.parse(raw) as Partial<StoredProgress>;
    return {
      muted: Boolean(parsed.muted),
      levels: parsed.levels && typeof parsed.levels === 'object' ? parsed.levels : {},
    };
  } catch {
    return { ...DEFAULT_PROGRESS, levels: {} };
  }
}

export function saveProgress(progress: StoredProgress): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota / privacy errors gracefully
  }
}

export function recordLevelCompletion(
  current: StoredProgress,
  key: string,
  stars: number,
  undosUsed: number
): StoredProgress {
  const existing: LevelProgress | undefined = current.levels[key];
  const updated: LevelProgress = {
    completed: true,
    bestStars: existing ? Math.max(existing.bestStars, stars) : stars,
    bestUndos: existing ? Math.min(existing.bestUndos, undosUsed) : undosUsed,
  };
  const next: StoredProgress = {
    ...current,
    levels: {
      ...current.levels,
      [key]: updated,
    },
  };
  saveProgress(next);
  return next;
}
