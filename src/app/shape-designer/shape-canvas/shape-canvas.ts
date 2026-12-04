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
import {
  addNode,
  AREA_LINES,
  EMPTY_PATH,
  fitToRatio,
  FreePath,
  mergeTargets,
  MIN_SIZE,
  moveRect,
  PathSelector,
  Point,
  Rect,
  rectFromPoints,
  RectSelector,
  ShapeKind,
  Size,
  snapPoint,
  snapRect,
  snapTolerance,
} from '../../shape-core';
import {
  addShape,
  artboardSize,
  createShape,
  DEFAULT_TEMPLATE,
  Drawing,
  findShape,
  fitImageToBox,
  layerRatio,
  maskFrame,
  moveShapes,
  percentRatio,
  selectionBounds,
  setImageMask,
  Shape,
  shapeArea,
  shapeLines,
  shapesTouching,
  ShapeTemplate,
  updateMaskInFrame,
  updateShape,
} from '../drawing';
import { ShapeGraphics } from '../shape-graphics/shape-graphics';

/** Select and move shapes, or draw a new one of a kind. */
export type ShapeTool = 'select' | ShapeKind;

type Drag =
  | { kind: 'move'; ids: readonly string[]; origin: Point; before: Drawing; bounds: Rect | null }
  | { kind: 'draw'; id: string; anchor: Point; ratio: number | null; before: Drawing }
  | { kind: 'marquee'; anchor: Point; base: readonly string[] };

/** Width and height in artboard pixels of a rectangle or circle placed with a click. */
const CLICK_SIZE = 120;
/** Keyboard step in percent of the artboard, and with Shift held. */
const STEP = 1;
const BIG_STEP = 10;

const NO_GUIDES = { x: null, y: null };

/** Image files dropped on the artboard, and where, in percent of it. */
export interface ImageDrop {
  files: File[];
  at: Point;
}

/** Whether a press adds to the selection or takes from it, rather than replacing it. */
function isAdditive(event: MouseEvent): boolean {
  return event.shiftKey || event.ctrlKey || event.metaKey;
}

