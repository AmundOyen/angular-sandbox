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

/** How many edits can be undone. */
const HISTORY_LIMIT = 100;

/**
 * Everything an undo brings back: the shape and its outline, with the ratio settings the
 * rectangle was fitted to. The preview mode and snapping are view settings, so they're left out.
 */
interface MaskSnapshot {
  shape: MaskShape;
  rect: MaskRect;
  path: FreePath;
  ratio: RatioPreset;
  orientation: Orientation;
}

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

  private readonly undoStack = signal<MaskSnapshot[]>([]);
  private readonly redoStack = signal<MaskSnapshot[]>([]);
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
    if (!preset || preset === this.ratio()) {
      return;
    }
    const before = this.snapshot();
    this.ratio.set(preset);
    this.rect.update((rect) => fitToRatio(rect, this.percentRatio()));
    this.record(before);
  }

  setShape(shape: MaskShape): void {
    const previous = this.shape();
    if (shape === previous) {
      return;
    }
    const before = this.snapshot();
    this.shape.set(shape);
    this.record(before);
    // Start the free-form shape from the outline the user already has, ready to edit.
    if (shape === 'free' && this.path().nodes.length === 0) {
      this.path.set(
        previous === 'circle' ? pathFromEllipse(this.rect()) : pathFromRect(this.rect()),
      );
    }
  }

  /**
   * Records `before` as the path to return to on undo, after the path has been changed from it.
   * Drags change the path many times and record once, when they end.
   */
  recordPathEdit(before: FreePath): void {
    if (before !== this.path()) {
      this.record({ ...this.snapshot(), path: before });
    }
  }

  /** Records `before` as the rectangle to return to on undo, like {@link recordPathEdit}. */
  recordRectEdit(before: MaskRect): void {
    if (before !== this.rect()) {
      this.record({ ...this.snapshot(), rect: before });
    }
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
    this.redoStack.update((redo) => [...redo, this.snapshot()]);
    this.restore(stack[stack.length - 1]);
    this.undoStack.set(stack.slice(0, -1));
  }

  redo(): void {
    const stack = this.redoStack();
    if (stack.length === 0) {
      return;
    }
    this.undoStack.update((undo) => [...undo, this.snapshot()]);
    this.restore(stack[stack.length - 1]);
    this.redoStack.set(stack.slice(0, -1));
  }

  private snapshot(): MaskSnapshot {
    return {
      shape: this.shape(),
      rect: this.rect(),
      path: this.path(),
      ratio: this.ratio(),
      orientation: this.orientation(),
    };
  }

  private restore(snapshot: MaskSnapshot): void {
    this.shape.set(snapshot.shape);
    this.rect.set(snapshot.rect);
    this.path.set(snapshot.path);
    this.ratio.set(snapshot.ratio);
    this.orientation.set(snapshot.orientation);
  }

  /** Adds a state to return to on undo, and forgets what could be redone. */
  private record(before: MaskSnapshot): void {
    this.undoStack.update((stack) => [...stack, before].slice(-HISTORY_LIMIT));
    this.redoStack.set([]);
  }

  setOrientation(orientation: Orientation): void {
    const image = this.image();
    if (orientation === this.orientation()) {
      return;
    }
    const before = this.snapshot();
    this.orientation.set(orientation);
    if (image) {
      // Turn the current area rather than refit it, so flipping back and forth doesn't shrink it.
      const turned = turnRect(this.rect(), image.width / image.height);
      this.rect.set(fitToRatio(turned, this.percentRatio()));
    }
    this.record(before);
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
