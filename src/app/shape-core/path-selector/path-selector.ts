import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import {
  addNode,
  canDeleteNode,
  closePath,
  deleteNode,
  FreePath,
  HandleSide,
  insertNode,
  isUsable,
  MIN_NODES,
  moveHandle,
  moveNode,
  nearestT,
  pullHandles,
  radiusHandle,
  segments,
  setMirrored,
  setSmooth,
  setRadius,
  setNodeType,
  nodeType,
  NodeType,
  pathBounds,
  snapTargets,
  svgPathData,
  translatePath,
  EMPTY_PATH,
} from '../free-path';
import { Point, Size } from '../rect';
import {
  AREA_LINES,
  mergeTargets,
  SNAP_DISTANCE,
  snapPoint,
  snapRect,
  SnapTargets,
  snapTolerance,
} from '../snap';
import { SliderField } from '../slider-field/slider-field';

type Drag =
  | { kind: 'place'; index: number; origin: Point; before: FreePath; pulling: boolean }
  | { kind: 'node'; index: number; offset: Point; before: FreePath }
  | { kind: 'handle'; index: number; side: HandleSide; before: FreePath }
  | { kind: 'shape'; origin: Point; start: FreePath; before: FreePath }
  | {
      kind: 'radius';
      index: number;
      /** Where the drag started, in image pixels. */
      origin: Point;
      start: number;
      direction: Point;
      radiusPerPixel: number;
      maxRadius: number;
      before: FreePath;
    };

type MenuTarget =
  | { kind: 'node'; index: number }
  | { kind: 'segment'; index: number; t: number }
  | { kind: 'empty' };

/**
 * How far, in screen pixels, a radius handle stays from its node at least, so a small radius
 * doesn't hide it under the node.
 */
const RADIUS_HANDLE_OFFSET = 16;
/** How far, in screen pixels, the pointer must move while placing a node to pull out handles. */
const PULL_DISTANCE = 4;
/** Keyboard step in percent of the image, and with Shift held. */
const STEP = 1;
const BIG_STEP = 10;

/**
 * Shows an image with a free-form shape the user draws node by node to mark the visible area.
 *
 * While drawing, each click adds a node and dragging while placing one pulls out curve handles.
 * Clicking the first node, double-clicking or pressing Enter closes the shape. Once closed,
 * nodes and handles can be dragged, the shape can be moved by dragging inside it, and the
 * context menu turns nodes sharp, smooth or rounded, sets a rounded corner's radius, mirrors handles, adds nodes on lines and deletes
 * nodes. Dragged points snap to the image's edges and centre, to other nodes and to `snapLines`,
 * and a dragged shape lines up its edges and centre with the same lines, unless snapping is off
 * or Alt is held.
 *
 * Without `src` it is an overlay for editing a shape drawn by something else: it fills its host,
 * which its parent sizes and places, shows no shade, and once the shape is closed lets clicks
 * outside it through to what is below. A press on the shape with Shift, Ctrl or Cmd held goes
 * through too, so the page can use it to add to or take from a selection.
 */
@Component({
  selector: 'app-path-selector',
  host: { '[class.overlay]': '!src()' },
  imports: [MatDividerModule, MatIconModule, MatMenuModule, SliderField],
  templateUrl: './path-selector.html',
  styleUrl: './path-selector.scss',
})
export class PathSelector {
  readonly src = input<string>();
  readonly alt = input('');
  /** What the shape is, for screen readers. */
  readonly label = input('Free-form shape');
  readonly path = model.required<FreePath>();
  /** The area's size in pixels, so rounded corners are circular however the area is shaped. */
  readonly imageSize = input<Size>({ width: 100, height: 100 });
  readonly snap = input(true);
  /** More lines to snap to, such as the edges and centres of shapes around this one. */
  readonly snapLines = input<SnapTargets | null>(null);

