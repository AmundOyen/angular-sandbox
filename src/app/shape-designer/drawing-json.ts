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
import { Drawing, MAX_ARTBOARD_SIZE, MAX_STROKE_WIDTH, Shape } from './drawing';

/** Identifies a drawing file, so other JSON is rejected with a clear message. */
const FORMAT = 'shape-drawing';
const VERSION = 1;

const KINDS: readonly ShapeKind[] = ['rect', 'circle', 'free'];
const ORIENTATIONS: readonly Orientation[] = ['landscape', 'portrait'];
const COLOR = /^#[0-9a-f]{6}$/i;

/**
 * A shape as stored in a file. Positions are in percent of the artboard; stroke widths and
 * rounded corner radii are in artboard pixels. The ratio is stored by its preset id.
 */
export interface ShapeFile {
  id: string;
  name: string;
  kind: ShapeKind;
  rect: Rect;
  path: FreePath;
  ratio: string;
  orientation: Orientation;
  fill: string | null;
  stroke: string | null;
  strokeWidth: number;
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
    })),
  };
  return JSON.stringify(file, null, 2) + '\n';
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
  return {
    id: readText(value['id'], `${field}.id`),
    name: readText(value['name'], `${field}.name`),
    kind: readOneOf(value['kind'], KINDS, `${field}.kind`, invalid),
    rect: readRect(value['rect'], `${field}.rect`, invalid),
    path: readPath(value['path'], `${field}.path`, invalid),
    ratio,
    orientation: readOneOf(value['orientation'], ORIENTATIONS, `${field}.orientation`, invalid),
    fill: readColor(value['fill'], `${field}.fill`),
    stroke: readColor(value['stroke'], `${field}.stroke`),
    strokeWidth,
  };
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
