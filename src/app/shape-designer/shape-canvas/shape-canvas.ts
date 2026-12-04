import { Component, computed, ElementRef, input, model, output, viewChild } from '@angular/core';
import {
  addNode,
  EMPTY_PATH,
  fitToRatio,
  FreePath,
  MIN_SIZE,
  moveRect,
  PathSelector,
  Point,
  Rect,
  rectFromPoints,
  RectSelector,
  ShapeKind,
  Size,
} from '../../shape-core';
import {
  addShape,
  artboardSize,
  createShape,
  DEFAULT_TEMPLATE,
  Drawing,
  findShape,
  moveShapeBy,
  percentRatio,
  Shape,
  ShapeTemplate,
  updateShape,
} from '../drawing';
import { ShapeGraphics } from '../shape-graphics/shape-graphics';

/** Select and move shapes, or draw a new one of a kind. */
export type ShapeTool = 'select' | ShapeKind;

type Drag =
  | { kind: 'move'; id: string; origin: Point; start: Shape; before: Drawing }
  | { kind: 'draw'; id: string; anchor: Point; ratio: number | null; before: Drawing };

/** Width and height in artboard pixels of a rectangle or circle placed with a click. */
const CLICK_SIZE = 120;
/** Keyboard step in percent of the artboard, and with Shift held. */
const STEP = 1;
const BIG_STEP = 10;

/**
 * The artboard: draws the shapes and edits the selected one with the rectangle or free-form
 * editor from shape-core, laid over it.
 *
 * With the select tool, clicking a shape selects it and dragging moves it; clicking the empty
 * artboard clears the selection. With a shape tool, dragging draws a rectangle or circle (a click
 * places one of a default size), and clicking starts a free-form shape, which is then drawn node
 * by node in the free-form editor. Either way the tool goes back to select once the shape is
 * placed. Arrow keys move the selected shape when the artboard has focus.
 *
 * Like the editors, it changes `drawing` as the user works and emits `edited` with the drawing
 * as it was before each finished edit, so the edit can be undone.
 */
@Component({
  selector: 'app-shape-canvas',
  imports: [PathSelector, RectSelector, ShapeGraphics],
  templateUrl: './shape-canvas.html',
  styleUrl: './shape-canvas.scss',
})
export class ShapeCanvas {
  readonly drawing = model.required<Drawing>();
  /** The id of the selected shape. */
  readonly selected = model<string | null>(null);
  /** The selected node of a free-form shape. */
  readonly selectedNode = model<number | null>(null);
  readonly tool = model<ShapeTool>('select');
  /** What a new shape takes: its colours, stroke width and ratio. */
  readonly template = input<ShapeTemplate>(DEFAULT_TEMPLATE);
  /** Whether dragged nodes and handles line up with the artboard and other nodes. */
  readonly snap = input(true);
  readonly canUndo = input(false);
  readonly canRedo = input(false);

  /** Emits the drawing as it was before a finished edit, so the edit can be undone. */
  readonly edited = output<Drawing>();
  readonly undo = output<void>();
  readonly redo = output<void>();

  protected readonly size = computed(() => artboardSize(this.drawing()));
  protected readonly viewBox = computed(() => `0 0 ${this.size().width} ${this.size().height}`);
  protected readonly selectedShape = computed(() => findShape(this.drawing(), this.selected()));

  /** The selected shape's ratio in percent space, which its rectangle keeps while resized. */
  protected readonly ratio = computed(() => {
    const shape = this.selectedShape();
    return shape ? percentRatio(shape, this.size()) : null;
  });

  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private drag: Drag | null = null;

