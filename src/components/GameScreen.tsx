import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Lightbulb,
  RefreshCw,
  RotateCcw,
  Star,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { soundEngine } from '../game/audio';
import {
  applyMove,
  calculateStars,
  getFirstBlockingCell,
  getHeadAndDir,
  getRemainingCount,
  isArrowReversed,
  isStuck,
  isWon,
  precomputeLevel,
} from '../game/engine';
import { generateDailyLevel, getTodayDateString } from '../game/generator';
import { solveFromState } from '../game/solver';
import { recordLevelCompletion, saveProgress } from '../game/storage';
import type { LevelDef, StoredProgress } from '../game/types';
import {
  buildEscapeAnimation,
  TangledBoard,
  type BlockedEffect,
  type EscapeAnimation,
  type FlipAnimation,
} from './TangledBoard';

interface HistoryEntry {
  removedMask: bigint;
  flippedOrangeIds: number[];
}

interface GameScreenProps {
  levels: LevelDef[];
  initialProgress: StoredProgress;
  onProgressChange: (next: StoredProgress) => void;
}

function progressKey(level: LevelDef): string {
  return level.isDaily && level.dailyDate
    ? `daily-${level.dailyDate}`
    : `level-${level.id}`;
}

export function GameScreen({ levels, initialProgress, onProgressChange }: GameScreenProps) {
  const [selectedKey, setSelectedKey] = useState<'daily' | number>(0);
  const [dailyLevel, setDailyLevel] = useState<LevelDef | null>(null);

  const level: LevelDef = useMemo(() => {
    if (selectedKey === 'daily' && dailyLevel) return dailyLevel;
    return levels[typeof selectedKey === 'number' ? selectedKey : 0];
  }, [selectedKey, dailyLevel, levels]);

  const pre = useMemo(() => precomputeLevel(level), [level]);

  const [removedMask, setRemovedMask] = useState<bigint>(0n);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [undosUsed, setUndosUsed] = useState(0);

  const [escapes, setEscapes] = useState<EscapeAnimation[]>([]);
  const [flips, setFlips] = useState<FlipAnimation[]>([]);
  const [blockedEffect, setBlockedEffect] = useState<BlockedEffect | null>(null);

  const [hintArrowId, setHintArrowId] = useState<number | null>(null);
  const [hintMessage, setHintMessage] = useState<string | null>(null);
  const [suggestUndo, setSuggestUndo] = useState(false);

  const [muted, setMuted] = useState(initialProgress.muted);
  const [progress, setProgress] = useState(initialProgress);

  const effectIdRef = useRef(1);
  const timersRef = useRef<number[]>([]);
  const wonRecordedRef = useRef(false);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  useEffect(() => {
    soundEngine.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const scheduleTimer = useCallback((fn: () => void, delayMs: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, delayMs);
    timersRef.current.push(id);
  }, []);

  const won = isWon(pre, removedMask);
  const stuck = !won && isStuck(pre, removedMask);
  const remaining = getRemainingCount(pre, removedMask);
  const currentStars = calculateStars(undosUsed);
  const fillPct = useMemo(() => {
    const filled = level.arrows.reduce((sum, a) => sum + a.cells.length, 0);
    return Math.round((filled / (level.size * level.size)) * 100);
  }, [level]);
  const orangeCount = useMemo(
    () => level.arrows.filter((a) => a.orange).length,
    [level]
  );

  const resetState = useCallback(() => {
    clearTimers();
    setRemovedMask(0n);
    setHistory([]);
    setUndosUsed(0);
    setEscapes([]);
    setFlips([]);
    setBlockedEffect(null);
    setHintArrowId(null);
    setHintMessage(null);
    setSuggestUndo(false);
    wonRecordedRef.current = false;
  }, [clearTimers]);

  const selectLevel = useCallback(
    (index: number) => {
      setSelectedKey(index);
      resetState();
    },
    [resetState]
  );

  const selectDaily = useCallback(() => {
    const today = getTodayDateString();
    const generated =
      dailyLevel && dailyLevel.dailyDate === today
        ? dailyLevel
        : generateDailyLevel(today);
    setDailyLevel(generated);
    setSelectedKey('daily');
    resetState();
  }, [dailyLevel, resetState]);

  const handleRestart = useCallback(() => {
    if (removedMask === 0n && undosUsed === 0 && !won) return;
    soundEngine.playUndo();
    resetState();
  }, [removedMask, undosUsed, won, resetState]);

  const handleToggleMute = useCallback(() => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    soundEngine.setMuted(nextMuted);
    const updated: StoredProgress = { ...progress, muted: nextMuted };
    setProgress(updated);
    saveProgress(updated);
    onProgressChange(updated);
  }, [muted, progress, onProgressChange]);

  const triggerFlips = useCallback(
    (arrowIds: number[], oldMask: bigint, nextMask: bigint) => {
      if (arrowIds.length === 0) return;
      const startTime = performance.now();
      const duration = 360;
      const newFlips: FlipAnimation[] = arrowIds.map((arrowId) => ({
        id: effectIdRef.current++,
        arrowId,
        fromReversed: isArrowReversed(pre, oldMask, arrowId),
        toReversed: isArrowReversed(pre, nextMask, arrowId),
        startTime,
        duration,
      }));
      const flipIds = new Set(newFlips.map((f) => f.id));
      setFlips((prev) => [
        ...prev.filter((f) => !arrowIds.includes(f.arrowId)),
        ...newFlips,
      ]);
      scheduleTimer(() => {
        setFlips((prev) => prev.filter((f) => !flipIds.has(f.id)));
      }, duration + 40);
    },
    [pre, scheduleTimer]
  );

  const handleArrowTap = useCallback(
    (arrowId: number) => {
      if (won || stuck) return;

      const result = applyMove(pre, removedMask, arrowId);

      if (!result) {
        const blocker = getFirstBlockingCell(pre, removedMask, arrowId);
        if (!blocker) return;
        const arrow = pre.arrows[arrowId];
        const reversed = isArrowReversed(pre, removedMask, arrowId);
        const { head, dir } = getHeadAndDir(arrow, reversed);
        const id = effectIdRef.current++;

        soundEngine.playBlocked();
        setBlockedEffect({
          id,
          arrowId,
          head,
          dir,
          blockerCell: blocker.cell,
        });
        scheduleTimer(() => {
          setBlockedEffect((prev) => (prev && prev.id === id ? null : prev));
        }, 420);
        return;
      }

      // Clear active hint & blocked flash
      setHintArrowId(null);
      setHintMessage(null);
      setSuggestUndo(false);
      setBlockedEffect(null);

      // Launch smooth snake-follow escape animation
      const esc = buildEscapeAnimation(
        effectIdRef.current++,
        pre.arrows[arrowId],
        result.wasReversed,
        pre.size,
        performance.now()
      );
      setEscapes((prev) => [...prev, esc]);
      scheduleTimer(() => {
        setEscapes((prev) => prev.filter((e) => e.id !== esc.id));
      }, esc.duration + 60);

      // Update state & record undo entry
      const oldMask = removedMask;
      setHistory((prev) => [
        ...prev,
        { removedMask: oldMask, flippedOrangeIds: result.flippedOrangeIds },
      ]);
      setRemovedMask(result.nextMask);

      // Animate every touching orange arrow swapping head and tail
      if (result.flippedOrangeIds.length > 0) {
        triggerFlips(result.flippedOrangeIds, oldMask, result.nextMask);
      }

      const remainingAfter = getRemainingCount(pre, result.nextMask);
      soundEngine.playEscape(remainingAfter);
      soundEngine.playOrangeFlip(result.flippedOrangeIds.length);

      if (isWon(pre, result.nextMask)) {
        if (!wonRecordedRef.current) {
          wonRecordedRef.current = true;
          const earned = calculateStars(undosUsed);
          const updated = recordLevelCompletion(
            progress,
            progressKey(level),
            earned,
            undosUsed
          );
          setProgress(updated);
          onProgressChange(updated);
        }
        scheduleTimer(() => soundEngine.playWin(), 280);
      } else if (isStuck(pre, result.nextMask)) {
        scheduleTimer(() => soundEngine.playStuck(), 300);
      }
    },
    [
      won,
      stuck,
      pre,
      removedMask,
      undosUsed,
      progress,
      level,
      onProgressChange,
      scheduleTimer,
      triggerFlips,
    ]
  );

  const handleUndo = useCallback(() => {
    if (history.length === 0) return;
    const prevEntry = history[history.length - 1];
    soundEngine.playUndo();

    if (prevEntry.flippedOrangeIds.length > 0) {
      triggerFlips(prevEntry.flippedOrangeIds, removedMask, prevEntry.removedMask);
    }

    setHistory((prev) => prev.slice(0, -1));
    setRemovedMask(prevEntry.removedMask);
    setUndosUsed((count) => count + 1);
    setBlockedEffect(null);
    setHintArrowId(null);
    setHintMessage(null);
    setSuggestUndo(false);
  }, [history, removedMask, triggerFlips]);

  const handleHint = useCallback(() => {
    if (won) return;
    soundEngine.playHint();
    const solved = solveFromState(pre, removedMask, 80000);
    if (solved.solvable && solved.path.length > 0) {
      setHintArrowId(solved.path[0]);
      setSuggestUndo(false);
      setHintMessage('Tap the highlighted arrow.');
    } else if (!solved.truncated) {
      setHintArrowId(null);
      setSuggestUndo(true);
      setHintMessage('No solution from here. Tap Undo.');
    } else {
      setHintArrowId(null);
      setHintMessage('Still searching — try Undo or another move.');
    }
  }, [won, pre, removedMask]);

  const handleNextLevel = useCallback(() => {
    if (selectedKey === 'daily') {
      selectLevel(0);
      return;
    }
    selectLevel((selectedKey + 1) % levels.length);
  }, [selectedKey, levels.length, selectLevel]);

  const todayKey = `daily-${getTodayDateString()}`;
  const completedCount = levels.filter(
    (lvl) => progress.levels[`level-${lvl.id}`]?.completed
  ).length;

  return (
    <div className="relative min-h-[100dvh] w-full flex flex-col justify-between overflow-x-hidden">
      {/* Clean bright ambient background */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden z-0 bg-[radial-gradient(circle_at_50%_14%,#FFFFFF_0%,#F1F6F9_58%,#E5EEF3_100%)]"
      />

      {/* Portrait-first ergonomic shell */}
      <div className="relative z-10 w-full max-w-[468px] mx-auto min-h-[100dvh] flex flex-col px-5 pt-safe pb-safe">
        {/* Top bar */}
        <header className="flex items-center justify-between gap-4 h-12 shrink-0">
          <div className="flex items-baseline gap-2.5 min-w-0">
            <h1
              className="text-xl font-bold tracking-tight text-[#0F354C] whitespace-nowrap shrink-0"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Ripple Arrows
            </h1>
            <span className="text-xs font-medium text-[#527084] tabular-nums whitespace-nowrap shrink-0">
              {completedCount}/{levels.length} cleared
            </span>
          </div>

          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#0F354C] bg-white/85 hover:bg-white shadow-[0_1px_4px_rgba(15,53,76,0.08)] active:scale-95 transition-[transform,background-color] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
          >
            {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>
        </header>

        {/* Compact level switcher (Levels 1-5 + Daily) */}
        <nav aria-label="Levels" className="mt-2 grid grid-cols-6 gap-1.5 shrink-0">
          {levels.map((lvl, idx) => {
            const active = selectedKey === idx;
            const info = progress.levels[`level-${lvl.id}`];
            const hasOrange = lvl.arrows.some((a) => a.orange);
            return (
              <button
                key={lvl.id}
                type="button"
                onClick={() => selectLevel(idx)}
                className={`h-11 rounded-xl flex flex-col items-center justify-center cursor-pointer transition-[transform,background-color,box-shadow] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${
                  active
                    ? hasOrange
                      ? 'bg-[#EA580C] text-white shadow-[0_4px_10px_-3px_rgba(234,88,12,0.45)]'
                      : 'bg-[#0F354C] text-white shadow-[0_4px_10px_-3px_rgba(15,53,76,0.42)]'
                    : 'bg-white/80 text-[#0F354C] hover:bg-white shadow-[0_1px_3px_rgba(15,53,76,0.07)]'
                }`}
              >
                <span className="text-sm font-semibold leading-none tabular-nums">
                  {lvl.id}
                </span>
                <span className="flex items-center gap-[1px] mt-1 h-2" aria-hidden="true">
                  {[1, 2, 3].map((s) => (
                    <Star
                      key={s}
                      className={`w-2 h-2 ${
                        info && info.bestStars >= s
                          ? 'fill-amber-300 text-amber-300'
                          : active
                            ? 'text-white/30'
                            : hasOrange
                              ? 'text-[#FDBA74]'
                              : 'text-[#C2D2DC]'
                      }`}
                    />
                  ))}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={selectDaily}
            className={`h-11 rounded-xl flex flex-col items-center justify-center cursor-pointer transition-[transform,background-color,box-shadow] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${
              selectedKey === 'daily'
                ? 'bg-[#0D9488] text-white shadow-[0_4px_10px_-3px_rgba(13,148,136,0.45)]'
                : 'bg-white/80 text-[#0F354C] hover:bg-white shadow-[0_1px_3px_rgba(15,53,76,0.07)]'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span className="text-[10px] font-semibold leading-none mt-0.5">
              {progress.levels[todayKey]?.completed ? 'Done' : 'Daily'}
            </span>
          </button>
        </nav>

        {/* Level heading & clean unboxed metadata */}
        <section className="mt-4 mb-2.5 text-center shrink-0">
          <div className="flex items-center justify-center gap-2 text-xs font-medium text-[#527084] tabular-nums">
            <span>{level.isDaily ? 'Daily' : `Level ${level.id}`}</span>
            <span aria-hidden="true">·</span>
            <span>
              {level.size}×{level.size}
            </span>
            <span aria-hidden="true">·</span>
            <span>{fillPct}% fill</span>
            {orangeCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#C2410C] font-semibold">
                  {orangeCount} orange
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-0.5" aria-label={`${currentStars} stars`}>
              {[1, 2, 3].map((s) => (
                <Star
                  key={s}
                  className={`w-3.5 h-3.5 ${
                    s <= currentStars
                      ? 'fill-amber-400 text-amber-400'
                      : 'text-[#C4D4DE]'
                  }`}
                />
              ))}
            </span>
          </div>

          <h2
            className="mt-1 text-2xl font-bold text-[#0F354C] tracking-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {level.title}
          </h2>

          <p
            className={`mt-0.5 min-h-[20px] text-sm transition-colors duration-200 ${
              suggestUndo
                ? 'font-semibold text-rose-700'
                : hintMessage
                  ? 'font-semibold text-amber-700'
                  : 'text-[#49697D]'
            }`}
          >
            {hintMessage ??
              level.cue ??
              `${remaining} ${remaining === 1 ? 'arrow' : 'arrows'} left`}
          </p>
        </section>

        {/* Center Board Zone */}
        <main className="flex-1 flex flex-col items-center justify-center py-1">
          <div className="relative w-full">
            <TangledBoard
              pre={pre}
              removedMask={removedMask}
              escapes={escapes}
              flips={flips}
              blockedEffect={blockedEffect}
              hintArrowId={hintArrowId}
              disabled={won || stuck}
              onArrowTap={handleArrowTap}
            />

            {/* Stuck Overlay */}
            {stuck && (
              <div
                role="alertdialog"
                aria-labelledby="stuck-title"
                className="absolute inset-0 z-40 flex items-center justify-center p-4"
              >
                <div className="w-full max-w-[280px] rounded-[24px] bg-white/95 backdrop-blur-sm p-6 text-center shadow-[0_20px_50px_-14px_rgba(15,53,76,0.28)] animate-pop-in">
                  <h3
                    id="stuck-title"
                    className="text-2xl font-bold text-[#0F354C]"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    Stuck
                  </h3>
                  <p className="mt-1.5 text-sm text-[#4B6B7F]">
                    No arrow has a clear exit from here.
                  </p>
                  <div className="mt-5 flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleUndo}
                      disabled={history.length === 0}
                      className="flex-1 h-12 rounded-xl bg-[#0D9488] hover:bg-[#0B7F75] text-white font-semibold text-sm flex items-center justify-center gap-1.5 shadow-[0_4px_0_0_#0A6B63] active:translate-y-[2px] active:shadow-[0_2px_0_0_#0A6B63] transition-[transform,box-shadow,background-color] cursor-pointer disabled:opacity-40"
                    >
                      <Undo2 className="w-4 h-4" />
                      Undo
                    </button>
                    <button
                      type="button"
                      onClick={handleRestart}
                      className="flex-1 h-12 rounded-xl bg-[#E8F0F4] hover:bg-[#DCE7EE] text-[#0F354C] font-semibold text-sm flex items-center justify-center gap-1.5 shadow-[0_4px_0_0_#C7D6E1] active:translate-y-[2px] active:shadow-[0_2px_0_0_#C7D6E1] transition-[transform,box-shadow,background-color] cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      Restart
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Level Complete Overlay */}
            {won && (
              <div
                role="dialog"
                aria-labelledby="win-title"
                className="absolute inset-0 z-40 flex items-center justify-center p-4"
              >
                <div className="w-full max-w-[300px] rounded-[26px] bg-white/97 backdrop-blur-sm p-6 text-center shadow-[0_22px_54px_-14px_rgba(15,53,76,0.28)] animate-pop-in">
                  <div className="flex items-center justify-center gap-2 mb-3">
                    {[1, 2, 3].map((s) => {
                      const filled = s <= currentStars;
                      return (
                        <Star
                          key={s}
                          className={`w-10 h-10 animate-star-bounce ${
                            filled
                              ? 'fill-amber-400 text-amber-400 drop-shadow-[0_3px_6px_rgba(245,158,11,0.3)]'
                              : 'fill-[#E6EFF3] text-[#C7D6E1]'
                          }`}
                          style={{ animationDelay: `${s * 90}ms` }}
                        />
                      );
                    })}
                  </div>

                  <h3
                    id="win-title"
                    className="text-2xl font-bold text-[#0F354C]"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    Board Cleared
                  </h3>
                  <p className="mt-1 text-sm text-[#4B6B7F] tabular-nums">
                    {level.isDaily ? 'Daily Puzzle' : `Level ${level.id}`} · {undosUsed}{' '}
                    {undosUsed === 1 ? 'undo' : 'undos'}
                  </p>

                  <div className="mt-5 flex flex-col gap-2.5">
                    <button
                      type="button"
                      onClick={handleNextLevel}
                      className="w-full h-12 rounded-xl bg-[#0D9488] hover:bg-[#0B7F75] text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-[0_4px_0_0_#0A6B63] active:translate-y-[2px] active:shadow-[0_2px_0_0_#0A6B63] transition-[transform,box-shadow,background-color] cursor-pointer whitespace-nowrap"
                    >
                      {typeof selectedKey === 'number' && selectedKey < levels.length - 1 ? (
                        <>
                          Next Level
                          <ArrowRight className="w-4 h-4" />
                        </>
                      ) : (
                        <>
                          Play Level 1
                          <RefreshCw className="w-4 h-4" />
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleRestart}
                      className="w-full h-11 rounded-xl bg-[#EEF4F7] hover:bg-[#E1EBF0] text-[#0F354C] font-semibold text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-4 h-4" />
                      Replay
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </main>

        {/* Bottom Thumb-Zone Actions */}
        <footer className="pt-2 shrink-0">
          <div className="grid grid-cols-3 gap-3">
            <button
              type="button"
              onClick={handleUndo}
              disabled={history.length === 0 || won}
              className={`h-[54px] rounded-2xl font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer transition-[transform,box-shadow,background-color,color] active:translate-y-[2px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:opacity-40 disabled:cursor-not-allowed disabled:active:translate-y-0 whitespace-nowrap ${
                suggestUndo
                  ? 'bg-rose-600 text-white shadow-[0_4px_0_0_#9F1239] animate-hint-ring'
                  : 'bg-white text-[#0F354C] shadow-[0_4px_0_0_#C7D6E1,0_6px_14px_-6px_rgba(15,53,76,0.14)] hover:bg-[#F7FBFD]'
              }`}
            >
              <Undo2 className="w-4 h-4 shrink-0" />
              <span>Undo</span>
            </button>

            <button
              type="button"
              onClick={handleHint}
              disabled={won}
              className="h-[54px] rounded-2xl bg-white hover:bg-[#F7FBFD] text-[#0F354C] font-semibold text-sm flex items-center justify-center gap-2 shadow-[0_4px_0_0_#C7D6E1,0_6px_14px_-6px_rgba(15,53,76,0.14)] active:translate-y-[2px] active:shadow-[0_2px_0_0_#C7D6E1] cursor-pointer transition-[transform,box-shadow,background-color] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 disabled:opacity-40 disabled:cursor-not-allowed disabled:active:translate-y-0 whitespace-nowrap"
            >
              <Lightbulb className="w-4 h-4 text-amber-500 shrink-0" />
              <span>Hint</span>
            </button>

            <button
              type="button"
              onClick={handleRestart}
              disabled={removedMask === 0n && undosUsed === 0 && !won}
              className="h-[54px] rounded-2xl bg-white hover:bg-[#F7FBFD] text-[#0F354C] font-semibold text-sm flex items-center justify-center gap-2 shadow-[0_4px_0_0_#C7D6E1,0_6px_14px_-6px_rgba(15,53,76,0.14)] active:translate-y-[2px] active:shadow-[0_2px_0_0_#C7D6E1] cursor-pointer transition-[transform,box-shadow,background-color] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:opacity-40 disabled:cursor-not-allowed disabled:active:translate-y-0 whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4 shrink-0" />
              <span>Restart</span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
