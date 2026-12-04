import {
  DEFAULT_RECT,
  EMPTY_PATH,
  fitToRatio,
  FreePath,
  isUsable,
  moveRect,
  Orientation,
  orientRatio,
  pathBounds,
  pathFromEllipse,
  pathFromRect,
  Point,
  RATIO_PRESETS,
  RatioPreset,
  Rect,
  rectLines,
  SHAPE_OPTIONS,
  ShapeKind,
  Size,
  SnapTargets,
  svgPathData,
  toPercentRatio,
  translatePath,
  turnRect,
} from '../shape-core';

/** What a layer is: a shape, or an image. */
export type LayerKind = ShapeKind | 'image';

/**
 * The part of an image layer that shows: a rectangle, circle or free-form outline like an image
 * mask's, in percent of the image, so it scales and moves with it. Rounded corner radii are in
 * the image's own pixels.
 */
export interface ImageMask {
  kind: ShapeKind;
  /** The rectangle, or the box a circle fills. */
  rect: Rect;
  /** The outline of a free-form mask. */
  path: FreePath;
}

/** The picture of an image layer, and the part of it that shows. */
export interface ShapeImage {
  /** A PNG, JPEG, GIF or WebP `data:` URL, so a drawing holds everything it shows. */
  src: string;
  /** Its size in pixels, which gives its aspect ratio. */
  width: number;
  height: number;
  /** The part that shows, or null for all of it. */
  mask: ImageMask | null;
}

/** An image to add to a drawing. */
export interface ImageSource {
  /** A PNG, JPEG, GIF or WebP `data:` URL. */
  src: string;
  width: number;
  height: number;
  /** A file name, which names the layer. */
  name?: string;
}

/**
 * A layer on the artboard. A shape is an outline like an image mask's and how it is painted; an
 * image is a picture with a mask of its own. Positions are in percent of the artboard, like a
 * mask's in percent of its image; stroke widths and rounded corner radii are in artboard pixels.
 */
export interface Shape {
  id: string;
  /** Shown in the layers panel. */
  name: string;
  kind: LayerKind;
  /**
   * The rectangle of a rectangle, the box a circle fills, or where an image lies, all of it. A
   * free-form shape keeps one too, a valid one, which it becomes if it is turned into a
   * rectangle before it has an outline.
   */
  rect: Rect;
  /** The outline of a free-form shape. */
  path: FreePath;
  /** The ratio a rectangle or circle keeps while it is resized, or an image's mask. */
  ratio: RatioPreset;
  orientation: Orientation;
  /** Fill colour as `#rrggbb`, or null for none. */
  fill: string | null;
  /** Stroke colour as `#rrggbb`, or null for none. */
  stroke: string | null;
  /** Stroke width in artboard pixels. An image's stroke follows its mask. */
  strokeWidth: number;
  /** The picture of an image layer, and only of one. */
  image?: ShapeImage;
}

/** How a shape is painted. */
export type ShapeStyle = Pick<Shape, 'fill' | 'stroke' | 'strokeWidth'>;

/** What a new shape takes from the shape drawn before it. */
export type ShapeTemplate = ShapeStyle & Pick<Shape, 'ratio' | 'orientation'>;

/** Everything that makes up a drawing. This is also what an undo brings back. */
export interface Drawing {
  /** The artboard's size in pixels. */
  width: number;
  height: number;
  /** The artboard's colour as `#rrggbb`, or null for transparent. */
  background: string | null;
  /** Bottom first: each shape is painted over the ones before it. */
  shapes: readonly Shape[];
}

/** Earlier and undone drawings, most recent last. */
export interface DrawingHistory {
  undo: readonly Drawing[];
  redo: readonly Drawing[];
}

/** Whether a preview or export shows the whole artboard, or only the part the shapes cover. */
export type DrawingFit = 'canvas' | 'content';

export const DEFAULT_TEMPLATE: ShapeTemplate = {
  fill: '#90caf9',
  stroke: '#1565c0',
  strokeWidth: 2,
  ratio: RATIO_PRESETS[0],
  orientation: 'landscape',
};

export const EMPTY_DRAWING: Drawing = {
  width: 800,
  height: 600,
  background: '#ffffff',
  shapes: [],
};

export const EMPTY_HISTORY: DrawingHistory = { undo: [], redo: [] };

/** The largest artboard side, in pixels. */
export const MAX_ARTBOARD_SIZE = 4000;
export const MAX_STROKE_WIDTH = 100;