  protected onPointerDown(event: PointerEvent): void {
    const target = event.target as Element;
    // The editors handle presses on the selected shape themselves.
    if (event.button !== 0 || target.closest('app-rect-selector, app-path-selector')) {
      return;
    }
    this.stage().nativeElement.focus({ preventScroll: true });
    const point = this.toPoint(event);
    const tool = this.tool();
    if (tool === 'select') {
      const id = target.closest('[data-shape-id]')?.getAttribute('data-shape-id') ?? null;
      this.select(id);
      const shape = findShape(this.drawing(), id);
      if (shape) {
        this.begin(event, {
          kind: 'move',
          id: shape.id,
          origin: point,
          start: shape,
          before: this.drawing(),
        });
      }
      return;
    }

    const before = this.drawing();
    if (tool === 'free') {
      // The first node; the free-form editor takes over for the rest.
      const shape = this.create('free', { path: addNode(EMPTY_PATH, point) });
      this.select(shape.id);
      this.selectedNode.set(0);
      this.tool.set('select');
      this.edited.emit(before);
      event.preventDefault();
      return;
    }
    const shape = this.create(tool, { rect: { x: point.x, y: point.y, width: 0, height: 0 } });
    this.select(null);
    this.begin(event, {
      kind: 'draw',
      id: shape.id,
      anchor: point,
      ratio: percentRatio(this.template(), this.size()),
      before,
    });
  }

  protected onPointerMove(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag) {
      return;
    }
    const point = this.toPoint(event);
    if (drag.kind === 'move') {
      const moved = moveShapeBy(drag.start, point.x - drag.origin.x, point.y - drag.origin.y);
      this.drawing.update((d) => updateShape(d, drag.id, { rect: moved.rect, path: moved.path }));
    } else {
      const rect = rectFromPoints(drag.anchor, point, drag.ratio);
      this.drawing.update((d) => updateShape(d, drag.id, { rect }));
    }
  }

  protected onPointerUp(): void {
    const drag = this.drag;
    this.drag = null;
    if (!drag) {
      return;
    }
    if (drag.kind === 'draw') {
      const shape = findShape(this.drawing(), drag.id);
      // A click without a drag places a shape of a default size centred on it.
      if (shape && (shape.rect.width < MIN_SIZE || shape.rect.height < MIN_SIZE)) {
        const rect = clickRect(drag.anchor, this.size(), drag.ratio);
        this.drawing.update((d) => updateShape(d, drag.id, { rect }));
      }
      this.select(drag.id);
      this.tool.set('select');
    }
    if (this.drawing() !== drag.before) {
      this.edited.emit(drag.before);
    }
  }

  /** Arrow keys move the selected shape, unless an editor used them for a node or the selection. */
  protected onKeydown(event: KeyboardEvent): void {
    const step = event.shiftKey ? BIG_STEP : STEP;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = delta[event.key];
    const shape = this.selectedShape();
    if (!move || !shape || event.defaultPrevented) {
      return;
    }
    event.preventDefault();
    const before = this.drawing();
    const moved = moveShapeBy(shape, move[0], move[1]);
    this.drawing.set(updateShape(before, shape.id, { rect: moved.rect, path: moved.path }));
    this.edited.emit(before);
  }

  protected setPath(id: string, path: FreePath): void {
    this.drawing.update((d) => updateShape(d, id, { path }));
  }

  protected setRect(id: string, rect: Rect): void {
    this.drawing.update((d) => updateShape(d, id, { rect }));
  }

  /** The editors report the outline as it was before an edit; the drawing before it follows. */
  protected recordPath(id: string, before: FreePath): void {
    this.edited.emit(updateShape(this.drawing(), id, { path: before }));
  }

  protected recordRect(id: string, before: Rect): void {
    this.edited.emit(updateShape(this.drawing(), id, { rect: before }));
  }

  private create(kind: ShapeKind, outline: { rect?: Rect; path?: FreePath }): Shape {
    const shape = createShape(this.drawing(), kind, outline, this.template());
    this.drawing.update((d) => addShape(d, shape));
    return shape;
  }

  private select(id: string | null): void {
    if (id !== this.selected()) {
      this.selected.set(id);
      this.selectedNode.set(null);
    }
  }

  private begin(event: PointerEvent, drag: Drag): void {
    this.drag = drag;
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
}

/** A rectangle of the default size centred on a point, fitted to a ratio and kept inside. */
function clickRect(center: Point, size: Size, ratio: number | null): Rect {
  const width = Math.min(100, (CLICK_SIZE / size.width) * 100);
  const height = Math.min(100, (CLICK_SIZE / size.height) * 100);
  const rect = fitToRatio(
    { x: center.x - width / 2, y: center.y - height / 2, width, height },
    ratio,
  );
  return moveRect(rect, 0, 0);
}
