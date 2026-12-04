import {
  FreePath,
  isObject,
  Orientation,
  RATIO_PRESETS,
  readOneOf,
  readPath,
  readRect,
} from '../shape-core';
import { MaskRect, MaskShape } from './mask';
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
    shape: readOneOf(data['shape'], SHAPES, 'shape', invalid),
    rect: readRect(data['rect'], 'rect', invalid),
    path: readPath(data['path'], 'path', invalid),
    ratio,
    orientation: readOneOf(data['orientation'], ORIENTATIONS, 'orientation', invalid),
  };
}

function invalid(field: string): MaskJsonError {
  return new MaskJsonError(`The mask's ${field} is missing or invalid.`);
}
