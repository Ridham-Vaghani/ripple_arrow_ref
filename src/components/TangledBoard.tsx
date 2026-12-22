import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { Minus, Plus, Maximize2 } from 'lucide-react';
import {
  getHeadAndDir,
  getOrderedPoints,
  isArrowReversed,
  isRemoved,
  type PrecomputedLevel,
} from '../game/engine';
import {
  buildPolyline,
  CELL_SIZE,
  gridToSvg,
  lerpAngleDeg,
  pointsToRoundedPathD,
  samplePolyline,
  slicePolyline,
  type Polyline,
} from '../game/polyline';
import type { ArrowDef, GridPoint } from '../game/types';

export interface EscapeAnimation {
  id: number;
  arrow: ArrowDef;
  wasReversed: boolean;
  startTime: number;
  duration: number;
  polyline: Polyline;
  bodyLen: number;
  exitTravel: number;
  color: string;
}

export interface FlipAnimation {
  id: number;
  arrowId: number;
  fromReversed: boolean;
  toReversed: boolean;
  startTime: number;
  duration: number;
}

export interface BlockedEffect {
  id: number;
  arrowId: number;
  head: GridPoint;
  dir: GridPoint;
  blockerCell: GridPoint;
}

interface TangledBoardProps {
  pre: PrecomputedLevel;
  removedMask: bigint;
  escapes: EscapeAnimation[];
  flips: FlipAnimation[];
  blockedEffect: BlockedEffect | null;
  hintArrowId: number | null;
  disabled?: boolean;
  onArrowTap: (arrowId: number) => void;
}

const STANDARD_PALETTE = [
  '#123B52',
  '#0D5C63',
  '#1F4E75',
  '#16535E',
  '#224760',
  '#0E6B74',
];

const ORANGE_COLOR = '#EA580C';
const ORANGE_FLASH_COLOR = '#FB923C';
const RED_BLOCKED_COLOR = '#E11D48';

