import { inject, Injectable, signal } from '@angular/core';
import {
  DEFAULT_MASK,
  EMPTY_HISTORY,
  initialMask,
  MaskHistory,
  MaskMode,
  MaskValue,
} from '../../image-mask';
import { ImageLoader, LoadedImage } from './image-loader';

/**
 * Holds the image, its mask and the undo history for the rest of the session, so they survive
 * navigating away from the page but not a reload.
 */
@Injectable({ providedIn: 'root' })
export class ImageMaskStore {
  private readonly loader = inject(ImageLoader);

  readonly image = signal<LoadedImage | null>(null);
  readonly mask = signal<MaskValue>(DEFAULT_MASK);
  readonly history = signal<MaskHistory>(EMPTY_HISTORY);
  readonly snap = signal(true);
  readonly mode = signal<MaskMode>('crop');
  readonly error = signal<string | null>(null);
  readonly loading = signal(false);

  async open(file: File): Promise<void> {
    if (!file.type.startsWith('image/')) {
      this.error.set(`"${file.name}" is not an image.`);
      return;
    }
    this.loading.set(true);
    try {
      const image = await this.loader.load(file);
      this.release();
      this.image.set(image);
      // Keep the shape and ratio the user picked, fitted to the new image.
      this.mask.update((mask) => initialMask(image, mask));
      this.history.set(EMPTY_HISTORY);
      this.error.set(null);
    } catch {
      this.error.set(`"${file.name}" could not be read as an image.`);
    } finally {
      this.loading.set(false);
    }
  }

  remove(): void {
    this.release();
    this.image.set(null);
    this.mask.update((mask) => ({ ...mask, rect: DEFAULT_MASK.rect, path: DEFAULT_MASK.path }));
    this.history.set(EMPTY_HISTORY);
    this.error.set(null);
  }

  private release(): void {
    const image = this.image();
    if (image) {
      this.loader.release(image);
    }
  }
}
