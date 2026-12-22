import type { GridPoint } from './types';

export const CELL_SIZE = 100;

export interface Vec2 {
  x: number;
  y: number;
}

export interface Polyline {
  points: Vec2[];
  cumLen: number[];
  totalLen: number;
}

export function gridToSvg(p: GridPoint): Vec2 {
  return {
    x: p.c * CELL_SIZE + CELL_SIZE / 2,
    y: p.r * CELL_SIZE + CELL_SIZE / 2,
  };
}

export function buildPolyline(points: Vec2[]): Polyline {
  const cumLen: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i].x - points[i - 1].x;
    const dy = points[i].y - points[i - 1].y;
    total += Math.hypot(dx, dy);
    cumLen.push(total);
  }
  return { points, cumLen, totalLen: total };
}

/**
 * Samples point & tangent angle (degrees, 0 = right, 90 = down) at distance `dist`.
 */
export function samplePolyline(
  poly: Polyline,
  dist: number
): { x: number; y: number; angleDeg: number } {
  const clamped = Math.max(0, Math.min(poly.totalLen, dist));
  const { points, cumLen } = poly;

  for (let i = 1; i < points.length; i++) {
    const d0 = cumLen[i - 1];
    const d1 = cumLen[i];
    if (clamped <= d1 || i === points.length - 1) {
      const segLen = d1 - d0;
      const t = segLen > 0.0001 ? (clamped - d0) / segLen : 0;
      const a = points[i - 1];
      const b = points[i];
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t;
      const angleDeg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      return { x, y, angleDeg };
    }
  }

  return { x: points[0].x, y: points[0].y, angleDeg: 0 };
}

/**
 * Returns the sub-polyline strictly between `startDist` and `endDist`.
 * Used to animate a snake-like arrow sliding along its own bends and out the exit!
 */
export function slicePolyline(poly: Polyline, startDist: number, endDist: number): Vec2[] {
  const s = Math.max(0, Math.min(poly.totalLen, startDist));
  const e = Math.max(s, Math.min(poly.totalLen, endDist));
  if (e - s < 0.1) return [];

  const result: Vec2[] = [];
  const startPt = samplePolyline(poly, s);
  result.push({ x: startPt.x, y: startPt.y });

  for (let i = 1; i < poly.points.length - 1; i++) {
    const d = poly.cumLen[i];
    if (d > s + 0.05 && d < e - 0.05) {
      result.push(poly.points[i]);
    }
  }

  const endPt = samplePolyline(poly, e);
  result.push({ x: endPt.x, y: endPt.y });
  return result;
}

/**
 * Builds an SVG `d` string for an orthogonal polyline with subtle smooth
 * rounded corners so tangled lines feel drawn like crisp ink ribbons!
 */
export function pointsToRoundedPathD(points: Vec2[], cornerRadius = 22): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];

    const v1x = curr.x - prev.x;
    const v1y = curr.y - prev.y;
    const len1 = Math.hypot(v1x, v1y);

    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const len2 = Math.hypot(v2x, v2y);

    const r = Math.min(cornerRadius, len1 * 0.45, len2 * 0.45);
    if (r < 1) {
      d += ` L ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
      continue;
    }

    const p1x = curr.x - (v1x / len1) * r;
    const p1y = curr.y - (v1y / len1) * r;
    const p2x = curr.x + (v2x / len2) * r;
    const p2y = curr.y + (v2y / len2) * r;

    d += ` L ${p1x.toFixed(1)} ${p1y.toFixed(1)} Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${p2x.toFixed(1)} ${p2y.toFixed(1)}`;
  }

  const last = points[points.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

/**
 * Shortest angular interpolation (handles wrapping across ±180°).
 */
export function lerpAngleDeg(fromDeg: number, toDeg: number, t: number): number {
  let diff = ((toDeg - fromDeg + 540) % 360) - 180;
  return fromDeg + diff * t;
}