export function getArrowColor(arrow: ArrowDef): string {
  if (arrow.orange) return ORANGE_COLOR;
  return STANDARD_PALETTE[arrow.id % STANDARD_PALETTE.length];
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeInCubic(t: number): number {
  return t * t * t;
}

function ArrowHeadGlyph({
  x,
  y,
  angleDeg,
  color,
  scale = 1,
}: {
  x: number;
  y: number;
  angleDeg: number;
  color: string;
  scale?: number;
}) {
  return (
    <g transform={`translate(${x.toFixed(1)}, ${y.toFixed(1)}) rotate(${angleDeg.toFixed(1)}) scale(${scale})`}>
      <path
        d="M 22 0 L -15 -19 L -7 0 L -15 19 Z"
        fill={color}
        stroke={color}
        strokeWidth={4}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </g>
  );
}

/**
 * Helper to create a snake-escape extended polyline leading straight off the board.
 */
export function buildEscapeAnimation(
  id: number,
  arrow: ArrowDef,
  wasReversed: boolean,
  size: number,
  startTime: number
): EscapeAnimation {
  const ordered = getOrderedPoints(arrow, wasReversed);
  const bodyPts = ordered.map(gridToSvg);
  const bodyPoly = buildPolyline(bodyPts);
  const { head, dir } = getHeadAndDir(arrow, wasReversed);

  const headSvg = gridToSvg(head);
  const distToEdge =
    dir.c > 0
      ? size * CELL_SIZE - headSvg.x
      : dir.c < 0
        ? headSvg.x
        : dir.r > 0
          ? size * CELL_SIZE - headSvg.y
          : headSvg.y;

  const extraMargin = CELL_SIZE * 2.2;
  const exitTravel = bodyPoly.totalLen + distToEdge + extraMargin;
  const farTip = {
    x: headSvg.x + dir.c * (exitTravel + 80),
    y: headSvg.y + dir.r * (exitTravel + 80),
  };
  const extended = buildPolyline([...bodyPts, farTip]);

  return {
    id,
    arrow,
    wasReversed,
    startTime,
    duration: Math.min(540, 340 + arrow.cells.length * 26),
    polyline: extended,
    bodyLen: bodyPoly.totalLen,
    exitTravel,
    color: getArrowColor(arrow),
  };
}

export function TangledBoard({
  pre,
  removedMask,
  escapes,
  flips,
  blockedEffect,
  hintArrowId,
  disabled = false,
  onArrowTap,
}: TangledBoardProps) {
  const { size, arrows } = pre;
  const boardUnits = size * CELL_SIZE;
  const pad = 42;
  const viewBox = `${-pad} ${-pad} ${boardUnits + pad * 2} ${boardUnits + pad * 2}`;

  // Animation ticker driving 60fps snake escapes and orange arrowhead travel
  const [, setAnimTick] = useState(0);
  const hasActiveAnims = escapes.length > 0 || flips.length > 0;

  useEffect(() => {
    if (!hasActiveAnims) return;
    let rafId = 0;
    const loop = () => {
      setAnimTick((n) => (n + 1) % 100000);
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [hasActiveAnims]);

  // Zoom & Pan state (touch pinch + drag + mouse wheel + compact buttons)
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragStateRef = useRef<{
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
    moved: boolean;
    pinchStartDist: number;
    pinchStartZoom: number;
    pendingArrowId: number | null;
  }>({
    startX: 0,
    startY: 0,
    startPanX: 0,
    startPanY: 0,
    moved: false,
    pinchStartDist: 0,
    pinchStartZoom: 1,
    pendingArrowId: null,
  });
  const lastTapEmptyRef = useRef(0);

  // Reset zoom/pan when board size or level changes
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [pre]);

  const clampPan = useCallback((x: number, y: number, scale: number) => {
    if (scale <= 1.01) return { x: 0, y: 0 };
    const box = containerRef.current?.getBoundingClientRect();
    const maxOffset = ((box?.width ?? 360) * (scale - 1)) * 0.56;
    return {
      x: Math.max(-maxOffset, Math.min(maxOffset, x)),
      y: Math.max(-maxOffset, Math.min(maxOffset, y)),
    };
  }, []);

  const applyZoom = useCallback(
    (nextZoom: number) => {
      const clamped = Math.max(1, Math.min(2.6, Number(nextZoom.toFixed(2))));
      setZoom(clamped);
      setPan((prev) => clampPan(prev.x, prev.y, clamped));
    },
    [clampPan]
  );

  const handleResetView = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const handleWheel = useCallback(
    (e: ReactWheelEvent<HTMLDivElement>) => {
      if (size < 5 && zoom <= 1) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.2 : -0.2;
      applyZoom(zoom + delta);
    },
    [size, zoom, applyZoom]
  );

  const handlePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | SVGElement;
      const arrowAttr = target.getAttribute?.('data-arrow-id');
      const arrowId = arrowAttr !== null && arrowAttr !== undefined && arrowAttr !== ''
        ? Number(arrowAttr)
        : null;

      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      (e.currentTarget as HTMLDivElement).setPointerCapture?.(e.pointerId);

      if (pointersRef.current.size === 2) {
        const pts = [...pointersRef.current.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        dragStateRef.current.pinchStartDist = Math.max(dist, 1);
        dragStateRef.current.pinchStartZoom = zoom;
        dragStateRef.current.moved = true;
        dragStateRef.current.pendingArrowId = null;
        return;
      }

      dragStateRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        moved: false,
        pinchStartDist: 0,
        pinchStartZoom: zoom,
        pendingArrowId: arrowId,
      };
    },
    [zoom, pan]
  );

  const handlePointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (!pointersRef.current.has(e.pointerId)) return;
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (pointersRef.current.size === 2) {
        const pts = [...pointersRef.current.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const scale = dist / dragStateRef.current.pinchStartDist;
        applyZoom(dragStateRef.current.pinchStartZoom * scale);
        return;
      }

      const dx = e.clientX - dragStateRef.current.startX;
      const dy = e.clientY - dragStateRef.current.startY;
      if (Math.hypot(dx, dy) > 8) {
        dragStateRef.current.moved = true;
        dragStateRef.current.pendingArrowId = null;
      }
      if (dragStateRef.current.moved && zoom > 1.01) {
        setPan(
          clampPan(
            dragStateRef.current.startPanX + dx,
            dragStateRef.current.startPanY + dy,
            zoom
          )
        );
      }
    },
    [zoom, applyZoom, clampPan]
  );

  const handlePointerUp = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const wasSingle = pointersRef.current.size === 1;
      pointersRef.current.delete(e.pointerId);

      if (wasSingle && !dragStateRef.current.moved) {
        const arrowId = dragStateRef.current.pendingArrowId;
        if (arrowId !== null && !disabled) {
          onArrowTap(arrowId);
        } else if (arrowId === null && zoom > 1.01) {
          const now = Date.now();
          if (now - lastTapEmptyRef.current < 300) {
            handleResetView();
          }
          lastTapEmptyRef.current = now;
        }
      }
      dragStateRef.current.pendingArrowId = null;
    },
    [disabled, onArrowTap, zoom, handleResetView]
  );

  // Precompute forward polylines for static rendering & orange flip travel
  const forwardPolylines = useMemo(() => {
    return arrows.map((arrow) => buildPolyline(arrow.cells.map(gridToSvg)));
  }, [arrows]);

  const now = performance.now();
  const gridDots = useMemo(() => {
    const dots: GridPoint[] = [];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        dots.push({ r, c });
      }
    }
    return dots;
  }, [size]);

  const showZoomControls = size >= 6 || zoom > 1.01;
  // Slightly finer line thickness as grids get denser (5x5 vs 10x10)
  const strokeWidth = size >= 8 ? 20 : 22;
  const hitStrokeWidth = 68;
  const headScale = size >= 8 ? 0.92 : 1.0;

  return (
    <div className="w-full flex flex-col items-center gap-2.5">
      {/* Clean square viewport clipping zoomed/panned canvas while allowing crisp escape feel */}
      <div
        ref={containerRef}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`relative w-full max-w-[388px] sm:max-w-[420px] aspect-square rounded-[26px] bg-white board-paper overflow-hidden touch-none select-none ${
          zoom > 1.01 ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
        }`}
      >
        <div
          className="w-full h-full will-change-transform"
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            transformOrigin: 'center center',
            transition:
              pointersRef.current.size > 0
                ? 'none'
                : 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          <svg
            viewBox={viewBox}
            className="w-full h-full overflow-visible"
            role="group"
            aria-label={`${size} by ${size} tangled arrows puzzle board`}
          >
            {/* Subtle outer board boundary so exit edges are unmistakable */}
            <rect
              x={0}
              y={0}
              width={boardUnits}
              height={boardUnits}
              rx={28}
              fill="#FAFCFD"
              stroke="#DCE7EE"
              strokeWidth={3}
            />

            {/* Whisper-light cell center dots for clean alignment without boxes */}
            <g aria-hidden="true">
              {gridDots.map((p) => (
                <circle
                  key={`${p.r}-${p.c}`}
                  cx={p.c * CELL_SIZE + CELL_SIZE / 2}
                  cy={p.r * CELL_SIZE + CELL_SIZE / 2}
                  r={3.2}
                  fill="#CEDCE6"
                />
              ))}
            </g>

            {/* Blocked exit ray & blocker ring */}
            {blockedEffect && (() => {
              const h = gridToSvg(blockedEffect.head);
              const b = gridToSvg(blockedEffect.blockerCell);
              return (
                <g key={blockedEffect.id} aria-hidden="true" className="pointer-events-none">
                  <line
                    x1={h.x}
                    y1={h.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={RED_BLOCKED_COLOR}
                    strokeWidth={6}
                    strokeDasharray="14 12"
                    strokeLinecap="round"
                    opacity={0.55}
                  />
                  <circle
                    cx={b.x}
                    cy={b.y}
                    r={28}
                    fill="#FFE4E6"
                    fillOpacity={0.55}
                    stroke={RED_BLOCKED_COLOR}
                    strokeWidth={5}
                  />
                </g>
              );
            })()}

            {/* Active arrows remaining on the board */}
            {arrows.map((arrow) => {
              if (isRemoved(removedMask, arrow.id)) return null;

              const reversed = isArrowReversed(pre, removedMask, arrow.id);
              const baseColor = getArrowColor(arrow);
              const isBlocked = blockedEffect?.arrowId === arrow.id;
              const isHint = hintArrowId === arrow.id;

              const orderedPts = getOrderedPoints(arrow, reversed).map(gridToSvg);
              const bodyD = pointsToRoundedPathD(orderedPts, 24);
              const { head, dir } = getHeadAndDir(arrow, reversed);
              const headSvg = gridToSvg(head);
              const tailSvg = orderedPts[0];

              // Check for active orange head↔tail swap animation
              const flipAnim = flips.find((f) => f.arrowId === arrow.id);
              let headPos = headSvg;
              let headAngle = (Math.atan2(dir.r, dir.c) * 180) / Math.PI;
              let tailPos = tailSvg;
              let flipGlowOpacity = 0;

              if (flipAnim) {
                const rawT = Math.min(1, Math.max(0, (now - flipAnim.startTime) / flipAnim.duration));
                const eased = easeInOutCubic(rawT);
                const poly = forwardPolylines[arrow.id];
                const fromDist = flipAnim.fromReversed ? 0 : poly.totalLen;
                const toDist = flipAnim.toReversed ? 0 : poly.totalLen;
                const curDist = fromDist + (toDist - fromDist) * eased;
                const tailDist = poly.totalLen - curDist;

                const sampleHead = samplePolyline(poly, curDist);
                const sampleTail = samplePolyline(poly, tailDist);
                headPos = { x: sampleHead.x, y: sampleHead.y };
                tailPos = { x: sampleTail.x, y: sampleTail.y };

                // Determine outward direction of travel at current end
                const travelAngle =
                  flipAnim.toReversed ? sampleHead.angleDeg + 180 : sampleHead.angleDeg;
                const endTargetDir = getHeadAndDir(arrow, flipAnim.toReversed).dir;
                const endAngle = (Math.atan2(endTargetDir.r, endTargetDir.c) * 180) / Math.PI;

                headAngle = rawT > 0.8 ? lerpAngleDeg(travelAngle, endAngle, (rawT - 0.8) / 0.2) : travelAngle;
                flipGlowOpacity = Math.sin(rawT * Math.PI) * 0.55;
              }

              // Subtle forward nudge in the arrow's head direction when blocked
              const bumpStyle = isBlocked
                ? ({
                    '--bump-x': `${dir.c * 20}px`,
                    '--bump-y': `${dir.r * 20}px`,
                  } as CSSProperties)
                : undefined;

              const drawColor = isBlocked ? RED_BLOCKED_COLOR : baseColor;

              return (
                <g
                  key={isBlocked && blockedEffect ? `${arrow.id}-${blockedEffect.id}` : arrow.id}
                  style={bumpStyle}
                  className={isBlocked ? 'animate-tangled-bump' : undefined}
                >
                  {/* Soft ambient shadow under the rounded ink line */}
                  <path
                    d={bodyD}
                    fill="none"
                    stroke="#0F354C"
                    strokeWidth={strokeWidth + 4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={0.07}
                    transform="translate(0, 4)"
                    className="pointer-events-none"
                  />

                  {/* Hint glowing pulse halo along the entire arrow path */}
                  {isHint && (
                    <path
                      d={bodyD}
                      fill="none"
                      stroke="#F59E0B"
                      strokeWidth={strokeWidth + 22}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="pointer-events-none animate-hint-ring"
                      opacity={0.42}
                    />
                  )}

                  {/* Warm flash halo while an orange arrow swaps ends */}
                  {flipGlowOpacity > 0.01 && (
                    <path
                      d={bodyD}
                      fill="none"
                      stroke={ORANGE_FLASH_COLOR}
                      strokeWidth={strokeWidth + 20}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity={flipGlowOpacity}
                      className="pointer-events-none"
                    />
                  )}

                  {/* Main thin rounded line body */}
                  <path
                    d={bodyD}
                    fill="none"
                    stroke={drawColor}
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="pointer-events-none transition-[stroke] duration-150"
                  />

                  {/* Crisp thin inner highlight thread for subtle editorial polish */}
                  {!isBlocked && (
                    <path
                      d={bodyD}
                      fill="none"
                      stroke="#FFFFFF"
                      strokeWidth={3.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity={arrow.orange ? 0.28 : 0.16}
                      transform="translate(-1.5, -2.5)"
                      className="pointer-events-none"
                    />
                  )}

                  {/* Orange twist arrow tail ring marker (shape cue for accessibility + clarity) */}
                  {arrow.orange && (
                    <circle
                      cx={tailPos.x}
                      cy={tailPos.y}
                      r={9.5}
                      fill="#FFFFFF"
                      stroke={drawColor}
                      strokeWidth={5.5}
                      className="pointer-events-none"
                    />
                  )}

                  {/* Arrowhead at active head end (animated along body on flip!) */}
                  <g className="pointer-events-none">
                    <ArrowHeadGlyph
                      x={headPos.x}
                      y={headPos.y}
                      angleDeg={headAngle}
                      color={drawColor}
                      scale={headScale}
                    />
                  </g>

                  {/* Generous invisible hit area so tapping anywhere on the arrow is effortless */}
                  <path
                    d={bodyD}
                    data-arrow-id={arrow.id}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={hitStrokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={disabled ? 'cursor-default' : 'cursor-pointer'}
                  />
                  <circle
                    cx={headPos.x}
                    cy={headPos.y}
                    r={38}
                    data-arrow-id={arrow.id}
                    fill="transparent"
                    className={disabled ? 'cursor-default' : 'cursor-pointer'}
                  />
                </g>
              );
            })}

            {/* Silky snake-follow escape animations sliding straight out of the board */}
            {escapes.map((esc) => {
              const rawT = Math.min(1, Math.max(0, (now - esc.startTime) / esc.duration));
              const eased = easeInCubic(rawT * 0.92) + 0.08 * rawT;
              const offset = Math.min(1, eased) * esc.exitTravel;
              const headDist = offset + esc.bodyLen;
              const tailDist = offset;

              const subPts = slicePolyline(esc.polyline, tailDist, headDist);
              if (subPts.length < 2) return null;
              const subD = pointsToRoundedPathD(subPts, 24);
              const tip = samplePolyline(esc.polyline, headDist);
              const tail = subPts[0];
              const opacity = rawT > 0.72 ? Math.max(0, 1 - (rawT - 0.72) / 0.28) : 1;

              return (
                <g key={esc.id} opacity={opacity} className="pointer-events-none">
                  <path
                    d={subD}
                    fill="none"
                    stroke={esc.color}
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {esc.arrow.orange && (
                    <circle
                      cx={tail.x}
                      cy={tail.y}
                      r={9.5}
                      fill="#FFFFFF"
                      stroke={esc.color}
                      strokeWidth={5.5}
                    />
                  )}
                  <ArrowHeadGlyph
                    x={tip.x}
                    y={tip.y}
                    angleDeg={tip.angleDeg}
                    color={esc.color}
                    scale={headScale}
                  />
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Subtle zoom & pan controls for larger grids (6x6+) or whenever zoomed */}
      {showZoomControls && (
        <div className="flex items-center gap-1.5 text-xs font-medium text-[#47677B]">
          <button
            type="button"
            onClick={() => applyZoom(zoom - 0.3)}
            disabled={zoom <= 1.01}
            aria-label="Zoom out"
            className="min-w-[36px] h-9 rounded-xl bg-white/85 hover:bg-white flex items-center justify-center shadow-[0_1px_4px_rgba(15,53,76,0.08)] disabled:opacity-35 cursor-pointer transition-opacity"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleResetView}
            disabled={zoom <= 1.01}
            className="h-9 px-3 rounded-xl bg-white/85 hover:bg-white flex items-center gap-1.5 shadow-[0_1px_4px_rgba(15,53,76,0.08)] disabled:opacity-60 cursor-pointer tabular-nums whitespace-nowrap"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>{Math.round(zoom * 100)}%</span>
          </button>
          <button
            type="button"
            onClick={() => applyZoom(zoom + 0.3)}
            disabled={zoom >= 2.59}
            aria-label="Zoom in"
            className="min-w-[36px] h-9 rounded-xl bg-white/85 hover:bg-white flex items-center justify-center shadow-[0_1px_4px_rgba(15,53,76,0.08)] disabled:opacity-35 cursor-pointer transition-opacity"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