/**
 * The artboard: draws the shapes and edits the selected ones.
 *
 * With the select tool, clicking a shape selects it and dragging moves it; Shift-, Ctrl- or
 * Cmd-clicking a shape adds it to the selection or takes it out, and dragging on the empty
 * artboard selects the shapes a marquee touches. Dragging any selected shape moves them all. A
 * single selected shape is edited with the rectangle or free-form editor from shape-core, laid
 * over it.
 *
 * With a shape tool, dragging draws a rectangle or circle (a click places one of a default size),
 * and clicking starts a free-form shape, which is then drawn node by node in the free-form
 * editor. Either way the tool goes back to select once the shape is placed. Arrow keys move the
 * selected shapes when the artboard has focus.
 *
 * With `snap`, moved shapes line up their edges and centres with the artboard's and the other
 * shapes', and so do the corners of a shape being drawn; Alt skips snapping.
 *
 * An image is moved and resized by the box around what it shows, which stays on the artboard;
 * the rest of the image may reach past the edges, and a selected image shows what its mask hides
 * faintly. Dragged past an edge, an image is cut there: what shows of it is cut to the artboard,
 * so its mask's edge lines up with the artboard's. Arrow keys and resizing stop at the edges. Double-clicking it, or setting `editingMask`, edits its mask instead, with the same
 * editors laid over the part of the image on the artboard; pressing anywhere else ends that.
 * With `acceptImages`, image files dropped on the artboard are passed on in `imageDrop`.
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
  /** The ids of the selected shapes, the one selected last at the end. */
  readonly selected = model<readonly string[]>([]);
  /** The selected node of a free-form shape, when it is the only shape selected. */
  readonly selectedNode = model<number | null>(null);
  readonly tool = model<ShapeTool>('select');
  /** What a new shape takes: its colours, stroke width and ratio. */
  readonly template = input<ShapeTemplate>(DEFAULT_TEMPLATE);
  /** Whether dragged shapes, nodes and handles line up with the artboard and other shapes. */
  readonly snap = input(true);
  readonly canUndo = input(false);
  readonly canRedo = input(false);
  /** Whether the selected image's mask is edited, rather than the image itself. */
  readonly editingMask = model(false);
  /** Whether image files can be dropped on the artboard. */
  readonly acceptImages = input(false);

  /** Emits the drawing as it was before a finished edit, so the edit can be undone. */
  readonly edited = output<Drawing>();
  readonly imageDrop = output<ImageDrop>();
  readonly undo = output<void>();
  readonly redo = output<void>();

  protected readonly size = computed(() => artboardSize(this.drawing()));
  protected readonly viewBox = computed(() => `0 0 ${this.size().width} ${this.size().height}`);

  protected readonly selectedShapes = computed(() => {
    const drawing = this.drawing();
    return this.selected()
      .map((id) => findShape(drawing, id))
      .filter((shape): shape is Shape => !!shape);
  });

  /** The shape the editors work on: the selected one, if there is just one. */
  protected readonly single = computed(() => {
    const shapes = this.selectedShapes();
    return shapes.length === 1 ? shapes[0] : undefined;
  });

  /** The box around several selected shapes, in percent of the artboard. */
  protected readonly groupBox = computed(() => {
    const shapes = this.selectedShapes();
    return shapes.length > 1
      ? selectionBounds(
          this.drawing(),
          shapes.map((shape) => shape.id),
        )
      : null;
  });

  /** The selected shape's ratio in percent space, which its rectangle keeps while resized. */
  protected readonly ratio = computed(() => {
    const shape = this.single();
    return shape ? layerRatio(shape, this.size()) : null;
  });

  /** The selected image's mask while it is being edited, and where its editor lies. */
  protected readonly maskEditor = computed(() => {
    const shape = this.single();
    return shape && this.editingMask() ? maskFrame(shape) : null;
  });

  /** The box around what the selected image shows, which moving and resizing it changes. */
  protected readonly imageBox = computed(() => {
    const shape = this.single();
    return shape?.kind === 'image' ? shapeArea(shape, this.size()) : null;
  });

  /** The selected image, which shows what its mask hides too. */
  protected readonly revealed = computed(() => {
    const shape = this.single();
    return shape?.kind === 'image' ? shape.id : null;
  });

  /** Whether image files are being dragged over the artboard. */
  protected readonly dropping = signal(false);

  /** The other shapes' edges and centres, for the editors to snap to. */
  protected readonly otherLines = computed(() =>
    this.snap() ? shapeLines(this.drawing(), this.selected()) : null,
  );

  /** The lines a drag snaps to, shown as guides. */
  protected readonly guides = signal<{ x: number | null; y: number | null }>(NO_GUIDES);
  /** The rectangle being dragged out to select shapes, in percent. */
  protected readonly marquee = signal<Rect | null>(null);

  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private drag: Drag | null = null;
  /**
   * An edit an editor is making to an image or its mask, which it reports in its own terms: the
   * drawing before it and the drawing last set, so it can be undone exactly.
   */
  private liveEdit: { before: Drawing; after: Drawing } | null = null;

  protected onPointerDown(event: PointerEvent): void {
    if (event.button !== 0) {
      return;
    }
    const target = event.target as Element;
    // The editors handle presses on the selected shape themselves; with Shift, Ctrl or Cmd held
    // they let them through, to take that shape out of the selection. An image's editor lets
    // presses on it through too, for the image to be moved here, past the artboard's edges.
    if (target.closest('app-rect-selector, app-path-selector')) {
      const single = this.single();
      if (single && isAdditive(event)) {
        this.select(this.selected().filter((id) => id !== single.id));
      } else if (single?.kind === 'image' && !this.editingMask() && !target.closest('.handle')) {
        this.stage().nativeElement.focus({ preventScroll: true });
        this.startMove(event, [single.id], this.toPoint(event));
      }
      return;
    }
    // Pressing anywhere but the mask ends editing it.
    this.editingMask.set(false);
    this.stage().nativeElement.focus({ preventScroll: true });
    const point = this.toPoint(event);
    const tool = this.tool();
    if (tool === 'select') {
      this.pressWithSelect(event, target, point);
      return;
    }

    const before = this.drawing();
    const start = this.snapped(point, event, []);
    if (tool === 'free') {
      // The first node; the free-form editor takes over for the rest.
      const shape = this.create('free', { path: addNode(EMPTY_PATH, start) });
      this.select([shape.id]);
      this.selectedNode.set(0);
      this.tool.set('select');
      this.guides.set(NO_GUIDES);
      this.edited.emit(before);
      event.preventDefault();
      return;
    }
    const shape = this.create(tool, { rect: { x: start.x, y: start.y, width: 0, height: 0 } });
    this.select([]);
    this.begin(event, {
      kind: 'draw',
      id: shape.id,
      anchor: start,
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
    switch (drag.kind) {
      case 'move': {
        let dx = point.x - drag.origin.x;
        let dy = point.y - drag.origin.y;
        const tolerance = this.snapTolerance(event);
        if (tolerance && drag.bounds) {
          const moved = { ...drag.bounds, x: drag.bounds.x + dx, y: drag.bounds.y + dy };
          const targets = mergeTargets(AREA_LINES, shapeLines(drag.before, drag.ids));
          const snap = snapRect(moved, targets, tolerance);
          dx += snap.dx;
          dy += snap.dy;
          this.guides.set({ x: snap.guideX, y: snap.guideY });
        }
        // Dragged images may go past the edges, which cut them.
        this.drawing.set(moveShapes(drag.before, drag.ids, dx, dy, { cut: true }));
        break;
      }
      case 'draw': {
        const corner = this.snapped(point, event, [drag.id]);
        const rect = rectFromPoints(drag.anchor, corner, drag.ratio);
        this.drawing.update((d) => updateShape(d, drag.id, { rect }));
        break;
      }
      case 'marquee': {
        const rect = rectFromPoints(drag.anchor, point, null);
        this.marquee.set(rect);
        const touched = shapesTouching(this.drawing(), rect);
        this.select([...drag.base, ...touched.filter((id) => !drag.base.includes(id))]);
        break;
      }
    }
  }

  protected onPointerUp(): void {
    const drag = this.drag;
    this.drag = null;
    this.guides.set(NO_GUIDES);
    this.marquee.set(null);
    if (!drag || drag.kind === 'marquee') {
      return;
    }
    if (drag.kind === 'draw') {
      const shape = findShape(this.drawing(), drag.id);
      // A click without a drag places a shape of a default size centred on it.
      if (shape && (shape.rect.width < MIN_SIZE || shape.rect.height < MIN_SIZE)) {
        const rect = clickRect(drag.anchor, this.size(), drag.ratio);
        this.drawing.update((d) => updateShape(d, drag.id, { rect }));
      }
      this.select([drag.id]);
      this.tool.set('select');
    }
    if (this.drawing() !== drag.before) {
      this.edited.emit(drag.before);
    }
  }

  /** Arrow keys move the selected shapes, unless an editor used them for a node or the selection. */
  protected onKeydown(event: KeyboardEvent): void {
    const step = event.shiftKey ? BIG_STEP : STEP;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = delta[event.key];
    const ids = this.selected();
    if (!move || ids.length === 0 || event.defaultPrevented) {
      return;
    }
    event.preventDefault();
    const before = this.drawing();
    const moved = moveShapes(before, ids, move[0], move[1]);
    if (moved !== before) {
      this.drawing.set(moved);
      this.edited.emit(before);
    }
  }

  /** Double-clicking the selected image edits its mask, which starts as all of the image. */
  protected onDoubleClick(): void {
    const shape = this.single();
    if (!shape?.image || this.editingMask() || this.tool() !== 'select') {
      return;
    }
    if (!shape.image.mask) {
      const before = this.drawing();
      this.drawing.set(updateShape(before, shape.id, setImageMask(shape, 'rect')));
      this.edited.emit(before);
    }
    this.selectedNode.set(null);
    this.editingMask.set(true);
  }

  protected onDragOver(event: DragEvent): void {
    if (this.acceptImages() && event.dataTransfer?.types.includes('Files')) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
      this.dropping.set(true);
    }
  }

  protected onDrop(event: DragEvent): void {
    this.dropping.set(false);
    if (!this.acceptImages()) {
      return;
    }
    const files = [...(event.dataTransfer?.files ?? [])].filter((file) =>
      file.type.startsWith('image/'),
    );
    event.preventDefault();
    if (files.length) {
      this.imageDrop.emit({ files, at: this.toPoint(event) });
    }
  }

  /** The mask editors work in percent of the part of the image on the artboard. */
  protected setMaskRect(id: string, part: Rect, rect: Rect): void {
    this.editLive((d) => updateMaskInFrame(d, id, part, { rect }));
  }

  protected setMaskPath(id: string, part: Rect, path: FreePath): void {
    this.editLive((d) => updateMaskInFrame(d, id, part, { path }));
  }

  protected recordMaskRect(id: string, part: Rect, before: Rect): void {
    this.finishLiveEdit(() => updateMaskInFrame(this.drawing(), id, part, { rect: before }));
  }

  protected recordMaskPath(id: string, part: Rect, before: FreePath): void {
    this.finishLiveEdit(() => updateMaskInFrame(this.drawing(), id, part, { path: before }));
  }

  /** Moves and scales an image so what it shows fills the box its editor was dragged to. */
  protected fitImage(id: string, box: Rect): void {
    this.editLive((d) => this.withImageBox(d, id, box));
  }

  protected recordImage(id: string, before: Rect): void {
    this.finishLiveEdit(() => this.withImageBox(this.drawing(), id, before));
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

  /** With the select tool: select, add to the selection, start moving, or start a marquee. */
  private pressWithSelect(event: PointerEvent, target: Element, point: Point): void {
    const id = target.closest('[data-shape-id]')?.getAttribute('data-shape-id') ?? null;
    const selected = this.selected();
    if (!id) {
      const base = isAdditive(event) ? selected : [];
      this.select(base);
      this.begin(event, { kind: 'marquee', anchor: point, base });
      return;
    }
    if (isAdditive(event)) {
      this.select(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
      event.preventDefault();
      return;
    }
    // Pressing one of several selected shapes keeps them all, to move them together.
    const ids = selected.includes(id) ? selected : [id];
    this.select(ids);
    this.startMove(event, ids, point);
  }

  private startMove(event: PointerEvent, ids: readonly string[], point: Point): void {
    const before = this.drawing();
    this.begin(event, {
      kind: 'move',
      ids,
      origin: point,
      before,
      bounds: selectionBounds(before, ids),
    });
  }

  private withImageBox(drawing: Drawing, id: string, box: Rect): Drawing {
    const shape = findShape(drawing, id);
    return shape
      ? updateShape(drawing, id, { rect: fitImageToBox(shape, box, artboardSize(drawing)).rect })
      : drawing;
  }

  /** Applies a change an editor reports, as part of the edit it is making. */
  private editLive(change: (drawing: Drawing) => Drawing): void {
    const current = this.drawing();
    const before = this.liveEdit?.after === current ? this.liveEdit.before : current;
    const after = change(current);
    this.liveEdit = { before, after };
    this.drawing.set(after);
  }

  /**
   * An editor finished its edit: emits the drawing before it, or `fallback`, worked out from
   * what the editor reports, if the drawing has changed some other way since.
   */
  private finishLiveEdit(fallback: () => Drawing): void {
    const live = this.liveEdit;
    this.liveEdit = null;
    this.edited.emit(live && live.after === this.drawing() ? live.before : fallback());
  }

  private create(kind: ShapeKind, outline: { rect?: Rect; path?: FreePath }): Shape {
    const shape = createShape(this.drawing(), kind, outline, this.template());
    this.drawing.update((d) => addShape(d, shape));
    return shape;
  }

  private select(ids: readonly string[]): void {
    const current = this.selected();
    if (ids.length !== current.length || ids.some((id, i) => id !== current[i])) {
      this.selected.set(ids);
      this.selectedNode.set(null);
      this.editingMask.set(false);
    }
  }

  /** Snaps a point to the artboard and the shapes but the excluded ones, and shows the guides. */
  private snapped(point: Point, event: PointerEvent, exclude: readonly string[]): Point {
    const tolerance = this.snapTolerance(event);
    if (!tolerance) {
      return point;
    }
    const targets = mergeTargets(AREA_LINES, shapeLines(this.drawing(), exclude));
    const result = snapPoint(point, targets, tolerance);
    this.guides.set({ x: result.guideX, y: result.guideY });
    return result.point;
  }

  /** The tolerance for snapping, or null if snapping is off, Alt is held or nothing is shown. */
  private snapTolerance(event: PointerEvent): Point | null {
    const box = this.stage().nativeElement.getBoundingClientRect();
    return this.snap() && !event.altKey && box.width && box.height ? snapTolerance(box) : null;
  }

  private begin(event: PointerEvent, drag: Drag): void {
    this.drag = drag;
    (event.target as Element).setPointerCapture?.(event.pointerId);
    event.preventDefault();
  }

  private toPoint(event: MouseEvent): Point {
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
