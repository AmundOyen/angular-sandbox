import { Point, Rect } from './rect';

/** Vertical (`xs`) and horizontal (`ys`) lines to line things up with, in percent of the area. */
export interface SnapTargets {
  xs: number[];
  ys: number[];
}

export interface SnapResult {
  point: Point;
  /** The vertical line snapped to, if any. */
  guideX: number | null;
  /** The horizontal line snapped to, if any. */
  guideY: number | null;
}

export interface RectSnap {
  /** How far to shift the rectangle to line it up. */
  dx: number;
  dy: number;
  guideX: number | null;
  guideY: number | null;
}

/** The area's edges and centre lines. */
export const AREA_LINES: SnapTargets = { xs: [0, 50, 100], ys: [0, 50, 100] };

/** How close, in screen pixels, something must be to a line to snap to it. */
export const SNAP_DISTANCE = 8;

/** A rectangle's edges and centre lines. */
export function rectLines(rect: Rect): SnapTargets {
  return {
    xs: [rect.x, rect.x + rect.width / 2, rect.x + rect.width],
    ys: [rect.y, rect.y + rect.height / 2, rect.y + rect.height],
  };
}

/** All the lines of several sets; missing sets add nothing. */
export function mergeTargets(...sets: (SnapTargets | null | undefined)[]): SnapTargets {
  return {
    xs: sets.flatMap((set) => set?.xs ?? []),
    ys: sets.flatMap((set) => set?.ys ?? []),
  };
}

/** The tolerance in percent of an area for {@link SNAP_DISTANCE} screen pixels. */
export function snapTolerance(box: { width: number; height: number }): Point {
  return {
    x: box.width ? (SNAP_DISTANCE / box.width) * 100 : 0,
    y: box.height ? (SNAP_DISTANCE / box.height) * 100 : 0,
  };
}

/**
 * The line nearest to any of the values, within a tolerance: the line, and how far the value
 * nearest it has to move to reach it. Null if no line is close enough.
 */
function nearestLine(
  values: number[],
  lines: number[],
  tolerance: number,
): { line: number; offset: number } | null {
  let best: { line: number; offset: number } | null = null;
  for (const value of values) {
    for (const line of lines) {
      const offset = line - value;
      if (Math.abs(offset) <= tolerance && (!best || Math.abs(offset) < Math.abs(best.offset))) {
        best = { line, offset };
      }
    }
  }
  return best;
}

/**
 * Snaps each coordinate of a point to the nearest target line within a tolerance, which is
 * given per axis so it can be a fixed number of pixels on any area.
 */
export function snapPoint(point: Point, targets: SnapTargets, tolerance: Point): SnapResult {
  const x = nearestLine([point.x], targets.xs, tolerance.x);
  const y = nearestLine([point.y], targets.ys, tolerance.y);
  return {
    point: { x: x?.line ?? point.x, y: y?.line ?? point.y },
    guideX: x?.line ?? null,
    guideY: y?.line ?? null,
  };
}

/**
 * Snaps a rectangle that is being moved: on each axis, whichever of its edges and centre line is
 * nearest a target line, within the tolerance, lines up with it.
 */
export function snapRect(rect: Rect, targets: SnapTargets, tolerance: Point): RectSnap {
  const own = rectLines(rect);
  const x = nearestLine(own.xs, targets.xs, tolerance.x);
  const y = nearestLine(own.ys, targets.ys, tolerance.y);
  return {
    dx: x?.offset ?? 0,
    dy: y?.offset ?? 0,
    guideX: x?.line ?? null,
    guideY: y?.line ?? null,
  };
}
