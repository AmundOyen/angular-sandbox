import { FreePath, PathNode } from './free-path';
import { MaskRect, MaskShape, Orientation, Point, RATIO_PRESETS } from './mask';
import { MaskValue } from './mask-value';

/** Identifies a mask file, so other JSON is rejected with a clear message. */
const FORMAT = 'image-mask';
const VERSION = 1;

const SHAPES: readonly MaskShape[] = ['rect', 'circle', 'free'];
const ORIENTATIONS: readonly Orientation[] = ['landscape', 'portrait'];

/**
 * A mask as stored in a file. Positions are in percent of the image, so a mask fits any image;
 * rounded corner radii are in image pixels. The ratio is stored by its preset id.
 */
export interface MaskFile {
  format: typeof FORMAT;
  version: typeof VERSION;
  shape: MaskShape;
  rect: MaskRect;
  path: FreePath;
  ratio: string;
  orientation: Orientation;
}

/** The mask as pretty-printed JSON, ready to save to a file. */
export function maskToJson(mask: MaskValue): string {
  const file: MaskFile = {
    format: FORMAT,
    version: VERSION,
    shape: mask.shape,
    rect: mask.rect,
    path: mask.path,
    ratio: mask.ratio.id,
    orientation: mask.orientation,
  };
  return JSON.stringify(file, null, 2) + '\n';
}

/** Thrown for text that isn't a mask file this version can read. */
export class MaskJsonError extends Error {
  override readonly name = 'MaskJsonError';
}

/** Reads a mask saved by {@link maskToJson}, checking every field. */
export function maskFromJson(json: string): MaskValue {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new MaskJsonError('The file is not valid JSON.');
  }
  if (!isObject(data) || data['format'] !== FORMAT) {
    throw new MaskJsonError('The file is not an image mask.');
  }
  if (data['version'] !== VERSION) {
    throw new MaskJsonError(`Mask files of version ${String(data['version'])} aren't supported.`);
  }
  const ratio = RATIO_PRESETS.find((preset) => preset.id === data['ratio']);
  if (!ratio) {
    throw new MaskJsonError(`Unknown aspect ratio "${String(data['ratio'])}".`);
  }
  return {
    shape: oneOf(data['shape'], SHAPES, 'shape'),
    rect: readRect(data['rect']),
    path: readPath(data['path']),
    ratio,
    orientation: oneOf(data['orientation'], ORIENTATIONS, 'orientation'),
  };
}

function readRect(value: unknown): MaskRect {
  if (!isObject(value)) {
    throw invalid('rect');
  }
  const rect = {
    x: percent(value['x'], 'rect.x'),
    y: percent(value['y'], 'rect.y'),
    width: percent(value['width'], 'rect.width'),
    height: percent(value['height'], 'rect.height'),
  };
  // A little slack for rounding in rectangles that touch the image's edge.
  const inside = rect.x + rect.width <= 100.001 && rect.y + rect.height <= 100.001;
  if (rect.width <= 0 || rect.height <= 0 || !inside) {
    throw invalid('rect');
  }
  return rect;
}

function readPath(value: unknown): FreePath {
  if (!isObject(value) || !Array.isArray(value['nodes']) || typeof value['closed'] !== 'boolean') {
    throw invalid('path');
  }
  return {
    nodes: value['nodes'].map((node, i) => readNode(node, `path.nodes[${i}]`)),
    closed: value['closed'],
  };
}

function readNode(value: unknown, field: string): PathNode {
  if (
    !isObject(value) ||
    typeof value['smooth'] !== 'boolean' ||
    typeof value['mirrored'] !== 'boolean'
  ) {
    throw invalid(field);
  }
  const node: PathNode = {
    x: percent(value['x'], `${field}.x`),
    y: percent(value['y'], `${field}.y`),
    smooth: value['smooth'],
    mirrored: value['mirrored'],
    handleIn: readPoint(value['handleIn'], `${field}.handleIn`),
    handleOut: readPoint(value['handleOut'], `${field}.handleOut`),
  };
  if (value['radius'] !== undefined) {
    const radius = value['radius'];
    if (!isNumber(radius) || radius < 0) {
      throw invalid(`${field}.radius`);
    }
    node.radius = radius;
  }
  return node;
}

function readPoint(value: unknown, field: string): Point {
  if (!isObject(value) || !isNumber(value['x']) || !isNumber(value['y'])) {
    throw invalid(field);
  }
  return { x: value['x'], y: value['y'] };
}

function percent(value: unknown, field: string): number {
  if (!isNumber(value) || value < 0 || value > 100) {
    throw invalid(field);
  }
  return value;
}

function oneOf<T extends string>(value: unknown, options: readonly T[], field: string): T {
  if (!options.includes(value as T)) {
    throw invalid(field);
  }
  return value as T;
}

function invalid(field: string): MaskJsonError {
  return new MaskJsonError(`The mask's ${field} is missing or invalid.`);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}
