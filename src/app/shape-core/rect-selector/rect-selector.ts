import {
  Component,
  computed,
  ElementRef,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MIN_SIZE, moveRect, Point, Rect, rectFromPoints, resizeBy, resizeEdge } from '../rect';
import {
  AREA_LINES,
  mergeTargets,
  rectLines,
  snapPoint,
  snapRect,
  SnapTargets,
  snapTolerance,
} from '../snap';

type Corner = 'nw' | 'ne' | 'se' | 'sw';
type Edge = 'n' | 'e' | 's' | 'w';
type Handle = Corner | Edge;

const CORNERS: Corner[] = ['nw', 'ne', 'se', 'sw'];
const ALL_HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

type Drag = (
  | { kind: 'draw'; anchor: Point }
  | { kind: 'move'; origin: Point }
  | { kind: 'corner'; anchor: Point }
  | { kind: 'edge'; edge: Edge }
) & { start: Rect };

/** Keyboard step in percent of the area. */
const STEP = 1;

/**
 * Shows an image with a rectangle the user can draw, move and resize to mark the visible area.
 * Drag on the image to draw a new rectangle, drag inside it to move it, or drag a handle to
 * resize it. When focused, arrow keys move the rectangle and Shift+arrow keys resize it, and
 * Ctrl+Z / Ctrl+Shift+Z ask for undo and redo.
 *
 * With `snap`, a moved rectangle lines up its edges and centre with the area's edges and centre
 * and with `snapLines`, and a dragged edge or corner snaps to them; Alt skips snapping.
 *
 * Without `src` it is an overlay for editing a shape drawn by something else: it fills its host,
 * which its parent sizes and places, shows no shade, and lets clicks outside the rectangle through
 * to what is below instead of drawing a new one. A press on the rectangle with Shift, Ctrl or Cmd
 * held goes through too, so the page can use it to add to or take from a selection. Without
 * `movable`, every press on the rectangle goes through, so the page can move it its own way;
 * its handles and the arrow keys still work.
 */
@Component({
  selector: 'app-rect-selector',
  templateUrl: './rect-selector.html',
  styleUrl: './rect-selector.scss',
  host: { '[class.overlay]': 'overlay()' },
})
export class RectSelector {
  readonly src = input<string>();
  readonly alt = input('');
  /** What the rectangle is, for screen readers. */
  readonly label = input('Visible area');
  /** Width / height of the rectangle in percent space, or null for free-form. */
  readonly ratio = input<number | null>(null);
  /** Shows the visible area as an ellipse filling the rectangle. */
  readonly round = input(false);
  readonly rect = model.required<Rect>();
  /** Whether dragging lines the rectangle up with the area and `snapLines`. */
  readonly snap = input(false);
  /** More lines to snap to, such as the edges and centres of other shapes. */
  readonly snapLines = input<SnapTargets | null>(null);
  /** Whether dragging the rectangle moves it; otherwise the press goes through to the page. */
  readonly movable = input(true);

  /** Emits the rectangle as it was before a finished edit, so the edit can be undone. */
  readonly edited = output<Rect>();
  readonly undo = output<void>();
  readonly redo = output<void>();

  protected readonly keyHelp = 'Arrow keys move it, Shift and arrow keys resize it, Ctrl+Z undoes.';

  protected readonly overlay = computed(() => !this.src());

  protected readonly box = computed(() => {
    const { x, y, width, height } = this.rect();
    return { left: `${x}%`, top: `${y}%`, width: `${width}%`, height: `${height}%` };
  });

  /** The lines being snapped to while dragging, shown as guides. */
  protected readonly guides = signal<{ x: number | null; y: number | null }>({ x: null, y: null });

  /** Edge handles can't keep a ratio on their own, so only corners are shown with one. */
  protected readonly handles = computed(() => (this.ratio() === null ? ALL_HANDLES : CORNERS));

  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private readonly selection = viewChild.required<ElementRef<HTMLElement>>('selection');
  private drag: Drag | null = null;

  protected startDraw(event: PointerEvent): void {
    if (event.button !== 0 || this.overlay()) {
      return;
    }
    const anchor = this.toPoint(event);
    this.begin(event, { kind: 'draw', anchor, start: this.rect() });
    this.rect.set(rectFromPoints(anchor, anchor, this.ratio()));
  }

  protected startMove(event: PointerEvent): void {
    if (event.button !== 0) {
      return;
    }
    if (this.overlay() && (event.shiftKey || event.ctrlKey || event.metaKey || !this.movable())) {
      return;
    }
    event.stopPropagation();
    this.begin(event, { kind: 'move', origin: this.toPoint(event), start: this.rect() });
  }

