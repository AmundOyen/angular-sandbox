import {
  Component,
  computed,
  ElementRef,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  EMPTY_PATH,
  FreePath,
  hasOrientation,
  NodeToolbar,
  Orientation,
  ORIENTATION_OPTIONS,
  Point,
  RATIO_PRESETS,
  SHAPE_OPTIONS,
  ShapeKind,
  SliderField,
} from '../../shape-core';
import { ColorField } from '../color-field/color-field';
import {
  addShape,
  Arrange,
  arrangeShapes,
  artboardSize,
  convertShape,
  createImageShape,
  DEFAULT_TEMPLATE,
  Drawing,
  DrawingHistory,
  duplicateShapes,
  EMPTY_DRAWING,
  EMPTY_HISTORY,
  findShape,
  ImageSource,
  kindLabel,
  MAX_ARTBOARD_SIZE,
  MAX_STROKE_WIDTH,
  minArtboardSize,
  moveShapeTo,
  removeShape,
  removeShapes,
  resizeArtboard,
  selectionBounds,
  setImageMask,
  setShapeOrientation,
  setShapeRatio,
  Shape,
  ShapeStyle,
  ShapeTemplate,
  templateOf,
  updateMask,
  updateShape,
  updateShapes,
} from '../drawing';
import { ImageReader } from '../image-reader';
import { ShapeCanvas, ShapeTool } from '../shape-canvas/shape-canvas';
import { ShapeLayers } from '../shape-layers/shape-layers';

/** How many edits can be undone. */
const HISTORY_LIMIT = 100;

interface ToolOption {
  id: ShapeTool;
  label: string;
  icon: string;
  /** The key that picks the tool. */
  key: string;
}

const TOOLS: ToolOption[] = [
  { id: 'select', label: 'Select', icon: 'arrow_selector_tool', key: 'V' },
  { id: 'rect', label: 'Rectangle', icon: 'crop_square', key: 'R' },
  { id: 'circle', label: 'Circle', icon: 'circle', key: 'O' },
  { id: 'free', label: 'Free form', icon: 'polyline', key: 'P' },
];

/** The shape selected last that isn't an image, whose paint and ratio a new shape takes. */
function lastShape(shapes: readonly Shape[]): Shape | undefined {
  return [...shapes].reverse().find((shape) => shape.kind !== 'image');
}