/** How far a duplicate is placed from its original, in artboard pixels. */
const DUPLICATE_OFFSET = 10;

/** The most of the artboard's width and height a new image takes, in percent. */
const IMAGE_SPACE = 80;
/** The least of the artboard's width or height a new image takes, in percent. */
const MIN_IMAGE_SIZE = 2;

/** All of an image, in percent of it. */
const WHOLE: Rect = { x: 0, y: 0, width: 100, height: 100 };

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Rounds to two decimals and drops trailing zeros, for readable SVG. */
function fmt(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function artboardSize(drawing: Drawing): Size {
  return { width: drawing.width, height: drawing.height };
}

export function kindLabel(kind: LayerKind): string {
  if (kind === 'image') {
    return 'Image';
  }
  return SHAPE_OPTIONS.find((option) => option.id === kind)?.label ?? kind;
}

export function kindIcon(kind: LayerKind): string {
  if (kind === 'image') {
    return 'image';
  }
  return SHAPE_OPTIONS.find((option) => option.id === kind)?.icon ?? 'category';
}

/** The number of an automatic name such as "Circle 3" for that kind, or null for other names. */
function autoNumber(name: string, kind: LayerKind): number | null {
  const match = new RegExp(`^${kindLabel(kind)} (\\d+)$`).exec(name);
  return match ? Number(match[1]) : null;
}

/** "Rectangle 1", "Rectangle 2", …: one more than the highest number of that kind so far. */
export function nextShapeName(kind: LayerKind, shapes: readonly Shape[]): string {
  const numbers = shapes.map((shape) => autoNumber(shape.name, kind) ?? 0);
  return `${kindLabel(kind)} ${Math.max(0, ...numbers) + 1}`;
}

export function createShapeId(): string {
  return `shape-${crypto.randomUUID()}`;
}

/** A new shape on top of the others, named after its kind. Without a rectangle, it gets the default. */
export function createShape(
  drawing: Drawing,
  kind: ShapeKind,
  outline: { rect?: Rect; path?: FreePath },
  template: ShapeTemplate = DEFAULT_TEMPLATE,
): Shape {
  return {
    id: createShapeId(),
    name: nextShapeName(kind, drawing.shapes),
    kind,
    rect: outline.rect ?? DEFAULT_RECT,
    path: outline.path ?? EMPTY_PATH,
    ...template,
  };
}

/**
 * A new image layer on top of the others, named after its file. It keeps the image's size in
 * pixels if that fits in 80% of the artboard and shrinks to fit otherwise; it is centred on
 * `at`, in percent of the artboard, or on the artboard, and kept inside. It shows all of the
 * image, without a stroke.
 */
export function createImageShape(drawing: Drawing, source: ImageSource, at?: Point): Shape {
  const room = IMAGE_SPACE / 100;
  let scale = Math.min(
    1,
    (drawing.width * room) / source.width,
    (drawing.height * room) / source.height,
  );
  // A tiny image grows enough to be seen and picked up.
  const least = MIN_IMAGE_SIZE / 100;
  scale = Math.max(
    scale,
    Math.min((drawing.width * least) / source.width, (drawing.height * least) / source.height),
  );
  const width = Math.min(100, ((source.width * scale) / drawing.width) * 100);
  const height = Math.min(100, ((source.height * scale) / drawing.height) * 100);
  const center = at ?? { x: 50, y: 50 };
  return {
    id: createShapeId(),
    name: imageName(source.name, drawing.shapes),
    kind: 'image',
    rect: moveRect({ x: center.x - width / 2, y: center.y - height / 2, width, height }, 0, 0),
    path: EMPTY_PATH,
    ratio: RATIO_PRESETS[0],
    orientation: 'landscape',
    fill: null,
    stroke: null,
    strokeWidth: DEFAULT_TEMPLATE.strokeWidth,
    image: { src: source.src, width: source.width, height: source.height, mask: null },
  };
}

/** A file name without its extension, or "Image 1", "Image 2", … without one. */
function imageName(fileName: string | undefined, shapes: readonly Shape[]): string {
  const name = (fileName ?? '')
    .replace(/\.[^.]*$/, '')
    .trim()
    .slice(0, 60);
  return name || nextShapeName('image', shapes);
}

/** What a new shape drawn after this one takes from it. */
export function templateOf(shape: Shape): ShapeTemplate {
  const { fill, stroke, strokeWidth, ratio, orientation } = shape;
  return { fill, stroke, strokeWidth, ratio, orientation };
}

export function findShape(drawing: Drawing, id: string | null): Shape | undefined {
  return id === null ? undefined : drawing.shapes.find((shape) => shape.id === id);
}

export function addShape(drawing: Drawing, shape: Shape): Drawing {
  return { ...drawing, shapes: [...drawing.shapes, shape] };
}

export function updateShape(drawing: Drawing, id: string, change: Partial<Shape>): Drawing {
  return {
    ...drawing,
    shapes: drawing.shapes.map((shape) => (shape.id === id ? { ...shape, ...change } : shape)),
  };
}

/** Makes the same change to several shapes, such as a new fill. */
export function updateShapes(
  drawing: Drawing,
  ids: readonly string[],
  change: Partial<Shape>,
): Drawing {
  const set = new Set(ids);
  return {
    ...drawing,
    shapes: drawing.shapes.map((shape) => (set.has(shape.id) ? { ...shape, ...change } : shape)),
  };
}

export function removeShape(drawing: Drawing, id: string): Drawing {
  return removeShapes(drawing, [id]);
}

export function removeShapes(drawing: Drawing, ids: readonly string[]): Drawing {
  const set = new Set(ids);
  return { ...drawing, shapes: drawing.shapes.filter((shape) => !set.has(shape.id)) };
}

/**
 * A copy of a shape just above it, moved a little down and to the right so it can be told apart.
 * Returns the drawing unchanged and no id if there is no such shape.
 */
export function duplicateShape(drawing: Drawing, id: string): { drawing: Drawing; id?: string } {
  const index = drawing.shapes.findIndex((shape) => shape.id === id);
  if (index === -1) {
    return { drawing };
  }
  const original = drawing.shapes[index];
  const copy = moveShapeBy(
    { ...original, id: createShapeId(), name: `${original.name} copy` },
    (DUPLICATE_OFFSET / drawing.width) * 100,
    (DUPLICATE_OFFSET / drawing.height) * 100,
  );
  const shapes = [...drawing.shapes];
  shapes.splice(index + 1, 0, copy);
  return { drawing: { ...drawing, shapes }, id: copy.id };
}

/**
 * Copies of several shapes, each just above its original, and their ids in the same order as
 * `ids`. Unknown ids are skipped.
 */
export function duplicateShapes(
  drawing: Drawing,
  ids: readonly string[],
): { drawing: Drawing; ids: string[] } {
  const copies: string[] = [];
  for (const id of ids) {
    const result = duplicateShape(drawing, id);
    drawing = result.drawing;
    if (result.id) {
      copies.push(result.id);
    }
  }
  return { drawing, ids: copies };
}

/** Moves a shape to a place in the painting order, 0 being the bottom. */
export function moveShapeTo(drawing: Drawing, id: string, index: number): Drawing {
  const from = drawing.shapes.findIndex((shape) => shape.id === id);
  const to = clamp(index, 0, drawing.shapes.length - 1);
  if (from === -1 || from === to) {
    return drawing;
  }
  const shapes = [...drawing.shapes];
  const [shape] = shapes.splice(from, 1);
  shapes.splice(to, 0, shape);
  return { ...drawing, shapes };
}

export type Arrange = 'front' | 'forward' | 'backward' | 'back';

/** Brings a shape forward or to the front, or sends it backward or to the back. */
export function arrangeShape(drawing: Drawing, id: string, arrange: Arrange): Drawing {
  return arrangeShapes(drawing, [id], arrange);
}

/**
 * Brings shapes forward or to the front, or sends them backward or to the back, keeping their
 * order among themselves. Forward, each moves above the next shape that isn't being moved;
 * shapes already at the top stay. Returns the same drawing if nothing can move.
 */
export function arrangeShapes(drawing: Drawing, ids: readonly string[], arrange: Arrange): Drawing {
  const set = new Set(ids);
  const moving = (shape: Shape) => set.has(shape.id);
  let shapes = [...drawing.shapes];
  switch (arrange) {
    case 'front':
      shapes = [...shapes.filter((s) => !moving(s)), ...shapes.filter(moving)];
      break;
    case 'back':
      shapes = [...shapes.filter(moving), ...shapes.filter((s) => !moving(s))];
      break;
    case 'forward':
      // From the top down, so a run of moving shapes moves up together.
      for (let i = shapes.length - 2; i >= 0; i--) {
        if (moving(shapes[i]) && !moving(shapes[i + 1])) {
          [shapes[i], shapes[i + 1]] = [shapes[i + 1], shapes[i]];
        }
      }
      break;
    case 'backward':
      for (let i = 1; i < shapes.length; i++) {
        if (moving(shapes[i]) && !moving(shapes[i - 1])) {
          [shapes[i], shapes[i - 1]] = [shapes[i - 1], shapes[i]];
        }
      }
      break;
  }
  return shapes.every((shape, i) => shape === drawing.shapes[i]) ? drawing : { ...drawing, shapes };
}

/** Moves a shape by a delta in percent, as far as it can go inside the artboard. */
export function moveShapeBy(shape: Shape, dx: number, dy: number): Shape {
  return shape.kind === 'free'
    ? { ...shape, path: translatePath(shape.path, dx, dy) }
    : { ...shape, rect: moveRect(shape.rect, dx, dy) };
}

/** The x and y a shape is moved by: its rectangle, or its nodes, which must stay inside. */
function movedExtent(shape: Shape): { xs: number[]; ys: number[] } {
  if (shape.kind === 'free') {
    return { xs: shape.path.nodes.map((n) => n.x), ys: shape.path.nodes.map((n) => n.y) };
  }
  const { x, y, width, height } = shape.rect;
  return { xs: [x, x + width], ys: [y, y + height] };
}

/**
 * Moves several shapes together by a delta in percent, as far as they can all go inside the
 * artboard, so they keep their places relative to each other. Returns the same drawing if they
 * can't move that way.
 */
export function moveShapes(
  drawing: Drawing,
  ids: readonly string[],
  dx: number,
  dy: number,
): Drawing {
  const set = new Set(ids);
  const extents = drawing.shapes.filter((shape) => set.has(shape.id)).map(movedExtent);
  const xs = extents.flatMap((e) => e.xs);
  const ys = extents.flatMap((e) => e.ys);
  if (xs.length === 0) {
    return drawing;
  }
  const x = clamp(dx, -Math.min(...xs), 100 - Math.max(...xs));
  const y = clamp(dy, -Math.min(...ys), 100 - Math.max(...ys));
  if (x === 0 && y === 0) {
    return drawing;
  }
  return {
    ...drawing,
    shapes: drawing.shapes.map((shape) => (set.has(shape.id) ? moveShapeBy(shape, x, y) : shape)),
  };
}

/** An image's size in pixels. */
export function imageSize(image: ShapeImage): Size {
  return { width: image.width, height: image.height };
}

/**
 * The ratio a layer's rectangle keeps while resized, as percent width / percent height for an
 * artboard of this size: an image's own, so it never stretches, or a shape's ratio.
 */
export function layerRatio(shape: Shape, size: Size): number | null {
  if (shape.image) {
    return toPercentRatio(shape.image.width / shape.image.height, size.width / size.height);
  }
  return shape.kind === 'free' ? null : percentRatio(shape, size);
}

/** The ratio of an image's rectangle or circle mask, as percent width / percent height of it. */
export function maskRatio(shape: Shape): number | null {
  return shape.image ? percentRatio(shape, imageSize(shape.image)) : null;
}

/** Changes the mask of an image layer, such as its rectangle while it is dragged. */
export function updateMask(drawing: Drawing, id: string, change: Partial<ImageMask>): Drawing {
  return {
    ...drawing,
    shapes: drawing.shapes.map((shape) =>
      shape.id === id && shape.image?.mask
        ? withMask(shape, { ...shape.image.mask, ...change })
        : shape,
    ),
  };
}

function withMask(shape: Shape, mask: ImageMask | null): Shape {
  return shape.image ? { ...shape, image: { ...shape.image, mask } } : shape;
}

/**
 * Gives an image layer a mask of a kind, or shows all of it again with null. A new mask covers
 * as much of the image as its ratio allows, so nothing is hidden until it is edited. A mask of
 * another kind stays where it was, like a shape turned into another kind.
 */
export function setImageMask(shape: Shape, kind: ShapeKind | null): Shape {
  const image = shape.image;
  const current = image?.mask ?? null;
  if (!image || (current?.kind ?? null) === kind) {
    return shape;
  }
  if (kind === null) {
    return withMask(shape, null);
  }
  const size = imageSize(image);
  const ratio = percentRatio(shape, size);
  if (!current) {
    const rect = fitToRatio(WHOLE, ratio);
    return withMask(shape, { kind, rect, path: kind === 'free' ? pathFromRect(rect) : EMPTY_PATH });
  }
  if (kind === 'free') {
    const path =
      current.kind === 'circle' ? pathFromEllipse(current.rect) : pathFromRect(current.rect);
    return withMask(shape, { kind, rect: current.rect, path });
  }
  const rect =
    current.kind === 'free'
      ? fitToRatio(pathBounds(current.path, size) ?? current.rect, ratio)
      : current.rect;
  return withMask(shape, { kind, rect, path: EMPTY_PATH });
}

/**
 * The outline of what an image layer shows, in percent of the artboard: its mask placed on the
 * image, or the image's rectangle without one. Rounded corners become artboard pixels.
 */
export function imageOutline(
  shape: Shape,
  size: Size,
): { kind: ShapeKind; rect: Rect; path: FreePath } {
  const image = shape.image;
  const mask = image?.mask;
  if (!image || !mask) {
    return { kind: 'rect', rect: shape.rect, path: EMPTY_PATH };
  }
  const frame = shape.rect;
  const sx = frame.width / 100;
  const sy = frame.height / 100;
  const pixels = (frame.width * size.width) / 100 / image.width;
  return {
    kind: mask.kind,
    rect: {
      x: frame.x + mask.rect.x * sx,
      y: frame.y + mask.rect.y * sy,
      width: mask.rect.width * sx,
      height: mask.rect.height * sy,
    },
    path: {
      ...mask.path,
      nodes: mask.path.nodes.map((node) => ({
        ...node,
        x: frame.x + node.x * sx,
        y: frame.y + node.y * sy,
        handleIn: { x: node.handleIn.x * sx, y: node.handleIn.y * sy },
        handleOut: { x: node.handleOut.x * sx, y: node.handleOut.y * sy },
        ...(node.radius === undefined ? {} : { radius: node.radius * pixels }),
      })),
    },
  };
}

/** The shape's ratio, expressed as percent width / percent height for an artboard of this size. */
export function percentRatio(
  shape: Pick<Shape, 'ratio' | 'orientation'>,
  size: Size,
): number | null {
  return toPercentRatio(
    orientRatio(shape.ratio.value, shape.orientation),
    size.width / size.height,
  );
}

/**
 * The area the shape covers: its rectangle, or the box around a free-form shape. For an image,
 * the part that shows.
 */
export function shapeArea(shape: Shape, size: Size): Rect | null {
  const outline = shape.kind === 'image' ? imageOutline(shape, size) : shape;
  return outline.kind === 'free' ? pathBounds(outline.path, size) : outline.rect;
}

/** The box around several shapes, in percent of the artboard, or null if none has an area. */
export function selectionBounds(drawing: Drawing, ids: readonly string[]): Rect | null {
  const size = artboardSize(drawing);
  const set = new Set(ids);
  const areas = drawing.shapes
    .filter((shape) => set.has(shape.id))
    .map((shape) => shapeArea(shape, size))
    .filter((area): area is Rect => area !== null);
  if (areas.length === 0) {
    return null;
  }
  const left = Math.min(...areas.map((a) => a.x));
  const top = Math.min(...areas.map((a) => a.y));
  const right = Math.max(...areas.map((a) => a.x + a.width));
  const bottom = Math.max(...areas.map((a) => a.y + a.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** The ids of the shapes whose area overlaps a rectangle, bottom first: what a marquee selects. */
export function shapesTouching(drawing: Drawing, rect: Rect): string[] {
  const size = artboardSize(drawing);
  return drawing.shapes
    .filter((shape) => {
      const area = shapeArea(shape, size);
      return (
        !!area &&
        area.x <= rect.x + rect.width &&
        rect.x <= area.x + area.width &&
        area.y <= rect.y + rect.height &&
        rect.y <= area.y + area.height
      );
    })
    .map((shape) => shape.id);
}

/** The edges and centre lines of every shape but the excluded ones, to snap to. */
export function shapeLines(drawing: Drawing, exclude: readonly string[] = []): SnapTargets {
  const size = artboardSize(drawing);
  const set = new Set(exclude);
  const lines = drawing.shapes
    .filter((shape) => !set.has(shape.id))
    .map((shape) => shapeArea(shape, size))
    .filter((area): area is Rect => area !== null)
    .map(rectLines);
  return { xs: lines.flatMap((l) => l.xs), ys: lines.flatMap((l) => l.ys) };
}

/**
 * Turns a shape into another kind, keeping where it is. A rectangle or circle becomes a free-form
 * shape with the same outline, ready to edit node by node; a free-form shape becomes a rectangle
 * or circle filling the box around it. An automatic name follows the new kind.
 */
export function convertShape(
  shape: Shape,
  kind: ShapeKind,
  size: Size,
  others: readonly Shape[],
): Shape {
  // An image's outline is its mask: see setImageMask.
  if (kind === shape.kind || shape.kind === 'image') {
    return shape;
  }
  const name =
    autoNumber(shape.name, shape.kind) === null ? shape.name : nextShapeName(kind, others);
  if (kind === 'free') {
    const path = shape.kind === 'circle' ? pathFromEllipse(shape.rect) : pathFromRect(shape.rect);
    return { ...shape, kind, name, path };
  }
  if (shape.kind === 'free') {
    const bounds = pathBounds(shape.path, size) ?? shape.rect;
    return { ...shape, kind, name, rect: fitToRatio(bounds, percentRatio(shape, size)) };
  }
  return { ...shape, kind, name };
}

/**
 * Sets the ratio of a rectangle or circle, shrinking it around its centre to match. For an image,
 * it is its mask's.
 */
export function setShapeRatio(shape: Shape, ratio: RatioPreset, size: Size): Shape {
  const next = { ...shape, ratio };
  if (next.image) {
    const mask = next.image.mask;
    return mask && mask.kind !== 'free'
      ? withMask(next, { ...mask, rect: fitToRatio(mask.rect, maskRatio(next)) })
      : next;
  }
  return { ...next, rect: fitToRatio(shape.rect, percentRatio(next, size)) };
}

/**
 * Turns a rectangle or circle between portrait and landscape. The current area is turned rather
 * than refitted, so flipping back and forth doesn't shrink it.
 */
export function setShapeOrientation(shape: Shape, orientation: Orientation, size: Size): Shape {
  const next = { ...shape, orientation };
  if (next.image) {
    const mask = next.image.mask;
    if (!mask || mask.kind === 'free') {
      return next;
    }
    const turned = turnRect(mask.rect, next.image.width / next.image.height);
    return withMask(next, { ...mask, rect: fitToRatio(turned, maskRatio(next)) });
  }
  const turned = turnRect(shape.rect, size.width / size.height);
  return { ...next, rect: fitToRatio(turned, percentRatio(next, size)) };
}

/** The furthest right and down the shapes reach, in pixels: the smallest artboard that holds them. */
export function minArtboardSize(drawing: Drawing): Size {
  let right = 0;
  let bottom = 0;
  for (const shape of drawing.shapes) {
    const xs =
      shape.kind === 'free' ? shape.path.nodes.map((n) => n.x) : [shape.rect.x + shape.rect.width];
    const ys =
      shape.kind === 'free' ? shape.path.nodes.map((n) => n.y) : [shape.rect.y + shape.rect.height];
    right = Math.max(right, ...xs);
    bottom = Math.max(bottom, ...ys);
  }
  // A little tolerance, so float error doesn't ask for one pixel more than the shapes need.
  return {
    width: Math.max(1, Math.ceil((right * drawing.width) / 100 - 1e-6)),
    height: Math.max(1, Math.ceil((bottom * drawing.height) / 100 - 1e-6)),
  };
}

/**
 * Changes the artboard's size, keeping each shape's size and position in pixels: the artboard
 * grows or shrinks to the right and bottom. It doesn't shrink past {@link minArtboardSize}, so
 * no shape is cut off.
 */
export function resizeArtboard(drawing: Drawing, width: number, height: number): Drawing {
  const min = minArtboardSize(drawing);
  const w = clamp(Math.round(width), min.width, MAX_ARTBOARD_SIZE);
  const h = clamp(Math.round(height), min.height, MAX_ARTBOARD_SIZE);
  if (w === drawing.width && h === drawing.height) {
    return drawing;
  }
  const sx = drawing.width / w;
  const sy = drawing.height / h;
  const scaleRect = (rect: Rect): Rect => {
    const rw = Math.min(rect.width * sx, 100);
    const rh = Math.min(rect.height * sy, 100);
    return {
      x: clamp(rect.x * sx, 0, 100 - rw),
      y: clamp(rect.y * sy, 0, 100 - rh),
      width: rw,
      height: rh,
    };
  };
  const scalePath = (path: FreePath): FreePath => ({
    ...path,
    nodes: path.nodes.map((node) => ({
      ...node,
      x: clamp(node.x * sx, 0, 100),
      y: clamp(node.y * sy, 0, 100),
      handleIn: { x: node.handleIn.x * sx, y: node.handleIn.y * sy },
      handleOut: { x: node.handleOut.x * sx, y: node.handleOut.y * sy },
    })),
  });
  return {
    ...drawing,
    width: w,
    height: h,
    shapes: drawing.shapes.map((shape) => ({
      ...shape,
      rect: scaleRect(shape.rect),
      path: scalePath(shape.path),
    })),
  };
}

/** SVG paint attributes. */
export interface ShapePaint {
  fill: string;
  stroke: string;
  strokeWidth: number;
}

/** An outline in artboard pixels: a shape's, or what an image shows. */
export type OutlineGraphic =
  | { element: 'rect'; x: number; y: number; width: number; height: number }
  | { element: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  | { element: 'path'; d: string };

/** An image in artboard pixels, cut to an outline, which its stroke follows. */
export interface ImageGraphic {
  element: 'image';
  href: string;
  x: number;
  y: number;
  width: number;
  height: number;
  clip: OutlineGraphic;
}

/** What to draw for a shape, in artboard pixels, for a `viewBox` the artboard's size. */
export type ShapeGraphic = { id: string; paint: ShapePaint } & (OutlineGraphic | ImageGraphic);

/** How to draw a shape, or null while it has nothing to draw, like a single node. */
export function shapeGraphic(shape: Shape, size: Size): ShapeGraphic | null {
  const paint: ShapePaint = {
    fill: shape.fill ?? 'none',
    stroke: shape.stroke ?? 'none',
    strokeWidth: shape.strokeWidth,
  };
  if (shape.kind === 'image') {
    const outline = imageOutline(shape, size);
    const clip = outlineGraphic(outline.kind, outline.rect, outline.path, size);
    if (!shape.image || !clip) {
      return null;
    }
    const sx = size.width / 100;
    const sy = size.height / 100;
    return {
      id: shape.id,
      paint: { ...paint, fill: 'none' },
      element: 'image',
      href: shape.image.src,
      x: fmt(shape.rect.x * sx),
      y: fmt(shape.rect.y * sy),
      width: fmt(shape.rect.width * sx),
      height: fmt(shape.rect.height * sy),
      clip,
    };
  }
  const outline = outlineGraphic(shape.kind, shape.rect, shape.path, size);
  return outline && { id: shape.id, paint, ...outline };
}

/** A rectangle, ellipse or free-form outline in artboard pixels, or null with too few nodes. */
function outlineGraphic(
  kind: ShapeKind,
  rect: Rect,
  path: FreePath,
  size: Size,
): OutlineGraphic | null {
  const sx = size.width / 100;
  const sy = size.height / 100;
  const { x, y, width, height } = rect;
  switch (kind) {
    case 'rect':
      return {
        element: 'rect',
        x: fmt(x * sx),
        y: fmt(y * sy),
        width: fmt(width * sx),
        height: fmt(height * sy),
      };
    case 'circle':
      return {
        element: 'ellipse',
        cx: fmt((x + width / 2) * sx),
        cy: fmt((y + height / 2) * sy),
        rx: fmt((width / 2) * sx),
        ry: fmt((height / 2) * sy),
      };
    case 'free':
      if (path.nodes.length < 2) {
        return null;
      }
      return { element: 'path', d: svgPathData(path, path.closed, size, 'pixels') };
  }
}

/** The box around everything a shape paints, its stroke included, in percent of the artboard. */
function paintedArea(shape: Shape, size: Size): Rect | null {
  const outline = shape.kind === 'image' ? imageOutline(shape, size) : shape;
  let area: Rect | null;
  if (outline.kind !== 'free') {
    area = outline.rect;
  } else {
    area = isUsable(outline.path) ? pathBounds(outline.path, size) : null;
    // Lines and other open shapes: the nodes and handles, which every curve stays within.
    if (!area && outline.path.nodes.length >= 2) {
      const points = outline.path.nodes.flatMap((n) => [
        n,
        { x: n.x + n.handleIn.x, y: n.y + n.handleIn.y },
        { x: n.x + n.handleOut.x, y: n.y + n.handleOut.y },
      ]);
      const xs = points.map((p) => p.x);
      const ys = points.map((p) => p.y);
      area = {
        x: Math.min(...xs),
        y: Math.min(...ys),
        width: Math.max(...xs) - Math.min(...xs),
        height: Math.max(...ys) - Math.min(...ys),
      };
    }
  }
  if (!area) {
    return null;
  }
  const half = shape.stroke ? shape.strokeWidth / 2 : 0;
  const px = (half / size.width) * 100;
  const py = (half / size.height) * 100;
  return {
    x: area.x - px,
    y: area.y - py,
    width: area.width + 2 * px,
    height: area.height + 2 * py,
  };
}

/**
 * The part of the artboard the shapes paint, in artboard pixels, or null without shapes. Whole
 * pixels, so an exported image has a whole size, and never past the artboard's edges.
 */
export function contentBounds(drawing: Drawing): Rect | null {
  const size = artboardSize(drawing);
  const areas = drawing.shapes
    .map((shape) => paintedArea(shape, size))
    .filter((area): area is Rect => area !== null);
  if (areas.length === 0) {
    return null;
  }
  const left = clamp(Math.min(...areas.map((a) => a.x)), 0, 100);
  const top = clamp(Math.min(...areas.map((a) => a.y)), 0, 100);
  const right = clamp(Math.max(...areas.map((a) => a.x + a.width)), 0, 100);
  const bottom = clamp(Math.max(...areas.map((a) => a.y + a.height)), 0, 100);
  // The same tolerance as minArtboardSize, so float error doesn't add a pixel at an edge.
  const x = Math.floor((left * size.width) / 100 + 1e-6);
  const y = Math.floor((top * size.height) / 100 + 1e-6);
  const width = Math.ceil((right * size.width) / 100 - 1e-6) - x;
  const height = Math.ceil((bottom * size.height) / 100 - 1e-6) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
}

/** The part of the artboard to show, in pixels, or null if fitting to content without shapes. */
export function drawingViewBox(drawing: Drawing, fit: DrawingFit): Rect | null {
  return fit === 'content'
    ? contentBounds(drawing)
    : { x: 0, y: 0, width: drawing.width, height: drawing.height };
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function paintAttributes(paint: ShapePaint): string {
  const attrs = [`fill="${paint.fill}"`];
  if (paint.stroke !== 'none') {
    attrs.push(`stroke="${paint.stroke}"`, `stroke-width="${paint.strokeWidth}"`);
  }
  return attrs.join(' ');
}

function outlineElement(outline: OutlineGraphic, attributes: string): string {
  const rest = attributes ? ` ${attributes}` : '';
  switch (outline.element) {
    case 'rect':
      return `<rect x="${outline.x}" y="${outline.y}" width="${outline.width}" height="${outline.height}"${rest}/>`;
    case 'ellipse':
      return `<ellipse cx="${outline.cx}" cy="${outline.cy}" rx="${outline.rx}" ry="${outline.ry}"${rest}/>`;
    case 'path':
      return `<path d="${outline.d}"${rest}/>`;
  }
}

/** The elements that draw a shape; an image is cut out with a clip path called `clipId`. */
function graphicElements(graphic: ShapeGraphic, clipId: string): string[] {
  if (graphic.element !== 'image') {
    return [outlineElement(graphic, paintAttributes(graphic.paint))];
  }
  const lines = [
    `<clipPath id="${clipId}">${outlineElement(graphic.clip, '')}</clipPath>`,
    `<image href="${escapeAttribute(graphic.href)}" x="${graphic.x}" y="${graphic.y}" width="${graphic.width}" height="${graphic.height}" preserveAspectRatio="none" clip-path="url(#${clipId})"/>`,
  ];
  if (graphic.paint.stroke !== 'none') {
    lines.push(outlineElement(graphic.clip, paintAttributes(graphic.paint)));
  }
  return lines;
}

/**
 * The drawing as a standalone SVG document, to copy into a page or save as a file. With `content`,
 * it is cropped to the shapes; without shapes to crop to, it is empty.
 */
export function drawingToSvg(drawing: Drawing, fit: DrawingFit = 'canvas', title = ''): string {
  const box = drawingViewBox(drawing, fit);
  if (!box) {
    return '';
  }
  const size = artboardSize(drawing);
  const viewBox = `${box.x} ${box.y} ${box.width} ${box.height}`;
  const lines = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${box.width}" height="${box.height}" viewBox="${viewBox}">`,
  ];
  if (title) {
    lines.push(`  <title>${escapeAttribute(title)}</title>`);
  }
  if (drawing.background) {
    lines.push(
      `  <rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" fill="${drawing.background}"/>`,
    );
  }
  drawing.shapes.forEach((shape, i) => {
    const graphic = shapeGraphic(shape, size);
    if (graphic) {
      lines.push(...graphicElements(graphic, `clip-${i + 1}`).map((line) => `  ${line}`));
    }
  });
  lines.push('</svg>');
  return lines.join('\n') + '\n';
}