  protected startResize(event: PointerEvent, handle: Handle): void {
    if (event.button !== 0) {
      return;
    }
    event.stopPropagation();
    const { x, y, width, height } = this.rect();
    if (handle.length === 2) {
      // The opposite corner stays put.
      const anchor = {
        x: handle.includes('w') ? x + width : x,
        y: handle.includes('n') ? y + height : y,
      };
      this.begin(event, { kind: 'corner', anchor, start: this.rect() });
    } else {
      this.begin(event, { kind: 'edge', edge: handle as Edge, start: this.rect() });
    }
  }

  protected onPointerMove(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag) {
      return;
    }
    const raw = this.toPoint(event);
    const tolerance = this.snapTolerance(event);
    const targets = mergeTargets(AREA_LINES, this.snapLines());
    // A dragged corner or edge follows the pointer, snapped to the nearest lines.
    const point = tolerance ? snapPoint(raw, targets, tolerance).point : raw;
    let rect: Rect;
    switch (drag.kind) {
      case 'draw':
        rect = rectFromPoints(drag.anchor, point, this.ratio());
        break;
      case 'move': {
        const moved = moveRect(drag.start, raw.x - drag.origin.x, raw.y - drag.origin.y);
        const snap = tolerance ? snapRect(moved, targets, tolerance) : null;
        rect = snap ? moveRect(moved, snap.dx, snap.dy) : moved;
        break;
      }
      case 'corner':
        rect = this.atLeastMinSize(rectFromPoints(drag.anchor, point, this.ratio()));
        break;
      case 'edge':
        rect = resizeEdge(this.rect(), drag.edge, point);
        break;
    }
    this.rect.set(rect);
    // Only lines the rectangle ended up on: a ratio or the area's edge can pull it away.
    this.guides.set(tolerance ? alignedLines(rect, targets) : { x: null, y: null });
  }

  protected onPointerUp(): void {
    const drag = this.drag;
    this.drag = null;
    this.guides.set({ x: null, y: null });
    // A click without a drag shouldn't wipe out the current selection.
    if (drag?.kind === 'draw') {
      const { width, height } = this.rect();
      if (width < MIN_SIZE || height < MIN_SIZE) {
        this.rect.set(drag.start);
      }
    }
    if (drag && !sameRect(drag.start, this.rect())) {
      this.edited.emit(drag.start);
    }
  }

  protected onKeydown(event: KeyboardEvent): void {
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y')) {
      event.preventDefault();
      if (key === 'y' || event.shiftKey) {
        this.redo.emit();
      } else {
        this.undo.emit();
      }
      return;
    }
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-STEP, 0],
      ArrowRight: [STEP, 0],
      ArrowUp: [0, -STEP],
      ArrowDown: [0, STEP],
    };
    const step = delta[event.key];
    if (!step) {
      return;
    }
    event.preventDefault();
    const [dx, dy] = step;
    const before = this.rect();
    this.rect.set(
      event.shiftKey ? resizeBy(before, dx, dy, this.ratio()) : moveRect(before, dx, dy),
    );
    // Each key press is its own undo step.
    if (!sameRect(before, this.rect())) {
      this.edited.emit(before);
    }
  }

  private begin(event: PointerEvent, drag: Drag): void {
    this.drag = drag;
    // Focus the selection, so the keyboard shortcuts work right after using the mouse, without
    // the focus ring meant for keyboard users.
    this.selection().nativeElement.focus({ preventScroll: true, focusVisible: false });
    (event.target as Element).setPointerCapture?.(event.pointerId);
    event.preventDefault();
  }

  private toPoint(event: PointerEvent): Point {
    const box = this.stage().nativeElement.getBoundingClientRect();
    return {
      x: box.width ? ((event.clientX - box.left) / box.width) * 100 : 0,
      y: box.height ? ((event.clientY - box.top) / box.height) * 100 : 0,
    };
  }

  /** The tolerance for snapping, or null if snapping is off, Alt is held or nothing is shown. */
  private snapTolerance(event: PointerEvent): Point | null {
    const box = this.stage().nativeElement.getBoundingClientRect();
    return this.snap() && !event.altKey && box.width && box.height ? snapTolerance(box) : null;
  }

  /** Dragging a corner onto its anchor would collapse the rectangle; keep the last usable one. */
  private atLeastMinSize(rect: Rect): Rect {
    return rect.width < MIN_SIZE || rect.height < MIN_SIZE ? this.rect() : rect;
  }
}

/** A vertical and a horizontal target line that one of the rectangle's lines lies on, if any. */
function alignedLines(rect: Rect, targets: SnapTargets): { x: number | null; y: number | null } {
  const own = rectLines(rect);
  const on = (values: number[], lines: number[]) =>
    lines.find((line) => values.some((value) => Math.abs(value - line) < 1e-6)) ?? null;
  return { x: on(own.xs, targets.xs), y: on(own.ys, targets.ys) };
}

function sameRect(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}
