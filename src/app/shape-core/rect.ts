/**
 * Rectangles, ratio presets and the kinds of outline the editors draw. Positions are in percent
 * of the area being edited (an image or an artboard), so 0–100 on both axes whatever its size.
 */

/** A rectangle in percent of the area's width and height (0–100). */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/** The size in pixels of the area being edited, which ratios and radii are measured in. */
export interface Size {
  width: number;
  height: number;
}

/**
 * The kind of outline. A circle is an ellipse filling its rectangle, so it is round at 1:1 and
 * oval at any other ratio. A free-form shape is drawn node by node.
 */
export type ShapeKind = 'rect' | 'circle' | 'free';

export interface ShapeOption {
  id: ShapeKind;
  label: string;
  icon: string;
}

export const SHAPE_OPTIONS: ShapeOption[] = [
  { id: 'rect', label: 'Rectangle', icon: 'crop_square' },
  { id: 'circle', label: 'Circle', icon: 'circle' },
  { id: 'free', label: 'Free form', icon: 'polyline' },
];

/** Smallest width or height a rectangle can have, in percent. */
export const MIN_SIZE = 1;

export const DEFAULT_RECT: Rect = { x: 10, y: 10, width: 80, height: 80 };

export interface RatioPreset {
  id: string;
  label: string;
  /** Width / height in pixels in landscape orientation, or null for free-form. */
  value: number | null;
}

export type Orientation = 'landscape' | 'portrait';

export interface OrientationOption {
  id: Orientation;
  label: string;
  icon: string;
}

export const ORIENTATION_OPTIONS: OrientationOption[] = [
  { id: 'landscape', label: 'Landscape', icon: 'crop_landscape' },
  { id: 'portrait', label: 'Portrait', icon: 'crop_portrait' },
];

export const RATIO_PRESETS: RatioPreset[] = [
  { id: 'free', label: 'Free', value: null },
  { id: '1:1', label: '1:1', value: 1 },
  { id: '4:3', label: '4:3', value: 4 / 3 },
  { id: '3:2', label: '3:2', value: 3 / 2 },
  { id: '16:9', label: '16:9', value: 16 / 9 },
];

/** Whether a ratio has a distinct portrait and landscape form. */
export function hasOrientation(ratio: number | null): ratio is number {
  return ratio !== null && ratio !== 1;
}

/** A landscape pixel ratio turned to the given orientation. */
export function orientRatio(ratio: number | null, orientation: Orientation): number | null {
  return hasOrientation(ratio) && orientation === 'portrait' ? 1 / ratio : ratio;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Converts a pixel aspect ratio to the equivalent ratio of percent width to percent height
 * for an area with the given aspect ratio (width / height).
 */
export function toPercentRatio(pixelRatio: number | null, areaAspect: number): number | null {
  return pixelRatio === null ? null : pixelRatio / areaAspect;
}

/**
 * Builds the rectangle spanned by a fixed anchor and a moving point, kept inside the area.
 * With a ratio, the side the pointer has moved furthest along wins and the other follows.
 */
export function rectFromPoints(anchor: Point, point: Point, ratio: number | null): Rect {
  const x = clamp(point.x, 0, 100);
  const y = clamp(point.y, 0, 100);
  const right = x >= anchor.x;
  const down = y >= anchor.y;
  let width = Math.abs(x - anchor.x);
  let height = Math.abs(y - anchor.y);

  if (ratio !== null && width > 0 && height > 0) {
    if (width / height > ratio) {
      height = width / ratio;
    } else {
      width = height * ratio;
    }
    const maxWidth = right ? 100 - anchor.x : anchor.x;
    const maxHeight = down ? 100 - anchor.y : anchor.y;
    const scale = Math.min(1, maxWidth / width, maxHeight / height);
    width *= scale;
    height *= scale;
  }

  return {
    x: right ? anchor.x : anchor.x - width,
    y: down ? anchor.y : anchor.y - height,
    width,
    height,
  };
}

/** Moves a rectangle by a delta, keeping it inside the area. */
export function moveRect(rect: Rect, dx: number, dy: number): Rect {
  return {
    ...rect,
    x: clamp(rect.x + dx, 0, 100 - rect.width),
    y: clamp(rect.y + dy, 0, 100 - rect.height),
  };
}

/** Moves one edge of a rectangle to a point, keeping the opposite edge fixed. */
export function resizeEdge(rect: Rect, edge: 'n' | 'e' | 's' | 'w', point: Point): Rect {
  const right = rect.x + rect.width;
  const bottom = rect.y + rect.height;
  switch (edge) {
    case 'e':
      return { ...rect, width: clamp(point.x - rect.x, MIN_SIZE, 100 - rect.x) };
    case 's':
      return { ...rect, height: clamp(point.y - rect.y, MIN_SIZE, 100 - rect.y) };
    case 'w': {
      const x = clamp(point.x, 0, right - MIN_SIZE);
      return { ...rect, x, width: right - x };
    }
    case 'n': {
      const y = clamp(point.y, 0, bottom - MIN_SIZE);
      return { ...rect, y, height: bottom - y };
    }
  }
}

/** Grows or shrinks a rectangle from its top-left corner, keeping it inside the area. */
export function resizeBy(rect: Rect, dw: number, dh: number, ratio: number | null): Rect {
  if (ratio !== null) {
    if (dw !== 0) {
      dh = dw / ratio;
    } else {
      dw = dh * ratio;
    }
  }
  let width = clamp(rect.width + dw, MIN_SIZE, 100 - rect.x);
  let height = clamp(rect.height + dh, MIN_SIZE, 100 - rect.y);
  if (ratio !== null) {
    if (width / height > ratio) {
      width = height * ratio;
    } else {
      height = width / ratio;
    }
  }
  return { ...rect, width, height };
}

/** Shrinks a rectangle around its center to match a ratio. */
export function fitToRatio(rect: Rect, ratio: number | null): Rect {
  if (ratio === null) {
    return rect;
  }
  let { width, height } = rect;
  if (width / height > ratio) {
    width = height * ratio;
  } else {
    height = width / ratio;
  }
  return {
    x: rect.x + (rect.width - width) / 2,
    y: rect.y + (rect.height - height) / 2,
    width,
    height,
  };
}

/**
 * Turns a rectangle a quarter around its center, swapping its pixel width and height, for an
 * area with the given aspect ratio (width / height). Scales down and shifts to stay inside.
 */
export function turnRect(rect: Rect, areaAspect: number): Rect {
  let width = rect.height / areaAspect;
  let height = rect.width * areaAspect;
  const scale = Math.min(1, 100 / width, 100 / height);
  width *= scale;
  height *= scale;
  return {
    x: clamp(rect.x + (rect.width - width) / 2, 0, 100 - width),
    y: clamp(rect.y + (rect.height - height) / 2, 0, 100 - height),
    width,
    height,
  };
}
