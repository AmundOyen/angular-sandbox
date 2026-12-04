import { effect, Injectable, signal } from '@angular/core';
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
 * Holds the drawing and how it is being edited. The drawing is saved in `localStorage` after
 * every change, so it is still there after a reload; the undo history and the selection last
 * for the session.
 */
@Injectable({ providedIn: 'root' })
export class ShapesStore {
  readonly drawing = signal<Drawing>(restoreDrawing());
  readonly history = signal<DrawingHistory>(EMPTY_HISTORY);
  readonly selected = signal<readonly string[]>([]);
  readonly snap = signal(true);
  readonly fit = signal<DrawingFit>('canvas');

  constructor() {
    // Not until the drawing changes, so a saved drawing that can't be read (say, from a newer
    // version) isn't replaced by an empty one just by opening the page.
    const restored = this.drawing();
    let changed = false;
    effect(() => {
      const drawing = this.drawing();
      changed ||= drawing !== restored;
      if (changed) {
        saveDrawing(drawing);
      }
    });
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

function saveDrawing(drawing: Drawing): void {
  try {
    localStorage.setItem(DRAWING_STORAGE_KEY, drawingToJson(drawing));
  } catch {
    // Storage can be unavailable (private mode, quota); the drawing then lasts for the session.
  }
}
