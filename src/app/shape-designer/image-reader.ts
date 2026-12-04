import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { ImageSource } from './drawing';

/** The longest side an added image keeps, in pixels; a bigger one is scaled down. */
export const MAX_IMAGE_SIDE = 2048;

/** Files up to this size, of a type every browser shows, are kept as they are. */
const KEEP_BYTES = 1_000_000;
const KEPT_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

/** The size an image is scaled down to, if either side is longer than `max`. */
export function fitImageSize(width: number, height: number, max = MAX_IMAGE_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Reads image files into `data:` URLs for image layers, which a drawing saved in the browser or
 * a file can hold. A small PNG, JPEG, GIF or WebP file is kept as it is; anything bigger, or of
 * another type such as SVG, is drawn at most {@link MAX_IMAGE_SIDE} pixels wide and high and
 * encoded as WebP (or PNG, where the browser can't write WebP), keeping transparency.
 *
 * A separate service, so tests can fake it.
 */
@Injectable({ providedIn: 'root' })
export class ImageReader {
  private readonly document = inject(DOCUMENT);

  async read(file: File): Promise<ImageSource> {
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const { naturalWidth, naturalHeight } = image;
      if (!naturalWidth || !naturalHeight) {
        throw new Error(`${file.name} has no size`);
      }
      const { width, height } = fitImageSize(naturalWidth, naturalHeight);
      if (width === naturalWidth && KEPT_TYPES.includes(file.type) && file.size <= KEEP_BYTES) {
        return { src: await readAsDataUrl(file), width, height, name: file.name };
      }
      const canvas = this.document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) {
        throw new Error('No 2D canvas');
      }
      context.drawImage(image, 0, 0, width, height);
      return { src: canvas.toDataURL('image/webp', 0.9), width, height, name: file.name };
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
