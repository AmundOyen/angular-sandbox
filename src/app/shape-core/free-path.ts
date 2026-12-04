import { Point, Rect, Size } from './rect';
import { SnapTargets } from './snap';

/**
 * A corner of a free-form shape, in percent of the image's width and height (0–100).
 *
 * Sharp nodes join straight lines or curves at an angle and have no handles. Rounded nodes are
 * sharp nodes with a radius: the corner is cut off with a circular arc. Smooth nodes have two
 * handles that shape the curves on either side of them. Mirrored handles always point in
 * opposite directions with the same length; otherwise each handle moves on its own.
 */
export interface PathNode {
  x: number;
  y: number;
  smooth: boolean;
  mirrored: boolean;
  /** Radius of a rounded corner in image pixels. Only for nodes that aren't smooth; 0 is sharp. */
  radius?: number;
  /** Offset from the node of the handle for the curve to the previous node. Zero when sharp. */
  handleIn: Point;
  /** Offset from the node of the handle for the curve to the next node. Zero when sharp. */
  handleOut: Point;
}

export interface FreePath {
  nodes: PathNode[];
  /** Whether the last node joins the first. A path is drawn open and closed when complete. */
  closed: boolean;
}

export type HandleSide = 'in' | 'out';

export type NodeType = 'sharp' | 'smooth' | 'rounded';

/** Treats percent as pixels, for when the image size doesn't matter. */
const PERCENT: Size = { width: 100, height: 100 };

/** One cubic Bézier between two neighbouring nodes. A straight line has its controls on its ends. */
export interface Segment {
  from: Point;
  c1: Point;
  c2: Point;
  to: Point;
  /** Whether either end has a handle, so the segment can bend. */
  curved: boolean;
}

/** A closed shape needs at least this many nodes to enclose an area. */
export const MIN_NODES = 3;

export const EMPTY_PATH: FreePath = { nodes: [], closed: false };

/** Bézier control distance that makes four cubic curves approximate an ellipse. */
const KAPPA = 0.5522847498;

