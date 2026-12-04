import {
  FreePath,
  isNumber,
  isObject,
  Orientation,
  RATIO_PRESETS,
  readOneOf,
  readPath,
  readRect,
  Rect,
  ShapeKind,
} from '../shape-core';
import {
  Drawing,
  ImageMask,
  LayerKind,
  MAX_ARTBOARD_SIZE,
  MAX_STROKE_WIDTH,
  Shape,
  ShapeImage,
} from './drawing';

/** Identifies a drawing file, so other JSON is rejected with a clear message. */
const FORMAT = 'shape-drawing';
const VERSION = 1;

const SHAPE_KINDS: readonly ShapeKind[] = ['rect', 'circle', 'free'];
const LAYER_KINDS: readonly LayerKind[] = [...SHAPE_KINDS, 'image'];
const ORIENTATIONS: readonly Orientation[] = ['landscape', 'portrait'];
const COLOR = /^#[0-9a-f]{6}$/i;
/** Only pictures a browser shows without fetching anything: no links, no SVG. */
const IMAGE_DATA_URL = /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
/** The largest image side, in pixels. */
const MAX_IMAGE_SIZE = 20000;
/** How far an image's position and size, in percent of the artboard, may go: far past anything the editor makes. */
const MAX_IMAGE_REACH = 1_000_000;

/**
 * A shape as stored in a file. Positions are in percent of the artboard; stroke widths and
 * rounded corner radii are in artboard pixels. The ratio is stored by its preset id.
 */
export interface ShapeFile {
  id: string;
  name: string;
  kind: LayerKind;
  rect: Rect;
  path: FreePath;
  ratio: string;
  orientation: Orientation;
  fill: string | null;
  stroke: string | null;
  strokeWidth: number;
  /** Only for an image: the picture as a `data:` URL, and its mask in percent of it. */
  image?: ShapeImage;
}

/** A drawing as stored in a file, shapes bottom first. */
export interface DrawingFile {
  format: typeof FORMAT;
  version: typeof VERSION;
  width: number;
  height: number;
  background: string | null;
  shapes: ShapeFile[];
}

/** The drawing as pretty-printed JSON, ready to save to a file. */
export function drawingToJson(drawing: Drawing): string {
  const file: DrawingFile = {
    format: FORMAT,
    version: VERSION,
    width: drawing.width,
    height: drawing.height,
    background: drawing.background,
    // Field by field, so files keep one order and hold nothing but the format.
    shapes: drawing.shapes.map((shape) => ({
      id: shape.id,
      name: shape.name,
      kind: shape.kind,
      rect: shape.rect,
      path: shape.path,
      ratio: shape.ratio.id,
      orientation: shape.orientation,
      fill: shape.fill,
      stroke: shape.stroke,
      strokeWidth: shape.strokeWidth,
      ...(shape.kind === 'image' && shape.image ? { image: imageFile(shape.image) } : {}),
    })),
  };
  return JSON.stringify(file, null, 2) + '\n';
}

function imageFile(image: ShapeImage): ShapeImage {
  const { src, width, height, mask } = image;
  return {
    src,
    width,
    height,
    mask: mask && { kind: mask.kind, rect: mask.rect, path: mask.path },
  };
}

/** Thrown for text that isn't a drawing file this version can read. */
export class DrawingJsonError extends Error {
  override readonly name = 'DrawingJsonError';
}

/** Reads a drawing saved by {@link drawingToJson}, checking every field. */
export function drawingFromJson(json: string): Drawing {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new DrawingJsonError('The file is not valid JSON.');
  }
  if (!isObject(data) || data['format'] !== FORMAT) {
    throw new DrawingJsonError('The file is not a shape drawing.');
  }
  if (data['version'] !== VERSION) {
    throw new DrawingJsonError(
      `Drawing files of version ${String(data['version'])} aren't supported.`,
    );
  }
  if (!Array.isArray(data['shapes'])) {
    throw invalid('shapes');
  }
  const shapes = data['shapes'].map((shape, i) => readShape(shape, `shapes[${i}]`));
  if (new Set(shapes.map((shape) => shape.id)).size !== shapes.length) {
    throw new DrawingJsonError('Two shapes in the drawing have the same id.');
  }
  return {
    width: readSize(data['width'], 'width'),
    height: readSize(data['height'], 'height'),
    background: readColor(data['background'], 'background'),
    shapes,
  };
}

