import {
  cssShape,
  DEFAULT_RECT,
  EMPTY_PATH,
  fitToRatio,
  FreePath,
  Orientation,
  orientRatio,
  pathBounds,
  pathFromRect,
  RATIO_PRESETS,
  RatioPreset,
  Size,
  toPercentRatio,
} from '../shape-core';
import {
  clipPath,
  cropStyles,
  CropStyles,
  freeMaskCss,
  maskCss,
  MaskMode,
  MaskRect,
  MaskShape,
} from './mask';

/**
 * Everything that makes up a mask: the shape and its outline, with the ratio settings the
 * rectangle is fitted to. This is also what an undo brings back.
 */
export interface MaskValue {
  shape: MaskShape;
  rect: MaskRect;
  /** The free-form shape. Kept when switching to another shape, so switching back restores it. */
  path: FreePath;
  ratio: RatioPreset;
  orientation: Orientation;
}

/** Earlier and undone masks, most recent last. */
export interface MaskHistory {
  undo: readonly MaskValue[];
  redo: readonly MaskValue[];
}

export const DEFAULT_MASK: MaskValue = {
  shape: 'rect',
  rect: DEFAULT_RECT,
  path: EMPTY_PATH,
  ratio: RATIO_PRESETS[0],
  orientation: 'landscape',
};

export const EMPTY_HISTORY: MaskHistory = { undo: [], redo: [] };

/** The mask's ratio, expressed as percent width / percent height for an image of this size. */
export function percentRatio(mask: MaskValue, image: Size): number | null {
  return toPercentRatio(
    orientRatio(mask.ratio.value, mask.orientation),
    image.width / image.height,
  );
}

/**
 * A fresh mask for a newly opened image, keeping the shape and ratio settings of `previous`.
 */
export function initialMask(image: Size, previous: MaskValue = DEFAULT_MASK): MaskValue {
  const rect = fitToRatio(DEFAULT_RECT, percentRatio(previous, image));
  return {
    ...previous,
    rect,
    path: previous.shape === 'free' ? pathFromRect(rect) : EMPTY_PATH,
  };
}

/** The area the mask covers: the rectangle, or the box around the free-form shape. */
export function maskArea(mask: MaskValue, image: Size): MaskRect | null {
  return mask.shape === 'free' ? pathBounds(mask.path, image) : mask.rect;
}

/** The `clip-path` that cuts the mask out of the image in place. */
export function maskClipPath(mask: MaskValue, image: Size): string {
  return mask.shape === 'free'
    ? cssShape(mask.path, undefined, image)
    : clipPath(mask.rect, mask.shape);
}

export interface MaskCrop extends CropStyles {
  /** A free-form shape is cut out of its bounding box after scaling it to fill the frame. */
  clipPath: string | null;
}

/** How to place the image so only the mask's area fills its frame, or null without a shape. */
export function maskCrop(mask: MaskValue, image: Size): MaskCrop | null {
  const area = maskArea(mask, image);
  if (!area) {
    return null;
  }
  return {
    ...cropStyles(area, image.width, image.height),
    clipPath: mask.shape === 'free' ? cssShape(mask.path, area, image) : null,
  };
}

/** The CSS a developer can copy to apply the mask. */
export function maskValueCss(mode: MaskMode, mask: MaskValue, image: Size): string {
  return mask.shape === 'free'
    ? freeMaskCss(mode, mask.path, image.width, image.height)
    : maskCss(mode, mask.rect, image.width, image.height, mask.shape);
}