/** Whether keys typed into this element are text, which shortcuts must leave alone. */
function isTextField(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

/**
 * Draws shapes on an artboard: rectangles, circles and free-form shapes, edited like the outline
 * of an image mask, each with a fill, a stroke and a stroke width, stacked in layers that can be
 * reordered. Every change can be undone. Bind `drawing` (and `history`, to keep undo across
 * instances) two-way.
 *
 * With `images`, pictures can be added too, from a button, the I key or by dropping files on
 * the artboard. An image layer is resized at its own aspect ratio and can be masked with a
 * rectangle, circle or free-form outline, edited over the image like an image mask.
 */
@Component({
  selector: 'shape-designer',
  imports: [
    ColorField,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatSlideToggleModule,
    MatTooltipModule,
    NodeToolbar,
    ShapeCanvas,
    ShapeLayers,
    SliderField,
  ],
  templateUrl: './shape-designer.html',
  styleUrl: './shape-designer.scss',
  host: { '(keydown)': 'onKeydown($event)' },
})
export class ShapeDesigner {
  readonly drawing = model<Drawing>(EMPTY_DRAWING);
  readonly history = model<DrawingHistory>(EMPTY_HISTORY);
  /** Whether dragged shapes, nodes and handles line up with the artboard and other shapes. */
  readonly snap = model(true);
  /** The ids of the selected shapes, the one selected last at the end. */
  readonly selected = model<readonly string[]>([]);
  /** Whether images can be added as layers. Images already in the drawing are always shown. */
  readonly images = input(false);

  /** An image file couldn't be read, with a message to show. */
  readonly imageError = output<string>();

  readonly tool = signal<ShapeTool>('select');
  /** Whether the selected image's mask is being edited, rather than the image. */
  readonly editingMask = signal(false);

  private readonly imageReader = inject(ImageReader);
  private readonly imageInput = viewChild<ElementRef<HTMLInputElement>>('imageInput');

  protected readonly tools = TOOLS;
  protected readonly shapeOptions = SHAPE_OPTIONS;
  protected readonly ratioPresets = RATIO_PRESETS;
  protected readonly orientationOptions = ORIENTATION_OPTIONS;
  protected readonly maxStrokeWidth = MAX_STROKE_WIDTH;
  protected readonly maxArtboardSize = MAX_ARTBOARD_SIZE;

  readonly canUndo = computed(() => this.history().undo.length > 0);
  readonly canRedo = computed(() => this.history().redo.length > 0);

  protected readonly size = computed(() => artboardSize(this.drawing()));
  protected readonly selectedShapes = computed(() => {
    const drawing = this.drawing();
    return this.selected()
      .map((id) => findShape(drawing, id))
      .filter((shape): shape is Shape => !!shape);
  });
  /** The selected shape, if just one is: its outline, kind and ratio can be edited. */
  protected readonly selectedShape = computed(() => {
    const shapes = this.selectedShapes();
    return shapes.length === 1 ? shapes[0] : undefined;
  });
  /** The image layer selected, if it is the only shape selected. */
  protected readonly selectedImage = computed(() => this.selectedShape()?.image);

  /** The free-form outline being edited: a free-form shape's, or an image's mask's. */
  private readonly editedPath = computed(() => {
    const shape = this.selectedShape();
    if (shape?.kind === 'free') {
      return shape.path;
    }
    const mask = shape?.image?.mask;
    return this.editingMask() && mask?.kind === 'free' ? mask.path : null;
  });
  protected readonly free = computed(() => this.editedPath() !== null);

  /** How the selected shapes are painted: each value, and whether they differ in it. */
  protected readonly paint = computed(() => {
    const shapes = this.selectedShapes();
    const [first] = shapes;
    if (!first) {
      return null;
    }
    const mixed = (key: keyof ShapeStyle) => shapes.some((shape) => shape[key] !== first[key]);
    return {
      fill: first.fill,
      fillMixed: mixed('fill'),
      stroke: first.stroke,
      strokeMixed: mixed('stroke'),
      strokeWidth: first.strokeWidth,
      strokeWidthMixed: mixed('strokeWidth'),
      anyStroke: shapes.some((shape) => shape.stroke),
    };
  });

  /** The free-form outline being edited, for the node toolbar, which is always there. */
  protected readonly freePath = computed(() => this.editedPath() ?? EMPTY_PATH);

  /** The size of what the free-form outline is in percent of: the artboard, or an image. */
  protected readonly freePathSize = computed(() => {
    const image = this.selectedImage();
    return image ? { width: image.width, height: image.height } : this.size();
  });

  /** The free-form node selected in the editor, if any. */
  protected readonly selectedNode = signal<number | null>(null);

  /** Whether the node toolbar shows, covering the hint. */
  protected readonly nodeSelected = computed(() => {
    const index = this.selectedNode();
    return this.free() && index !== null && index < this.freePath().nodes.length;
  });

  /** Whether the selected shape keeps a ratio: a rectangle's, a circle's, or an image's mask's. */
  protected readonly hasRatio = computed(() => {
    const shape = this.selectedShape();
    const kind = shape?.image ? shape.image.mask?.kind : shape?.kind;
    return kind === 'rect' || kind === 'circle';
  });

  /** Free-form and 1:1 look the same either way round, so only other ratios can be turned. */
  protected readonly orientable = computed(() => {
    const shape = this.selectedShape();
    return !!shape && this.hasRatio() && hasOrientation(shape.ratio.value);
  });

  /** The style and ratio of the shape selected last, which a new shape takes; images have none. */
  private readonly lastTemplate = signal<ShapeTemplate>(DEFAULT_TEMPLATE);
  protected readonly template = computed(() => {
    const last = lastShape(this.selectedShapes());
    return last ? templateOf(last) : this.lastTemplate();
  });

  protected readonly minSize = computed(() => minArtboardSize(this.drawing()));

  /** The area the selected shapes cover in artboard pixels, for the readout under the artboard. */
  protected readonly pixels = computed(() => {
    const size = this.size();
    // An image's own size, which is what resizing it changes, rather than what its mask shows.
    const rect =
      this.selectedImage() && !this.editingMask()
        ? this.selectedShape()!.rect
        : selectionBounds(this.drawing(), this.selected());
    if (!rect) {
      return null;
    }
    return {
      x: Math.round((rect.x * size.width) / 100),
      y: Math.round((rect.y * size.height) / 100),
      width: Math.round((rect.width * size.width) / 100),
      height: Math.round((rect.height * size.height) / 100),
    };
  });

  protected readonly hint = computed(() => {
    const tool = this.tool();
    const shape = this.selectedShape();
    const count = this.selectedShapes().length;
    if (tool === 'free') {
      return 'Click on the artboard to place the first node of a free-form shape.';
    }
    if (tool !== 'select') {
      return `Drag on the artboard to draw a ${kindLabel(tool).toLowerCase()}, or click to place one.`;
    }
    if (count > 1) {
      return 'Drag a selected shape to move them all. Shift-click a shape to add or remove it; fill and stroke changes apply to all.';
    }
    if (!shape) {
      return this.images()
        ? 'Pick a tool to draw or add an image, or click a shape to select it. Shift-click or drag on the artboard to select several.'
        : 'Pick a shape tool to draw, or click a shape to select it. Shift-click or drag on the artboard to select several.';
    }
    if (shape.image && this.editingMask()) {
      return shape.image.mask?.kind === 'free'
        ? 'Drag the nodes and handles to choose what shows, and right-click for more. Press Escape when done.'
        : 'Drag the mask or its handles to choose what shows of the image. Press Escape when done.';
    }
    if (shape.image) {
      return 'Drag the image to move it or a corner to resize it. Double-click it to choose the part that shows.';
    }
    if (shape.kind === 'free' && !shape.path.closed) {
      return 'Click to add nodes and drag while clicking to curve them; click the first node or press Enter to close the shape.';
    }
    if (shape.kind === 'free') {
      return 'Drag nodes, handles or the shape itself, and right-click for more. Hold Alt to drag without snapping.';
    }
    return 'Drag the shape to move it or a handle to resize it; hold Alt to skip snapping. Arrow keys move it, with Shift they resize it.';
  });

  /** The drawing before a colour or width started changing, so the change is one undo step. */
  private pendingBefore: Drawing | null = null;

  /** Selects one shape, or none. */
  select(id: string | null): void {
    this.setSelection(id === null ? [] : [id]);
  }

  /**
   * Selects shapes, the one selected last at the end. A free-form shape that is left with nothing
   * to draw is removed.
   */
  setSelection(ids: readonly string[]): void {
    const current = this.selectedShapes();
    const last = lastShape(current);
    if (last && ids[ids.length - 1] !== last.id) {
      this.lastTemplate.set(templateOf(last));
    }
    this.editingMask.set(false);
    for (const shape of current) {
      if (!ids.includes(shape.id) && shape.kind === 'free' && shape.path.nodes.length < 2) {
        this.discard(shape.id);
      }
    }
    this.selected.set(ids);
    this.selectedNode.set(null);
  }

  /** Selects every shape. */
  selectAll(): void {
    this.setSelection(this.drawing().shapes.map((shape) => shape.id));
  }

  /** Picks a tool. A shape tool clears the selection, so the next click draws. */
  setTool(tool: ShapeTool): void {
    if (tool !== 'select') {
      this.setSelection([]);
    }
    this.tool.set(tool);
  }

  /**
   * Adds an image as a layer on top, centred on a point in percent of the artboard or on the
   * artboard, and selects it. Returns its id.
   */
  addImage(source: ImageSource, at?: Point): string {
    const shape = createImageShape(this.drawing(), source, at);
    this.tool.set('select');
    this.edit(addShape(this.drawing(), shape));
    this.setSelection([shape.id]);
    return shape.id;
  }

  /** Reads image files and adds each as a layer; `imageError` tells of any that can't be read. */
  async addImageFiles(files: readonly File[], at?: Point): Promise<void> {
    for (const file of files) {
      try {
        this.addImage(await this.imageReader.read(file), at);
      } catch {
        this.imageError.emit(`Could not read ${file.name} as an image.`);
      }
    }
  }

  /** Opens the file picker for adding images. */
  pickImages(): void {
    this.imageInput()?.nativeElement.click();
  }

  /**
   * Masks the selected image with a rectangle, circle or free-form outline and starts editing
   * the mask, or shows all of the image again with null.
   */
  setMask(kind: ShapeKind | null): void {
    const shape = this.selectedShape();
    if (!shape?.image) {
      return;
    }
    this.selectedNode.set(null);
    this.replaceShape(setImageMask(shape, kind));
    this.editingMask.set(kind !== null);
  }

  /** Starts editing the selected image's mask, giving it one first if it has none, or stops. */
  editMask(editing = true): void {
    const image = this.selectedImage();
    if (!editing || !image) {
      this.editingMask.set(false);
    } else if (!image.mask) {
      this.setMask('rect');
    } else {
      this.selectedNode.set(null);
      this.editingMask.set(true);
    }
  }

  /** Turns the selected shape into another kind, keeping where it is. */
  setKind(kind: ShapeKind): void {
    const shape = this.selectedShape();
    if (!shape || shape.kind === kind) {
      return;
    }
    const others = this.drawing().shapes.filter((s) => s.id !== shape.id);
    this.selectedNode.set(null);
    this.replaceShape(convertShape(shape, kind, this.size(), others));
  }

  setRatio(id: string): void {
    const shape = this.selectedShape();
    const preset = RATIO_PRESETS.find((p) => p.id === id);
    if (shape && preset && preset !== shape.ratio) {
      this.replaceShape(setShapeRatio(shape, preset, this.size()));
    }
  }

  setOrientation(orientation: Orientation): void {
    const shape = this.selectedShape();
    if (shape && orientation !== shape.orientation) {
      this.replaceShape(setShapeOrientation(shape, orientation, this.size()));
    }
  }

  /** Changes the selected shapes' colours or stroke width as one undoable step. */
  setStyle(style: Partial<ShapeStyle>): void {
    this.previewStyle(style);
    this.commit();
  }

  /** Brings the selected shapes forward or to the front, or sends them backward or to the back. */
  arrange(arrange: Arrange): void {
    this.edit(arrangeShapes(this.drawing(), this.selected(), arrange));
  }

  /** Gives a shape a new name, as an undoable step. */
  rename(id: string, name: string): void {
    const shape = findShape(this.drawing(), id);
    const trimmed = name.trim();
    if (shape && trimmed && trimmed !== shape.name) {
      this.edit(updateShape(this.drawing(), id, { name: trimmed }));
    }
  }

  /** Moves a shape to a place in the painting order, 0 being the bottom. */
  moveTo(id: string, index: number): void {
    this.edit(moveShapeTo(this.drawing(), id, index));
  }

  /** Copies the selected shapes, each just above its original, and selects the copies. */
  duplicate(): void {
    const result = duplicateShapes(this.drawing(), this.selected());
    if (result.ids.length) {
      this.edit(result.drawing);
      this.setSelection(result.ids);
    }
  }

  deleteSelected(): void {
    const ids = this.selected();
    if (ids.length) {
      this.selected.set([]);
      this.selectedNode.set(null);
      this.edit(removeShapes(this.drawing(), ids));
    }
  }

  /**
   * Changes the artboard's size, keeping the shapes where they are in pixels. It can't get smaller
   * than the shapes reach.
   */
  resize(width: number, height: number): void {
    this.edit(resizeArtboard(this.drawing(), width, height));
  }

  /** Replaces the whole drawing, such as one read from a file, as one undoable step. */
  setDrawing(drawing: Drawing): void {
    this.setSelection([]);
    this.tool.set('select');
    this.edit(drawing);
  }

  undo(): void {
    const { undo, redo } = this.history();
    if (undo.length === 0) {
      return;
    }
    this.history.set({ undo: undo.slice(0, -1), redo: [...redo, this.drawing()] });
    this.drawing.set(undo[undo.length - 1]);
    this.dropMissingSelection();
  }

  redo(): void {
    const { undo, redo } = this.history();
    if (redo.length === 0) {
      return;
    }
    this.history.set({ undo: [...undo, this.drawing()], redo: redo.slice(0, -1) });
    this.drawing.set(redo[redo.length - 1]);
    this.dropMissingSelection();
  }

  protected previewStyle(style: Partial<ShapeStyle>): void {
    const ids = this.selected();
    if (ids.length) {
      this.preview(updateShapes(this.drawing(), ids, style));
    }
  }

  protected previewBackground(background: string | null): void {
    this.preview({ ...this.drawing(), background });
  }

  /** Ends a change that was previewed, recording it as one step. */
  protected commit(): void {
    const before = this.pendingBefore;
    this.pendingBefore = null;
    if (before) {
      this.record(before);
    }
  }

  protected onSizeChange(field: HTMLInputElement, side: 'width' | 'height'): void {
    const value = field.valueAsNumber;
    if (Number.isFinite(value)) {
      const { width, height } = this.drawing();
      this.resize(side === 'width' ? value : width, side === 'height' ? value : height);
    }
    // Show the size actually used, e.g. after typing less than the shapes need.
    field.value = String(this.drawing()[side]);
  }

  protected setPath(path: FreePath): void {
    const shape = this.selectedShape();
    if (shape && this.free()) {
      this.drawing.update((d) =>
        shape.image ? updateMask(d, shape.id, { path }) : updateShape(d, shape.id, { path }),
      );
    }
  }

  /** The node toolbar reports the path as it was before an edit; the drawing before it follows. */
  protected recordPathEdit(before: FreePath): void {
    const shape = this.selectedShape();
    if (shape && this.free()) {
      const d = this.drawing();
      this.record(
        shape.image
          ? updateMask(d, shape.id, { path: before })
          : updateShape(d, shape.id, { path: before }),
      );
    }
  }

  protected onImagesPicked(field: HTMLInputElement): void {
    const files = [...(field.files ?? [])];
    // Picking the same file again should still add it.
    field.value = '';
    void this.addImageFiles(files);
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || isTextField(event.target)) {
      return;
    }
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    const action = mod ? this.modShortcut(event, key) : this.plainShortcut(event, key);
    if (action) {
      event.preventDefault();
      action();
    }
  }

  /** Ctrl or Cmd with a key: history, duplicating, selecting all and the stacking order. */
  private modShortcut(event: KeyboardEvent, key: string): (() => void) | null {
    if (key === 'z') {
      return event.shiftKey ? () => this.redo() : () => this.undo();
    }
    if (key === 'y') {
      return () => this.redo();
    }
    if (key === 'd') {
      return () => this.duplicate();
    }
    if (key === 'a') {
      return () => this.selectAll();
    }
    // By key position as well, for layouts where [ and ] need another modifier.
    if (key === ']' || key === '}' || event.code === 'BracketRight') {
      return () => this.arrange(event.shiftKey ? 'front' : 'forward');
    }
    if (key === '[' || key === '{' || event.code === 'BracketLeft') {
      return () => this.arrange(event.shiftKey ? 'back' : 'backward');
    }
    return null;
  }

  /** A key on its own: deleting, leaving the selection, and picking tools. */
  private plainShortcut(event: KeyboardEvent, key: string): (() => void) | null {
    if (event.altKey) {
      return null;
    }
    if (key === 'delete' || key === 'backspace') {
      return this.selected().length ? () => this.deleteSelected() : null;
    }
    if (key === 'escape') {
      return () => {
        this.tool.set('select');
        if (this.editingMask()) {
          this.editingMask.set(false);
        } else {
          this.setSelection([]);
        }
      };
    }
    if (key === 'i' && this.images()) {
      return () => this.pickImages();
    }
    const tool = TOOLS.find((t) => t.key.toLowerCase() === key);
    return tool ? () => this.setTool(tool.id) : null;
  }

  /** Replaces the selected shape with a changed one, as one undoable step. */
  private replaceShape(shape: Shape): void {
    this.edit(updateShape(this.drawing(), shape.id, shape));
  }

  private preview(next: Drawing): void {
    this.pendingBefore ??= this.drawing();
    this.drawing.set(next);
  }

  /** Sets the drawing and records the one before it, unless nothing changed. */
  private edit(next: Drawing): void {
    const before = this.drawing();
    if (next !== before) {
      this.drawing.set(next);
      this.record(before);
    }
  }

  /** Adds a state to return to on undo, and forgets what could be redone. */
  protected record(before: Drawing): void {
    if (before === this.drawing()) {
      return;
    }
    this.history.update(({ undo }) => ({
      undo: [...undo, before].slice(-HISTORY_LIMIT),
      redo: [],
    }));
  }

  /**
   * Removes a shape that was started but has nothing to draw. If placing it was the last step,
   * that step is forgotten too, so undo doesn't bring back an empty shape.
   */
  private discard(id: string): void {
    const { undo } = this.history();
    const last = undo[undo.length - 1];
    this.drawing.update((d) => removeShape(d, id));
    if (last && !findShape(last, id)) {
      this.history.update((h) => ({ ...h, undo: h.undo.slice(0, -1) }));
    }
  }

  /** After an undo or redo, selected shapes, or the mask being edited, may no longer be there. */
  private dropMissingSelection(): void {
    const drawing = this.drawing();
    const ids = this.selected();
    const kept = ids.filter((id) => findShape(drawing, id));
    if (kept.length !== ids.length) {
      this.selected.set(kept);
      this.selectedNode.set(null);
    }
    if (!this.selectedImage()?.mask) {
      this.editingMask.set(false);
    }
  }
}
