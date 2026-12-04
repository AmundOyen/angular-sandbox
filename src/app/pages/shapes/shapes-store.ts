import { DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import {
  Drawing,
  DrawingFit,
  drawingFromJson,
  DrawingHistory,
  drawingToJson,
  EMPTY_DRAWING,
  EMPTY_HISTORY,
} from '../../shape-designer';

export const DRAWING_STORAGE_KEY = 'angular-sandbox.shapes.drawing';

/**
 * How long the drawing must stay the same before it is saved, in milliseconds, so dragging a
 * drawing with images in it doesn't write it out on every frame.
 */
export const SAVE_DELAY = 300;

/**
 * Holds the drawing and how it is being edited. The drawing is saved in `localStorage` shortly
 * after every change, and when the page is left, so it is still there after a reload; the undo
 * history and the selection last for the session. If it is too big to save, `saveFailed` says
 * so.
 */
@Injectable({ providedIn: 'root' })
export class ShapesStore {
  readonly drawing = signal<Drawing>(restoreDrawing());
  readonly history = signal<DrawingHistory>(EMPTY_HISTORY);
  readonly selected = signal<readonly string[]>([]);
  readonly snap = signal(true);
  readonly fit = signal<DrawingFit>('canvas');
  /** Whether images can be added to the drawing. */
  readonly images = signal(true);
  /** Whether the last save failed, most likely because the drawing's images are too big. */
  readonly saveFailed = signal(false);

  private pending: Drawing | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // Not until the drawing changes, so a saved drawing that can't be read (say, from a newer
    // version) isn't replaced by an empty one just by opening the page.
    const restored = this.drawing();
    let changed = false;
    effect(() => {
      const drawing = this.drawing();
      changed ||= drawing !== restored;
      if (changed) {
        this.pending = drawing;
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.flush(), SAVE_DELAY);
      }
    });
    const flush = () => this.flush();
    addEventListener('pagehide', flush);
    inject(DestroyRef).onDestroy(() => {
      removeEventListener('pagehide', flush);
      this.flush();
    });
  }

  /** Saves a change that is waiting to be saved, now. */
  flush(): void {
    clearTimeout(this.timer);
    const drawing = this.pending;
    this.pending = null;
    if (drawing) {
      this.saveFailed.set(!saveDrawing(drawing));
    }
  }
}

/** The saved drawing, or an empty one if there is none or it can't be read. */
function restoreDrawing(): Drawing {
  try {
    const json = localStorage.getItem(DRAWING_STORAGE_KEY);
    return json ? drawingFromJson(json) : EMPTY_DRAWING;
  } catch {
    return EMPTY_DRAWING;
  }
}

/** Whether the drawing could be saved; storage can be full or unavailable (private mode). */
function saveDrawing(drawing: Drawing): boolean {
  try {
    localStorage.setItem(DRAWING_STORAGE_KEY, drawingToJson(drawing));
    return true;
  } catch {
    return false;
  }
}