function readShape(value: unknown, field: string): Shape {
  if (!isObject(value)) {
    throw invalid(field);
  }
  const ratio = RATIO_PRESETS.find((preset) => preset.id === value['ratio']);
  if (!ratio) {
    throw new DrawingJsonError(`Unknown aspect ratio "${String(value['ratio'])}" in ${field}.`);
  }
  const strokeWidth = value['strokeWidth'];
  if (!isNumber(strokeWidth) || strokeWidth < 0 || strokeWidth > MAX_STROKE_WIDTH) {
    throw invalid(`${field}.strokeWidth`);
  }
  const kind = readOneOf(value['kind'], LAYER_KINDS, `${field}.kind`, invalid);
  return {
    id: readText(value['id'], `${field}.id`),
    name: readText(value['name'], `${field}.name`),
    kind,
    // An image may reach past the artboard's edges.
    rect:
      kind === 'image'
        ? readImageRect(value['rect'], `${field}.rect`)
        : readRect(value['rect'], `${field}.rect`, invalid),
    path: readPath(value['path'], `${field}.path`, invalid),
    ratio,
    orientation: readOneOf(value['orientation'], ORIENTATIONS, `${field}.orientation`, invalid),
    fill: readColor(value['fill'], `${field}.fill`),
    stroke: readColor(value['stroke'], `${field}.stroke`),
    strokeWidth,
    ...(kind === 'image' ? { image: readImage(value['image'], `${field}.image`) } : {}),
  };
}

function readImage(value: unknown, field: string): ShapeImage {
  if (!isObject(value)) {
    throw invalid(field);
  }
  const src = value['src'];
  if (typeof src !== 'string' || !IMAGE_DATA_URL.test(src)) {
    throw new DrawingJsonError(
      `The drawing's ${field}.src must be a PNG, JPEG, GIF or WebP image as a data URL.`,
    );
  }
  return {
    src,
    width: readImageSize(value['width'], `${field}.width`),
    height: readImageSize(value['height'], `${field}.height`),
    mask: value['mask'] === null ? null : readMask(value['mask'], `${field}.mask`),
  };
}

function readMask(value: unknown, field: string): ImageMask {
  if (!isObject(value)) {
    throw invalid(field);
  }
  return {
    kind: readOneOf(value['kind'], SHAPE_KINDS, `${field}.kind`, invalid),
    rect: readRect(value['rect'], `${field}.rect`, invalid),
    path: readPath(value['path'], `${field}.path`, invalid),
  };
}

/** Where an image lies in percent of the artboard, which may be past its edges. */
function readImageRect(value: unknown, field: string): Rect {
  if (!isObject(value)) {
    throw invalid(field);
  }
  const [x, y, width, height] = ['x', 'y', 'width', 'height'].map((key) => {
    const n = value[key];
    if (!isNumber(n) || Math.abs(n) > MAX_IMAGE_REACH) {
      throw invalid(`${field}.${key}`);
    }
    return n;
  });
  if (width <= 0 || height <= 0) {
    throw invalid(field);
  }
  return { x, y, width, height };
}

function readImageSize(value: unknown, field: string): number {
  if (!isNumber(value) || !Number.isInteger(value) || value < 1 || value > MAX_IMAGE_SIZE) {
    throw invalid(field);
  }
  return value;
}

function readSize(value: unknown, field: string): number {
  if (!isNumber(value) || !Number.isInteger(value) || value < 1 || value > MAX_ARTBOARD_SIZE) {
    throw invalid(field);
  }
  return value;
}

/** A `#rrggbb` colour, in lowercase, or null for none. */
function readColor(value: unknown, field: string): string | null {
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string' || !COLOR.test(value)) {
    throw invalid(field);
  }
  return value.toLowerCase();
}

function readText(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw invalid(field);
  }
  return value;
}

function invalid(field: string): DrawingJsonError {
  return new DrawingJsonError(`The drawing's ${field} is missing or invalid.`);
}
