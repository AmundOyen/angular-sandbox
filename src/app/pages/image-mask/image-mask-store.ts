import { computed, inject, Injectable, signal } from '@angular/core';
import { EMPTY_PATH, FreePath, pathFromEllipse, pathFromRect } from './free-path';
import { ImageLoader, LoadedImage } from './image-loader';
import {
  DEFAULT_RECT,
  fitToRatio,
  hasOrientation,
  MaskMode,
  MaskRect,
  MaskShape,
  Orientation,
  orientRatio,
  RATIO_PRESETS,
  RatioPreset,
  toPercentRatio,
  turnRect,
} from './mask';

/** How many free-form edits can be undone. */
const HISTORY_LIMIT = 100;

/**
 * Holds the image and its mask for the rest of the session, so they survive navigating
 * away from the page but not a reload.
 */
@Injectable({ providedIn: 'root' })
export class ImageMaskStore {
  private readonly loader = inject(ImageLoader);

  readonly image = signal<LoadedImage | null>(null);
  readonly rect = signal<MaskRect>(DEFAULT_RECT);
  readonly ratio = signal<RatioPreset>(RATIO_PRESETS[0]);
  readonly mode = signal<MaskMode>('crop');
  readonly shape = signal<MaskShape>('rect');
  readonly orientation = signal<Orientation>('landscape');
  readonly error = signal<string | null>(null);
  readonly loading = signal(false);

  /** The free-form shape. Kept when switching to another shape, so switching back restores it. */
  readonly path = signal<FreePath>(EMPTY_PATH);
  /** Whether dragged nodes and handles line up with the image and other nodes. */
  readonly snap = signal(true);

  private readonly undoStack = signal<FreePath[]>([]);
  private readonly redoStack = signal<FreePath[]>([]);
  readonly canUndo = computed(() => this.undoStack().length > 0);
  readonly canRedo = computed(() => this.redoStack().length > 0);

  /** Free-form and 1:1 look the same either way round, so only other ratios can be turned. */
  readonly orientable = computed(() => hasOrientation(this.ratio().value));

  /** The ratio in effect, expressed as percent width / percent height for the current image. */
  readonly percentRatio = computed(() => {
    const image = this.image();
    const value = orientRatio(this.ratio().value, this.orientation());
    return image ? toPercentRatio(value, image.width / image.height) : null;
  });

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
      this.rect.set(fitToRatio(DEFAULT_RECT, this.percentRatio()));
      this.resetPath();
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
    this.rect.set(DEFAULT_RECT);
    this.resetPath();
    this.error.set(null);
  }

  setRatio(id: string): void {
    const preset = RATIO_PRESETS.find((p) => p.id === id);
    if (!preset) {
      return;
    }
    this.ratio.set(preset);
    this.rect.update((rect) => fitToRatio(rect, this.percentRatio()));
  }

  setShape(shape: MaskShape): void {
    const previous = this.shape();
    this.shape.set(shape);
    // Start the free-form shape from the outline the user already has, ready to edit.
    if (shape === 'free' && this.path().nodes.length === 0) {
      this.path.set(
        previous === 'circle' ? pathFromEllipse(this.rect()) : pathFromRect(this.rect()),
      );
    }
  }

  /**
   * Records `before` as the state to return to on undo, after the path has been changed from it.
   * Drags change the path many times and record once, when they end.
   */
  recordPathEdit(before: FreePath): void {
    if (before === this.path()) {
      return;
    }
    this.undoStack.update((stack) => [...stack, before].slice(-HISTORY_LIMIT));
    this.redoStack.set([]);
  }

  /** Replaces the path as one undoable step. */
  editPath(path: FreePath): void {
    const before = this.path();
    this.path.set(path);
    this.recordPathEdit(before);
  }

  undo(): void {
    const stack = this.undoStack();
    if (stack.length === 0) {
      return;
    }
    this.redoStack.update((redo) => [...redo, this.path()]);
    this.path.set(stack[stack.length - 1]);
    this.undoStack.set(stack.slice(0, -1));
  }

  redo(): void {
    const stack = this.redoStack();
    if (stack.length === 0) {
      return;
    }
    this.undoStack.update((undo) => [...undo, this.path()]);
    this.path.set(stack[stack.length - 1]);
    this.redoStack.set(stack.slice(0, -1));
  }

  setOrientation(orientation: Orientation): void {
    const image = this.image();
    if (orientation === this.orientation()) {
      return;
    }
    this.orientation.set(orientation);
    if (image) {
      // Turn the current area rather than refit it, so flipping back and forth doesn't shrink it.
      const turned = turnRect(this.rect(), image.width / image.height);
      this.rect.set(fitToRatio(turned, this.percentRatio()));
    }
  }

  private resetPath(): void {
    this.path.set(this.shape() === 'free' ? pathFromRect(this.rect()) : EMPTY_PATH);
    this.undoStack.set([]);
    this.redoStack.set([]);
  }

  private release(): void {
    const image = this.image();
    if (image) {
      this.loader.release(image);
    }
  }
}
