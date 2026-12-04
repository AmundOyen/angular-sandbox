import { cssShape, FreePath, pathBounds, Rect, ShapeKind } from '../shape-core';

/** A rectangle in percent of the image's width and height (0–100). */
export type MaskRect = Rect;

export type MaskMode = 'crop' | 'clip';

/**
 * The outline of the visible area. A circle is an ellipse filling the selected rectangle,
 * so it is round at 1:1 and oval at any other ratio. A free-form shape is drawn node by node.
 */
export type MaskShape = ShapeKind;

/** Rounds to two decimals and drops trailing zeros, for readable CSS. */
function fmt(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

/**
 * `clip-path` value that hides everything outside the area, leaving the image in place.
 * A circle is drawn as an ellipse because at 1:1 its radii are a pixel square, not a percent
 * square, and at any other ratio it is an oval.
 */
export function clipPath(rect: MaskRect, shape: MaskShape = 'rect'): string {
  if (shape === 'circle') {
    const rx = fmt(rect.width / 2);
    const ry = fmt(rect.height / 2);
    const cx = fmt(rect.x + rect.width / 2);
    const cy = fmt(rect.y + rect.height / 2);
    return `ellipse(${rx}% ${ry}% at ${cx}% ${cy}%)`;
  }
  const top = fmt(rect.y);
  const right = fmt(100 - rect.x - rect.width);
  const bottom = fmt(100 - rect.y - rect.height);
  const left = fmt(rect.x);
  return `inset(${top}% ${right}% ${bottom}% ${left}%)`;
}

export interface CropStyles {
  /** For the container: the selected area's pixel aspect ratio. */
  aspectRatio: string;
  /** For the image inside the container. */
  width: string;
  left: string;
  top: string;
}

/**
 * Styles that scale the selected area to fill an `overflow: hidden` container. The image is
 * sized relative to the container width and offset so the area's top-left corner is at 0,0.
 */
export function cropStyles(rect: MaskRect, imageWidth: number, imageHeight: number): CropStyles {
  return {
    aspectRatio: `${fmt((rect.width * imageWidth) / 100)} / ${fmt((rect.height * imageHeight) / 100)}`,
    width: `${fmt((100 / rect.width) * 100)}%`,
    left: `${fmt((-rect.x / rect.width) * 100)}%`,
    top: `${fmt((-rect.y / rect.height) * 100)}%`,
  };
}

/** The CSS a developer can copy to apply the mask. */
export function maskCss(
  mode: MaskMode,
  rect: MaskRect,
  imageWidth: number,
  imageHeight: number,
  shape: MaskShape = 'rect',
): string {
  if (mode === 'clip') {
    return `.masked-image {\n  clip-path: ${clipPath(rect, shape)};\n}\n`;
  }
  const crop = cropStyles(rect, imageWidth, imageHeight);
  return [
    '.masked-image {',
    '  position: relative;',
    '  overflow: hidden;',
    `  aspect-ratio: ${crop.aspectRatio};`,
    ...(shape === 'circle' ? ['  border-radius: 50%;'] : []),
    '}',
    '',
    '.masked-image img {',
    '  position: absolute;',
    '  max-width: none;',
    `  width: ${crop.width};`,
    `  left: ${crop.left};`,
    `  top: ${crop.top};`,
    '}',
    '',
  ].join('\n');
}

/**
 * The CSS a developer can copy to apply a free-form mask. Clipping keeps the image in place;
 * cropping scales the shape's bounding box to fill the element and clips the shape inside it.
 */
export function freeMaskCss(
  mode: MaskMode,
  path: FreePath,
  imageWidth: number,
  imageHeight: number,
): string {
  const size = { width: imageWidth, height: imageHeight };
  const bounds = pathBounds(path, size);
  if (!bounds) {
    return '';
  }
  if (mode === 'clip') {
    return `.masked-image {\n  clip-path: ${cssShape(path, undefined, size)};\n}\n`;
  }
  const crop = cropStyles(bounds, imageWidth, imageHeight);
  return [
    '.masked-image {',
    '  position: relative;',
    '  overflow: hidden;',
    `  aspect-ratio: ${crop.aspectRatio};`,
    `  clip-path: ${cssShape(path, bounds, size)};`,
    '}',
    '',
    '.masked-image img {',
    '  position: absolute;',
    '  max-width: none;',
    `  width: ${crop.width};`,
    `  left: ${crop.left};`,
    `  top: ${crop.top};`,
    '}',
    '',
  ].join('\n');
}