  /** The editor's width on screen, to keep radius handles clear of their nodes at any zoom. */
  private readonly stageWidth = signal(0);

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') {
        return;
      }
      const observer = new ResizeObserver(([entry]) =>
        this.stageWidth.set(entry.contentRect.width),
      );
      observer.observe(this.stage().nativeElement);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  /** A handle in the middle of each rounded corner's arc, to drag the radius. */
  protected readonly radiusHandles = computed(() => {
    const size = this.imageSize();
    const path = this.path();
    const screenWidth = this.stageWidth();
    // Image pixels per screen pixel.
    const scaleToImage = screenWidth ? size.width / screenWidth : 0;
    const minDistance = RADIUS_HANDLE_OFFSET * scaleToImage;
    return path.nodes.flatMap((node, index) => {
      const handle = radiusHandle(path, index, size);
      if (!handle) {
        return [];
      }
      const extra = Math.max(0, minDistance - handle.distance);
      return [
        {
          index,
          x: handle.point.x + ((handle.direction.x * extra) / size.width) * 100,
          y: handle.point.y + ((handle.direction.y * extra) / size.height) * 100,
        },
      ];
    });
  });
  readonly canUndo = input(false);
  readonly canRedo = input(false);

  /** Emits the path as it was before a finished edit, so the edit can be undone. */
  readonly edited = output<FreePath>();
  readonly undo = output<void>();
  readonly redo = output<void>();

  protected readonly minNodes = MIN_NODES;
  protected readonly nodeType = nodeType;
  protected readonly sides: HandleSide[] = ['in', 'out'];
  /** The node last clicked, focused or right-clicked, if any. */
  readonly selected = model<number | null>(null);
  protected readonly menuTarget = signal<MenuTarget>({ kind: 'empty' });
  /** Where the pointer is while drawing, for the line to the next node. */
  private readonly cursor = signal<Point | null>(null);
  protected readonly guides = signal<{ x: number | null; y: number | null }>({
    x: null,
    y: null,
  });

  protected readonly drawing = computed(() => !this.path().closed);
  protected readonly canClose = computed(() => this.drawing() && isUsable(this.path()));
  protected readonly canDelete = computed(() => canDeleteNode(this.path()));

  protected readonly outline = computed(() =>
    svgPathData(this.path(), this.path().closed, this.imageSize()),
  );
  protected readonly shade = computed(() =>
    this.path().closed ? `M0 0H100V100H0Z ${this.outline()}` : '',
  );
  protected readonly segmentData = computed(() =>
    segments(this.path()).map((s) =>
      s.curved
        ? `M${s.from.x} ${s.from.y}C${s.c1.x} ${s.c1.y} ${s.c2.x} ${s.c2.y} ${s.to.x} ${s.to.y}`
        : `M${s.from.x} ${s.from.y}L${s.to.x} ${s.to.y}`,
    ),
  );

  protected readonly nodes = computed(() =>
    this.path().nodes.map((node, index) => ({
      index,
      node,
      in: { x: node.x + node.handleIn.x, y: node.y + node.handleIn.y },
      out: { x: node.x + node.handleOut.x, y: node.y + node.handleOut.y },
      type: nodeType(node),
      label: `Node ${index + 1} of ${this.path().nodes.length}, ${
        nodeType(node) === 'rounded' ? `rounded, radius ${node.radius} px` : nodeType(node)
      }`,
    })),
  );

  /** The dashed line from the last node to the pointer while drawing. */
  protected readonly rubberBand = computed(() => {
    const cursor = this.cursor();
    const nodes = this.path().nodes;
    if (!this.drawing() || !cursor || nodes.length === 0 || this.dragging()) {
      return null;
    }
    const last = nodes[nodes.length - 1];
    return { x1: last.x, y1: last.y, x2: cursor.x, y2: cursor.y };
  });

  protected readonly selectedNode = computed(() => {
    const index = this.selected();
    return index === null ? null : (this.path().nodes[index] ?? null);
  });

  protected readonly menuNode = computed(() => {
    const target = this.menuTarget();
    return target.kind === 'node' ? (this.path().nodes[target.index] ?? null) : null;
  });

  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private drag: Drag | null = null;
  private readonly dragging = signal(false);

  protected onStagePointerDown(event: PointerEvent): void {
    if (event.button !== 0) {
      return;
    }
    this.stage().nativeElement.focus({ preventScroll: true });
    if (!this.drawing()) {
      this.selected.set(null);
      return;
    }
    const raw = this.toPoint(event);
    const nodes = this.path().nodes;
    const last = nodes[nodes.length - 1];
    // The second click of a double-click lands on the node the first one placed.
    if (last && this.near(raw, last, SNAP_DISTANCE)) {
      event.preventDefault();
      return;
    }
    const point = this.snapped(raw, this.targets(), event);
    const before = this.path();
    this.path.set(addNode(before, point));
    const index = before.nodes.length;
    this.selected.set(index);
    this.begin(event, { kind: 'place', index, origin: point, before, pulling: false });
  }

  protected startNode(event: PointerEvent, index: number): void {
    if (event.button !== 0) {
      return;
    }
    event.stopPropagation();
    if (this.canClose() && index === 0) {
      event.preventDefault();
      this.closeShape();
      return;
    }
    this.selected.set(index);
    const node = this.path().nodes[index];
    const point = this.toPoint(event);
    this.begin(event, {
      kind: 'node',
      index,
      offset: { x: point.x - node.x, y: point.y - node.y },
      before: this.path(),
    });
  }

  protected startHandle(event: PointerEvent, index: number, side: HandleSide): void {
    if (event.button !== 0) {
      return;
    }
    event.stopPropagation();
    this.selected.set(index);
    this.begin(event, { kind: 'handle', index, side, before: this.path() });
  }

  protected startRadius(event: PointerEvent, index: number): void {
    if (event.button !== 0) {
      return;
    }
    event.stopPropagation();
    const path = this.path();
    const handle = radiusHandle(path, index, this.imageSize());
    if (!handle) {
      return;
    }
    this.selected.set(index);
    this.begin(event, {
      kind: 'radius',
      index,
      origin: this.toImagePixels(this.toPoint(event)),
      start: Math.min(path.nodes[index].radius ?? 0, handle.maxRadius),
      direction: handle.direction,
      radiusPerPixel: handle.radiusPerPixel,
      maxRadius: handle.maxRadius,
      before: path,
    });
  }

  protected startMoveShape(event: PointerEvent): void {
    if (event.button !== 0 || this.drawing()) {
      return;
    }
    if (!this.src() && (event.shiftKey || event.ctrlKey || event.metaKey)) {
      return;
    }
    event.stopPropagation();
    this.stage().nativeElement.focus({ preventScroll: true });
    this.selected.set(null);
    const path = this.path();
    this.begin(event, { kind: 'shape', origin: this.toPoint(event), start: path, before: path });
  }

  protected onPointerMove(event: PointerEvent): void {
    const point = this.toPoint(event);
    const drag = this.drag;
    if (!drag) {
      if (this.drawing()) {
        this.cursor.set(this.snapped(point, this.targets(), event));
      }
      return;
    }
    switch (drag.kind) {
      case 'place':
        if (drag.pulling || !this.near(point, drag.origin, PULL_DISTANCE)) {
          drag.pulling = true;
          this.path.set(pullHandles(this.path(), drag.index, point));
        }
        break;
      case 'node': {
        const target = { x: point.x - drag.offset.x, y: point.y - drag.offset.y };
        const snapped = this.snapped(target, this.targets(drag.index), event);
        this.path.set(moveNode(this.path(), drag.index, snapped));
        break;
      }
      case 'handle': {
        const node = this.path().nodes[drag.index];
        // Snapping a handle level with or straight above its node makes a flat tangent.
        const targets = { xs: [node.x, 0, 50, 100], ys: [node.y, 0, 50, 100] };
        const snapped = this.snapped(point, targets, event);
        this.path.set(moveHandle(this.path(), drag.index, drag.side, snapped));
        break;
      }
      case 'radius': {
        // Only movement along the corner's bisector counts: out grows the radius, in shrinks it.
        const p = this.toImagePixels(point);
        const along =
          (p.x - drag.origin.x) * drag.direction.x + (p.y - drag.origin.y) * drag.direction.y;
        const radius = Math.min(
          drag.maxRadius,
          Math.max(1, Math.round(drag.start + along * drag.radiusPerPixel)),
        );
        this.path.set(setRadius(this.path(), drag.index, radius));
        break;
      }
      case 'shape': {
        const moved = translatePath(drag.start, point.x - drag.origin.x, point.y - drag.origin.y);
        this.path.set(this.snappedShape(moved, event));
        break;
      }
    }
  }

  protected onPointerUp(): void {
    const drag = this.drag;
    this.drag = null;
    this.dragging.set(false);
    this.guides.set({ x: null, y: null });
    if (drag && this.path() !== drag.before) {
      this.edited.emit(drag.before);
    }
  }

  protected onPointerLeave(): void {
    if (!this.drag) {
      this.cursor.set(null);
    }
  }

  protected onDoubleClick(): void {
    if (this.canClose()) {
      this.closeShape();
    }
  }

  /** Works out what was right-clicked before the menu opens, so it shows the right actions. */
  protected onContextMenu(event: MouseEvent): void {
    const target = event.target as Element;
    const nodeElement = target.closest('[data-node]');
    const segmentElement = target.closest('[data-segment]');
    if (nodeElement) {
      const index = Number(nodeElement.getAttribute('data-node'));
      this.selected.set(index);
      this.menuTarget.set({ kind: 'node', index });
    } else if (segmentElement) {
      const index = Number(segmentElement.getAttribute('data-segment'));
      const segment = segments(this.path())[index];
      const box = this.stage().nativeElement.getBoundingClientRect();
      const t = nearestT(segment, this.toPoint(event), { x: box.width / 100, y: box.height / 100 });
      this.menuTarget.set({ kind: 'segment', index, t });
    } else {
      this.menuTarget.set({ kind: 'empty' });
    }
  }

  protected onKeydown(event: KeyboardEvent): void {
    const mod = event.ctrlKey || event.metaKey;
    if (mod && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) {
        this.redo.emit();
      } else {
        this.undo.emit();
      }
      return;
    }
    if (mod && event.key.toLowerCase() === 'y') {
      event.preventDefault();
      this.redo.emit();
      return;
    }
    const index = this.selected();
    switch (event.key) {
      case 'Enter':
        if (this.canClose()) {
          event.preventDefault();
          this.closeShape();
        }
        return;
      case 'Escape':
        // Handled only if there was a node to let go of, so a second Escape reaches the page.
        if (index !== null) {
          event.preventDefault();
          this.selected.set(null);
        }
        return;
      case 'Delete':
      case 'Backspace':
        if (index !== null) {
          event.preventDefault();
          this.deleteNode(index);
        }
        return;
    }
    const step = event.shiftKey ? BIG_STEP : STEP;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = delta[event.key];
    const node = this.selectedNode();
    if (move && node && index !== null) {
      event.preventDefault();
      this.edit(moveNode(this.path(), index, { x: node.x + move[0], y: node.y + move[1] }));
    }
  }

  protected closeShape(): void {
    this.edit(closePath(this.path()));
  }

  /** The largest radius the slider offers: half the image's shorter side. */
  protected readonly maxRadius = computed(() => {
    const { width, height } = this.imageSize();
    return Math.max(1, Math.round(Math.min(width, height) / 2));
  });

  protected setType(index: number, type: NodeType): void {
    this.edit(setNodeType(this.path(), index, type, this.imageSize()));
  }

  /** The path before the radius slider started moving, so the whole slide is one undo step. */
  private radiusBefore: FreePath | null = null;

  protected previewRadius(index: number, value: number): void {
    this.radiusBefore ??= this.path();
    this.path.set(setRadius(this.path(), index, Math.max(1, value)));
  }

  protected commitRadius(): void {
    const before = this.radiusBefore;
    this.radiusBefore = null;
    if (before && before !== this.path()) {
      this.edited.emit(before);
    }
  }

  /** Lets arrow keys move the slider instead of the menu's focus; Escape and Tab still close it. */
  protected onRadiusKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' && event.key !== 'Tab') {
      event.stopPropagation();
    }
  }

  protected setMirrored(index: number, mirrored: boolean): void {
    this.edit(setMirrored(this.path(), index, mirrored));
  }

  protected deleteNode(index: number): void {
    const path = deleteNode(this.path(), index);
    if (path !== this.path()) {
      this.selected.set(null);
      this.edit(path);
    }
  }

  protected insertNode(index: number, t: number): void {
    this.edit(insertNode(this.path(), index, t));
    this.selected.set(index + 1);
  }

  protected clear(): void {
    this.selected.set(null);
    this.edit(EMPTY_PATH);
  }

  private edit(path: FreePath): void {
    const before = this.path();
    if (path !== before) {
      this.path.set(path);
      this.edited.emit(before);
    }
  }

  private begin(event: PointerEvent, drag: Drag): void {
    this.drag = drag;
    this.dragging.set(true);
    (event.target as Element).setPointerCapture?.(event.pointerId);
    event.preventDefault();
  }

  private toImagePixels(point: Point): Point {
    const { width, height } = this.imageSize();
    return { x: (point.x * width) / 100, y: (point.y * height) / 100 };
  }

  private toPoint(event: MouseEvent): Point {
    const box = this.stage().nativeElement.getBoundingClientRect();
    return {
      x: box.width ? ((event.clientX - box.left) / box.width) * 100 : 0,
      y: box.height ? ((event.clientY - box.top) / box.height) * 100 : 0,
    };
  }

  /** Whether two points are within a distance in screen pixels. */
  private near(a: Point, b: Point, pixels: number): boolean {
    const box = this.stage().nativeElement.getBoundingClientRect();
    return Math.hypot(((a.x - b.x) * box.width) / 100, ((a.y - b.y) * box.height) / 100) <= pixels;
  }

  /** What a node lines up with: the other nodes, the area and the extra lines. */
  private targets(exclude?: number): SnapTargets {
    return mergeTargets(snapTargets(this.path(), exclude), this.snapLines());
  }

  /** The tolerance for snapping, or null if snapping is off, Alt is held or nothing is shown. */
  private snapTolerance(event: MouseEvent): Point | null {
    const box = this.stage().nativeElement.getBoundingClientRect();
    if (!this.snap() || event.altKey || !box.width || !box.height) {
      this.guides.set({ x: null, y: null });
      return null;
    }
    return snapTolerance(box);
  }

  /** Snaps a point and shows the guides it lines up with, unless snapping is off or Alt is held. */
  private snapped(point: Point, targets: SnapTargets, event: MouseEvent): Point {
    const tolerance = this.snapTolerance(event);
    if (!tolerance) {
      return point;
    }
    const result = snapPoint(point, targets, tolerance);
    this.guides.set({ x: result.guideX, y: result.guideY });
    return result.point;
  }

  /** Lines up the edges or centre of a shape being moved with the area and the extra lines. */
  private snappedShape(path: FreePath, event: MouseEvent): FreePath {
    const tolerance = this.snapTolerance(event);
    const bounds = pathBounds(path, this.imageSize());
    if (!tolerance || !bounds) {
      return path;
    }
    const snap = snapRect(bounds, mergeTargets(AREA_LINES, this.snapLines()), tolerance);
    this.guides.set({ x: snap.guideX, y: snap.guideY });
    return translatePath(path, snap.dx, snap.dy);
  }
}