const ZERO: Point = { x: 0, y: 0 };

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Rounds to two decimals and drops trailing zeros, for readable CSS. */
function fmt(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function add(a: Point, b: Point): Point {
  return { x: a.x + b.x, y: a.y + b.y };
}

function sub(a: Point, b: Point): Point {
  return { x: a.x - b.x, y: a.y - b.y };
}

function scale(a: Point, factor: number): Point {
  return { x: a.x * factor, y: a.y * factor };
}

function length(a: Point): number {
  return Math.hypot(a.x, a.y);
}

function lerp(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function clampToImage(point: Point): Point {
  return { x: clamp(point.x, 0, 100), y: clamp(point.y, 0, 100) };
}

export function sharpNode(point: Point): PathNode {
  return {
    x: point.x,
    y: point.y,
    smooth: false,
    mirrored: true,
    handleIn: ZERO,
    handleOut: ZERO,
  };
}

function updateNode(path: FreePath, index: number, change: Partial<PathNode>): FreePath {
  return {
    ...path,
    nodes: path.nodes.map((node, i) => (i === index ? { ...node, ...change } : node)),
  };
}

/** The four corners of a rectangle, as a closed shape with sharp corners. */
export function pathFromRect(rect: Rect): FreePath {
  const { x, y, width, height } = rect;
  return {
    closed: true,
    nodes: [
      { x, y },
      { x: x + width, y },
      { x: x + width, y: y + height },
      { x, y: y + height },
    ].map(sharpNode),
  };
}

/** An ellipse filling a rectangle, as four smooth nodes at its top, right, bottom and left. */
export function pathFromEllipse(rect: Rect): FreePath {
  const rx = rect.width / 2;
  const ry = rect.height / 2;
  const cx = rect.x + rx;
  const cy = rect.y + ry;
  const kx = rx * KAPPA;
  const ky = ry * KAPPA;
  const node = (x: number, y: number, handleOut: Point): PathNode => ({
    x,
    y,
    smooth: true,
    mirrored: true,
    handleIn: scale(handleOut, -1),
    handleOut,
  });
  return {
    closed: true,
    nodes: [
      node(cx, cy - ry, { x: kx, y: 0 }),
      node(cx + rx, cy, { x: 0, y: ky }),
      node(cx, cy + ry, { x: -kx, y: 0 }),
      node(cx - rx, cy, { x: 0, y: -ky }),
    ],
  };
}

export function nodeType(node: PathNode): NodeType {
  return node.smooth ? 'smooth' : (node.radius ?? 0) > 0 ? 'rounded' : 'sharp';
}

/** Whether the path encloses an area that can be used as a mask. */
export function isUsable(path: FreePath): boolean {
  return path.nodes.length >= MIN_NODES;
}

export function addNode(path: FreePath, point: Point): FreePath {
  return { ...path, nodes: [...path.nodes, sharpNode(clampToImage(point))] };
}

export function closePath(path: FreePath): FreePath {
  return isUsable(path) ? { ...path, closed: true } : path;
}

/**
 * The curves between the nodes. An open path has no segment from the last node back to the
 * first unless `close` is set, which previews it as if it were closed.
 */
export function segments(path: FreePath, close = path.closed): Segment[] {
  const { nodes } = path;
  const count = close && nodes.length > 2 ? nodes.length : nodes.length - 1;
  const result: Segment[] = [];
  for (let i = 0; i < count; i++) {
    const a = nodes[i];
    const b = nodes[(i + 1) % nodes.length];
    result.push({
      from: { x: a.x, y: a.y },
      c1: add(a, a.handleOut),
      c2: add(b, b.handleIn),
      to: { x: b.x, y: b.y },
      curved: a.smooth || b.smooth,
    });
  }
  return result;
}

/** The rounded part of a corner: an arc from where it leaves one line to where it joins the next. */
interface Corner {
  arc: Segment;
}

function toPixels(p: Point, size: Size): Point {
  return { x: (p.x * size.width) / 100, y: (p.y * size.height) / 100 };
}

function toPercent(p: Point, size: Size): Point {
  return { x: (p.x / size.width) * 100, y: (p.y / size.height) * 100 };
}

/** The first point in a list that isn't on top of `from`, to find which way a curve leaves it. */
function awayFrom(from: Point, candidates: Point[]): Point | null {
  return candidates.find((c) => length(sub(c, from)) > 1e-9) ?? null;
}

/** The lines meeting at a corner, in pixels: where it is, which way each line leaves it, and how far. */
interface CornerGeometry {
  p: Point;
  /** Unit direction toward the previous node, and toward the next. */
  u: Point;
  v: Point;
  /** The angle between the two lines. */
  angle: number;
  /** How far along either line an arc may reach: half the shorter line. */
  maxReach: number;
}

/** Null for corners that can't be rounded: straight through, folded back, or at an open end. */
function cornerGeometry(
  node: PathNode,
  before: Segment | undefined,
  after: Segment | undefined,
  size: Size,
): CornerGeometry | null {
  if (!before || !after) {
    return null;
  }
  const p = toPixels(node, size);
  const prev = awayFrom(node, [before.c2, before.c1, before.from]);
  const next = awayFrom(node, [after.c1, after.c2, after.to]);
  if (!prev || !next) {
    return null;
  }
  const u0 = sub(toPixels(prev, size), p);
  const v0 = sub(toPixels(next, size), p);
  const u = scale(u0, 1 / length(u0));
  const v = scale(v0, 1 / length(v0));
  const angle = Math.acos(clamp(u.x * v.x + u.y * v.y, -1, 1));
  if (angle < 1e-3 || angle > Math.PI - 1e-3) {
    return null;
  }
  const chordBefore = length(sub(toPixels(before.from, size), p));
  const chordAfter = length(sub(toPixels(after.to, size), p));
  return { p, u, v, angle, maxReach: Math.min(chordBefore, chordAfter) / 2 };
}

/**
 * The arc that rounds a node, worked out in pixels so it is circular. The radius shrinks if the
 * arc would reach past halfway along either neighbouring segment, which leaves room for a
 * rounded corner at the other end.
 */
function corner(
  node: PathNode,
  before: Segment | undefined,
  after: Segment | undefined,
  size: Size,
): Corner | null {
  const radius = node.smooth ? 0 : (node.radius ?? 0);
  const g = radius > 0 ? cornerGeometry(node, before, after, size) : null;
  if (!g) {
    return null;
  }
  const { p, u, v, angle } = g;
  const tan = Math.tan(angle / 2);
  const reach = Math.min(radius / tan, g.maxReach);
  const r = reach * tan;
  // A cubic Bézier approximating a circular arc of the corner's sweep.
  const handle = (4 / 3) * Math.tan((Math.PI - angle) / 4) * r;
  const t1 = add(p, scale(u, reach));
  const t2 = add(p, scale(v, reach));
  return {
    arc: {
      from: toPercent(t1, size),
      c1: toPercent(add(t1, scale(u, -handle)), size),
      c2: toPercent(add(t2, scale(v, -handle)), size),
      to: toPercent(t2, size),
      curved: true,
    },
  };
}

/** The segments before and after a node, as `outline` sees them. */
function adjacent(
  path: FreePath,
  index: number,
  close: boolean,
): [Segment | undefined, Segment | undefined] {
  const raw = segments(path, close);
  const n = path.nodes.length;
  const looped = close && n > 2;
  return [looped ? raw[(index - 1 + n) % n] : raw[index - 1], raw[index]];
}

/** Where a rounded node's radius handle sits, and how dragging it changes the radius. */
export interface RadiusHandle {
  /** The middle of the arc, in percent; the handle is drawn here or a little further out. */
  point: Point;
  /** Unit direction in pixels from the corner into the shape, along which the handle moves. */
  direction: Point;
  /** How far the handle sits from the corner, in pixels. */
  distance: number;
  /** Radius gained per pixel the handle moves along `direction`. */
  radiusPerPixel: number;
  /** The largest radius that still fits between the neighbouring lines. */
  maxRadius: number;
}

/**
 * The radius handle of a rounded node: it sits in the middle of the arc and moves along the
 * line that halves the corner. Null when the node isn't rounded or its corner can't be.
 */
export function radiusHandle(
  path: FreePath,
  index: number,
  size: Size,
  close = path.closed,
): RadiusHandle | null {
  const node = path.nodes[index];
  const radius = node && !node.smooth ? (node.radius ?? 0) : 0;
  if (radius <= 0) {
    return null;
  }
  const [before, after] = adjacent(path, index, close);
  const g = cornerGeometry(node, before, after, size);
  if (!g) {
    return null;
  }
  const half = g.angle / 2;
  const maxRadius = g.maxReach * Math.tan(half);
  const r = Math.min(radius, maxRadius);
  // The arc's centre is r / sin(half) from the corner; its middle is r closer.
  const perRadius = 1 / Math.sin(half) - 1;
  const bisector = add(g.u, g.v);
  const direction = scale(bisector, 1 / length(bisector));
  const distance = r * perRadius;
  return {
    point: toPercent(add(g.p, scale(direction, distance)), size),
    direction,
    distance,
    radiusPerPixel: 1 / perRadius,
    // Tolerance for float error, e.g. 40 · tan(45°) = 39.999….
    maxRadius: Math.max(1, Math.floor(maxRadius + 1e-6)),
  };
}

/**
 * The outline as drawn: the segments between nodes, cut short at rounded nodes, with an arc
 * around each rounded corner. Starts at `start` and runs through `parts` in order.
 */
export function outline(
  path: FreePath,
  close = path.closed,
  size: Size = PERCENT,
): { start: Point; parts: Segment[] } {
  const { nodes } = path;
  const raw = segments(path, close);
  const looped = close && nodes.length > 2;
  const corners = nodes.map((node, i) =>
    corner(node, looped ? raw[(i - 1 + nodes.length) % nodes.length] : raw[i - 1], raw[i], size),
  );
  const parts: Segment[] = [];
  raw.forEach((s, i) => {
    const a = corners[i];
    const bIndex = (i + 1) % nodes.length;
    const b = corners[bIndex];
    const from = a ? a.arc.to : s.from;
    const to = b ? b.arc.from : s.to;
    // Controls move with the ends they belong to, so trimmed curves keep their direction.
    parts.push({
      from,
      c1: add(s.c1, sub(from, s.from)),
      c2: add(s.c2, sub(to, s.to)),
      to,
      curved: s.curved,
    });
    if (b) {
      parts.push(b.arc);
    }
  });
  const start = corners[0] && looped ? corners[0].arc.to : { x: nodes[0].x, y: nodes[0].y };
  return { start, parts };
}

/**
 * SVG path data in the same percent units, for a `viewBox="0 0 100 100"`, or in pixels of
 * `size`, for a `viewBox` of that size.
 */
export function svgPathData(
  path: FreePath,
  close = path.closed,
  size: Size = PERCENT,
  units: 'percent' | 'pixels' = 'percent',
): string {
  const { nodes } = path;
  if (nodes.length === 0) {
    return '';
  }
  const { start, parts } = outline(path, close, size);
  const pos = (p: Point) => {
    const q = units === 'pixels' ? toPixels(p, size) : p;
    return `${fmt(q.x)} ${fmt(q.y)}`;
  };
  const commands = [`M${pos(start)}`];
  for (const s of withoutClosingLine(parts, close)) {
    commands.push(s.curved ? `C${pos(s.c1)} ${pos(s.c2)} ${pos(s.to)}` : `L${pos(s.to)}`);
  }
  if (close && nodes.length > 2) {
    commands.push('Z');
  }
  return commands.join(' ');
}

/**
 * CSS `shape()` for a `clip-path`, closed whether or not the path is. Coordinates are in
 * percent of the image, or of `frame` (a part of the image) when given, so the shape scales
 * with the element it clips.
 */
export function cssShape(
  path: FreePath,
  frame: Rect = { x: 0, y: 0, width: 100, height: 100 },
  size: Size = PERCENT,
): string {
  const { nodes } = path;
  if (nodes.length === 0) {
    return 'none';
  }
  const pos = (p: Point) =>
    `${fmt(((p.x - frame.x) / frame.width) * 100)}% ${fmt(((p.y - frame.y) / frame.height) * 100)}%`;
  const { start, parts } = outline(path, true, size);
  const commands = [`from ${pos(start)}`];
  for (const s of withoutClosingLine(parts, true)) {
    commands.push(
      s.curved ? `curve to ${pos(s.to)} with ${pos(s.c1)} / ${pos(s.c2)}` : `line to ${pos(s.to)}`,
    );
  }
  commands.push('close');
  return `shape(${commands.join(', ')})`;
}

/** Closing draws a straight line back to the start, so a straight last segment is left out. */
function withoutClosingLine(list: Segment[], close: boolean): Segment[] {
  return close && list.length > 2 && !list[list.length - 1].curved ? list.slice(0, -1) : list;
}

/** A point along a segment. Straight lines are walked evenly, as `insertNode` splits them. */
function pointAt(s: Segment, t: number): Point {
  if (!s.curved) {
    return lerp(s.from, s.to, t);
  }
  const u = 1 - t;
  return {
    x: u * u * u * s.from.x + 3 * u * u * t * s.c1.x + 3 * u * t * t * s.c2.x + t * t * t * s.to.x,
    y: u * u * u * s.from.y + 3 * u * u * t * s.c1.y + 3 * u * t * t * s.c2.y + t * t * t * s.to.y,
  };
}

/** Parameters in (0, 1) where one coordinate of a cubic Bézier turns around. */
function extremes(p0: number, p1: number, p2: number, p3: number): number[] {
  // The derivative is a quadratic a·t² + b·t + c.
  const a = -p0 + 3 * p1 - 3 * p2 + p3;
  const b = 2 * (p0 - 2 * p1 + p2);
  const c = p1 - p0;
  const roots: number[] = [];
  if (Math.abs(a) < 1e-9) {
    if (Math.abs(b) > 1e-9) {
      roots.push(-c / b);
    }
  } else {
    const d = b * b - 4 * a * c;
    if (d >= 0) {
      const sq = Math.sqrt(d);
      roots.push((-b + sq) / (2 * a), (-b - sq) / (2 * a));
    }
  }
  return roots.filter((t) => t > 0 && t < 1);
}

/**
 * The smallest rectangle around the closed shape, curves included, limited to the image.
 * Returns null while there are too few nodes to enclose an area.
 */
export function pathBounds(path: FreePath, size: Size = PERCENT): Rect | null {
  if (!isUsable(path)) {
    return null;
  }
  const { start, parts } = outline(path, true, size);
  const points: Point[] = [start, ...parts.map((s) => s.to)];
  for (const s of parts) {
    if (s.curved) {
      const ts = [
        ...extremes(s.from.x, s.c1.x, s.c2.x, s.to.x),
        ...extremes(s.from.y, s.c1.y, s.c2.y, s.to.y),
      ];
      points.push(...ts.map((t) => pointAt(s, t)));
    }
  }
  const left = clamp(Math.min(...points.map((p) => p.x)), 0, 100);
  const top = clamp(Math.min(...points.map((p) => p.y)), 0, 100);
  const right = clamp(Math.max(...points.map((p) => p.x)), 0, 100);
  const bottom = clamp(Math.max(...points.map((p) => p.y)), 0, 100);
  if (right - left <= 0 || bottom - top <= 0) {
    return null;
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Moves a node, with its handles, to a point inside the image. */
export function moveNode(path: FreePath, index: number, point: Point): FreePath {
  return updateNode(path, index, clampToImage(point));
}

/** Moves the whole shape by a delta, as far as it can go with every node inside the image. */
export function translatePath(path: FreePath, dx: number, dy: number): FreePath {
  const { nodes } = path;
  if (nodes.length === 0) {
    return path;
  }
  const xs = nodes.map((n) => n.x);
  const ys = nodes.map((n) => n.y);
  const x = clamp(dx, -Math.min(...xs), 100 - Math.max(...xs));
  const y = clamp(dy, -Math.min(...ys), 100 - Math.max(...ys));
  return { ...path, nodes: nodes.map((n) => ({ ...n, x: n.x + x, y: n.y + y })) };
}

/**
 * Moves one handle of a smooth node to a point. A mirrored node's other handle turns to point
 * the opposite way at the same length.
 */
export function moveHandle(
  path: FreePath,
  index: number,
  side: HandleSide,
  point: Point,
): FreePath {
  const node = path.nodes[index];
  if (!node?.smooth) {
    return path;
  }
  const offset = sub(point, node);
  const opposite = node.mirrored
    ? scale(offset, -1)
    : side === 'in'
      ? node.handleOut
      : node.handleIn;
  return updateNode(
    path,
    index,
    side === 'in'
      ? { handleIn: offset, handleOut: opposite }
      : { handleIn: opposite, handleOut: offset },
  );
}

/**
 * Pulls handles out of a node, as when dragging while placing it: the out handle follows the
 * pointer and the in handle mirrors it.
 */
export function pullHandles(path: FreePath, index: number, point: Point): FreePath {
  const node = path.nodes[index];
  if (!node) {
    return path;
  }
  const handleOut = sub(point, node);
  return updateNode(path, index, {
    smooth: true,
    mirrored: true,
    radius: 0,
    handleOut,
    handleIn: scale(handleOut, -1),
  });
}

function neighbours(
  path: FreePath,
  index: number,
): { prev: PathNode | null; next: PathNode | null } {
  const { nodes, closed } = path;
  const n = nodes.length;
  return {
    prev: index > 0 ? nodes[index - 1] : closed && n > 1 ? nodes[n - 1] : null,
    next: index < n - 1 ? nodes[index + 1] : closed && n > 1 ? nodes[0] : null,
  };
}

/**
 * Makes a node smooth or sharp. A smooth node gets handles along the line between its
 * neighbours, a third of the way to each, so the curve passes through it without a corner.
 */
export function setSmooth(path: FreePath, index: number, smooth: boolean): FreePath {
  const node = path.nodes[index];
  if (!node || node.smooth === smooth) {
    return path;
  }
  if (!smooth) {
    return updateNode(path, index, { smooth: false, radius: 0, handleIn: ZERO, handleOut: ZERO });
  }
  const { prev, next } = neighbours(path, index);
  const toPrev = prev ? length(sub(prev, node)) : 0;
  const toNext = next ? length(sub(next, node)) : 0;
  let direction = sub(next ?? node, prev ?? node);
  if (length(direction) < 1e-9) {
    direction = { x: 1, y: 0 };
  }
  direction = scale(direction, 1 / length(direction));
  let lengthIn = (toPrev || toNext) / 3;
  let lengthOut = (toNext || toPrev) / 3;
  if (node.mirrored) {
    lengthIn = lengthOut = (lengthIn + lengthOut) / 2;
  }
  if (lengthIn === 0) {
    lengthIn = lengthOut = 5;
  }
  return updateNode(path, index, {
    smooth: true,
    radius: 0,
    handleIn: scale(direction, -lengthIn),
    handleOut: scale(direction, lengthOut),
  });
}

/**
 * Rounds a node's corner with a radius in image pixels, making it a rounded node. A radius of 0
 * makes it sharp.
 */
export function setRadius(path: FreePath, index: number, radius: number): FreePath {
  const node = path.nodes[index];
  const value = Math.max(0, Math.round(radius));
  if (!node || (!node.smooth && (node.radius ?? 0) === value)) {
    return path;
  }
  return updateNode(path, index, { smooth: false, radius: value, handleIn: ZERO, handleOut: ZERO });
}

/**
 * Turns a node sharp, smooth or rounded. A smooth node gets handles along its neighbours, and a
 * rounded one starts with {@link defaultRadius}.
 */
export function setNodeType(path: FreePath, index: number, type: NodeType, size: Size): FreePath {
  switch (type) {
    case 'smooth':
      return setSmooth(path, index, true);
    case 'sharp':
      return setRadius(setSmooth(path, index, false), index, 0);
    case 'rounded':
      return setRadius(path, index, defaultRadius(path, index, size));
  }
}

/** A radius to start a rounded node with: a quarter of its shorter neighbouring line. */
export function defaultRadius(path: FreePath, index: number, size: Size): number {
  const node = path.nodes[index];
  const { prev, next } = neighbours(path, index);
  const lengths = [prev, next]
    .filter((n): n is PathNode => n !== null)
    .map((n) => length(sub(toPixels(n, size), toPixels(node, size))));
  const shortest = lengths.length ? Math.min(...lengths) : 0;
  return Math.max(1, Math.round(shortest / 4));
}

/**
 * Switches whether a node's handles mirror each other. Turning mirroring on keeps the out
 * handle and points the in handle the opposite way at the same length.
 */
export function setMirrored(path: FreePath, index: number, mirrored: boolean): FreePath {
  const node = path.nodes[index];
  if (!node || node.mirrored === mirrored) {
    return path;
  }
  return updateNode(
    path,
    index,
    mirrored && node.smooth ? { mirrored, handleIn: scale(node.handleOut, -1) } : { mirrored },
  );
}

/** Whether a node can be deleted without leaving a closed shape with too few nodes. */
export function canDeleteNode(path: FreePath): boolean {
  return !path.closed || path.nodes.length > MIN_NODES;
}

export function deleteNode(path: FreePath, index: number): FreePath {
  if (!canDeleteNode(path) || index < 0 || index >= path.nodes.length) {
    return path;
  }
  const nodes = path.nodes.filter((_, i) => i !== index);
  return { nodes, closed: path.closed && nodes.length >= MIN_NODES };
}

/**
 * The parameter (0–1) of the point on a segment nearest to a point. Distances are measured
 * after scaling percent to pixels, so the nearest point is the one that looks nearest.
 */
export function nearestT(segment: Segment, point: Point, pixels: Point = { x: 1, y: 1 }): number {
  const distance = (t: number) => {
    const p = pointAt(segment, t);
    return Math.hypot((p.x - point.x) * pixels.x, (p.y - point.y) * pixels.y);
  };
  const steps = 100;
  let best = 0;
  for (let i = 1; i <= steps; i++) {
    if (distance(i / steps) < distance(best / steps)) {
      best = i;
    }
  }
  // Refine between the neighbouring samples.
  let lo = Math.max(0, (best - 1) / steps);
  let hi = Math.min(1, (best + 1) / steps);
  for (let i = 0; i < 20; i++) {
    const a = lo + (hi - lo) / 3;
    const b = hi - (hi - lo) / 3;
    if (distance(a) < distance(b)) {
      hi = b;
    } else {
      lo = a;
    }
  }
  return (lo + hi) / 2;
}

/**
 * Splits a segment at a parameter with a new node, without changing the shape. On a curve the
 * new node is smooth with handles that may differ in length, so they are not mirrored.
 */
export function insertNode(path: FreePath, segmentIndex: number, t: number): FreePath {
  const segment = segments(path)[segmentIndex];
  if (!segment) {
    return path;
  }
  const { nodes } = path;
  const a = nodes[segmentIndex];
  const bIndex = (segmentIndex + 1) % nodes.length;
  const b = nodes[bIndex];

  if (!segment.curved) {
    const node = sharpNode(lerp(segment.from, segment.to, t));
    return {
      ...path,
      nodes: [...nodes.slice(0, segmentIndex + 1), node, ...nodes.slice(segmentIndex + 1)],
    };
  }

  // De Casteljau: the split points become the new control points.
  const p01 = lerp(segment.from, segment.c1, t);
  const p12 = lerp(segment.c1, segment.c2, t);
  const p23 = lerp(segment.c2, segment.to, t);
  const p012 = lerp(p01, p12, t);
  const p123 = lerp(p12, p23, t);
  const mid = lerp(p012, p123, t);
  const node: PathNode = {
    x: mid.x,
    y: mid.y,
    smooth: true,
    mirrored: false,
    handleIn: sub(p012, mid),
    handleOut: sub(p123, mid),
  };
  const updated = nodes.map((n, i) => {
    if (i === segmentIndex && n.smooth) {
      return { ...n, handleOut: sub(p01, n), mirrored: false };
    }
    if (i === bIndex && n.smooth) {
      return { ...n, handleIn: sub(p23, n), mirrored: false };
    }
    return n;
  });
  // Keep mirroring where the split didn't change the handles' lengths relative to each other.
  if (a.smooth && a.mirrored) {
    updated[segmentIndex] = keepMirroredIfStill(updated[segmentIndex]);
  }
  if (b.smooth && b.mirrored) {
    updated[bIndex] = keepMirroredIfStill(updated[bIndex]);
  }
  return {
    ...path,
    nodes: [...updated.slice(0, segmentIndex + 1), node, ...updated.slice(segmentIndex + 1)],
  };
}

function keepMirroredIfStill(node: PathNode): PathNode {
  const sum = add(node.handleIn, node.handleOut);
  return length(sum) < 1e-6 ? { ...node, mirrored: true } : node;
}

/** A piece of a path being cut, with the path's own nodes it starts and ends at, if any. */
interface Piece extends Segment {
  start: PathNode | null;
  end: PathNode | null;
}

/** One side of a rectangle: what is past `limit` on `axis`, towards `past`, is cut off. */
interface Side {
  axis: 'x' | 'y';
  limit: number;
  past: 1 | -1;
}

/** How far points may stray past a side and still count as on it, in percent. */
const CUT_TOLERANCE = 1e-9;
/** Steps a curve is checked in for crossing a side; each crossing is then found exactly. */
const CUT_STEPS = 32;

/** How far a point is past a side: positive outside, zero on it, negative inside. */
function pastSide(point: Point, side: Side): number {
  return (point[side.axis] - side.limit) * side.past;
}

/** The parameters in (0, 1) where a piece crosses a side's line, in order. */
function crossings(piece: Piece, side: Side): number[] {
  const outside = (t: number) => pastSide(pointAt(piece, t), side) > 0;
  const steps = piece.curved ? CUT_STEPS : 1;
  const result: number[] = [];
  for (let i = 0; i < steps; i++) {
    let lo = i / steps;
    let hi = (i + 1) / steps;
    const startsOutside = outside(lo);
    if (startsOutside === outside(hi)) {
      continue;
    }
    for (let k = 0; k < 60; k++) {
      const mid = (lo + hi) / 2;
      if (outside(mid) === startsOutside) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    const t = (lo + hi) / 2;
    if (t > 1e-9 && t < 1 - 1e-9) {
      result.push(t);
    }
  }
  return result;
}

/** Splits a piece in two at a parameter, the new ends exactly on a side's line. */
function splitPiece(piece: Piece, t: number, side: Side): [Piece, Piece] {
  const onLine = (p: Point): Point => ({ ...p, [side.axis]: side.limit });
  if (!piece.curved) {
    const mid = onLine(lerp(piece.from, piece.to, t));
    return [
      { ...piece, c1: piece.from, c2: mid, to: mid, end: null },
      { ...piece, from: mid, c1: mid, c2: piece.to, start: null },
    ];
  }
  const p01 = lerp(piece.from, piece.c1, t);
  const p12 = lerp(piece.c1, piece.c2, t);
  const p23 = lerp(piece.c2, piece.to, t);
  const p012 = lerp(p01, p12, t);
  const p123 = lerp(p12, p23, t);
  const mid = onLine(lerp(p012, p123, t));
  return [
    { ...piece, c1: p01, c2: p012, to: mid, end: null },
    { ...piece, from: mid, c1: p123, c2: p23, start: null },
  ];
}

/** A straight line along a side's line, from where one piece leaves to where the next comes back. */
function edgePiece(from: Piece, to: Piece): Piece {
  return {
    from: from.to,
    c1: from.to,
    c2: to.from,
    to: to.from,
    curved: false,
    start: from.end,
    end: to.start,
  };
}

/** Cuts a closed loop of pieces at one side. The same loop if none of it is past the side. */
function cutAtSide(pieces: Piece[], side: Side): Piece[] | null {
  const split: { piece: Piece; outside: boolean }[] = [];
  for (const piece of pieces) {
    let rest = piece;
    let done = 0;
    for (const t of crossings(piece, side)) {
      const [before, after] = splitPiece(rest, (t - done) / (1 - done), side);
      split.push({ piece: before, outside: pastSide(pointAt(before, 0.5), side) > CUT_TOLERANCE });
      rest = after;
      done = t;
    }
    split.push({ piece: rest, outside: pastSide(pointAt(rest, 0.5), side) > CUT_TOLERANCE });
  }
  if (!split.some((s) => s.outside)) {
    return pieces;
  }
  const n = split.length;
  // Start after a piece that is cut off, so the loop ends with the line back along the side.
  const first = split.findIndex((s, i) => !s.outside && split[(i + n - 1) % n].outside);
  if (first === -1) {
    return null;
  }
  const result: Piece[] = [];
  let gap = false;
  for (let k = 0; k < n; k++) {
    const { piece, outside } = split[(first + k) % n];
    if (outside) {
      gap = true;
    } else {
      if (gap && length(sub(piece.from, result[result.length - 1].to)) > CUT_TOLERANCE) {
        result.push(edgePiece(result[result.length - 1], piece));
      }
      gap = false;
      result.push(piece);
    }
  }
  if (length(sub(result[0].from, result[result.length - 1].to)) > CUT_TOLERANCE) {
    result.push(edgePiece(result[result.length - 1], result[0]));
  }
  return result;
}

/**
 * The nodes of a closed loop of pieces. The path's own nodes keep their kind and radius, and
 * their handles where those didn't change. A node where a curve was cut is smooth, so the curve
 * keeps its shape, with no handle on the side of the straight cut; one on a straight line is
 * sharp.
 */
function nodesOf(pieces: Piece[]): PathNode[] {
  const nodes = pieces.map((piece, i) => {
    const before = pieces[(i + pieces.length - 1) % pieces.length];
    const handleIn = before.curved ? sub(before.c2, piece.from) : ZERO;
    const handleOut = piece.curved ? sub(piece.c1, piece.from) : ZERO;
    const own = piece.start ?? before.end;
    const same = (a: Point, b: Point) => length(sub(a, b)) < CUT_TOLERANCE;
    if (own) {
      if (same(own.handleIn, handleIn) && same(own.handleOut, handleOut)) {
        return own;
      }
      const node = { ...own, handleIn, handleOut, mirrored: false };
      return own.mirrored ? keepMirroredIfStill(node) : node;
    }
    if (before.curved || piece.curved) {
      return {
        x: piece.from.x,
        y: piece.from.y,
        smooth: true,
        mirrored: false,
        handleIn,
        handleOut,
      };
    }
    return sharpNode(piece.from);
  });
  // A node exactly where the one before it is adds nothing.
  return nodes.filter((node, i) => {
    const before = nodes[(i + nodes.length - 1) % nodes.length];
    return i === 0 || length(sub(node, before)) > CUT_TOLERANCE;
  });
}

/**
 * Cuts a free-form shape to a rectangle, for a shape that reaches past it: what is outside is
 * cut off along the rectangle's edges, which become straight lines, and curves that stay
 * inside keep their shape. The shape is treated as closed, as a mask is. Returns the same path
 * if nothing reaches past the rectangle, and null if too little is left to enclose an area.
 */
export function clipPath(path: FreePath, rect: Rect): FreePath | null {
  if (!isUsable(path)) {
    return path;
  }
  const sides: Side[] = [
    { axis: 'x', limit: rect.x, past: -1 },
    { axis: 'x', limit: rect.x + rect.width, past: 1 },
    { axis: 'y', limit: rect.y, past: -1 },
    { axis: 'y', limit: rect.y + rect.height, past: 1 },
  ];
  const { nodes } = path;
  const start: Piece[] = segments(path, true).map((segment, i) => ({
    ...segment,
    start: nodes[i],
    end: nodes[(i + 1) % nodes.length],
  }));
  let pieces: Piece[] | null = start;
  for (const side of sides) {
    pieces = cutAtSide(pieces, side);
    if (!pieces) {
      return null;
    }
  }
  if (pieces === start) {
    return path;
  }
  const clipped = nodesOf(pieces);
  return clipped.length >= MIN_NODES ? { nodes: clipped, closed: true } : null;
}

/**
 * Lines worth lining up with: the image's edges and centre lines, and every node's x and y,
 * except the node being moved.
 */
export function snapTargets(path: FreePath, exclude?: number): SnapTargets {
  const others = path.nodes.filter((_, i) => i !== exclude);
  return {
    xs: [0, 50, 100, ...others.map((n) => n.x)],
    ys: [0, 50, 100, ...others.map((n) => n.y)],
  };
}
