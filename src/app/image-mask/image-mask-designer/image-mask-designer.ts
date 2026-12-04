import { Component, computed, input, model, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  canDeleteNode,
  closePath,
  deleteNode,
  FreePath,
  isUsable,
  nodeType,
  NodeType,
  pathFromEllipse,
  pathFromRect,
  setMirrored,
  setNodeType,
  setRadius,
  Size,
} from '../free-path';
import {
  fitToRatio,
  hasOrientation,
  MaskRect,
  MaskShape,
  Orientation,
  ORIENTATION_OPTIONS,
  RATIO_PRESETS,
  SHAPE_OPTIONS,
  turnRect,
} from '../mask';
import {
  DEFAULT_MASK,
  EMPTY_HISTORY,
  MaskHistory,
  maskArea,
  MaskValue,
  percentRatio,
} from '../mask-value';
import { PathSelector } from '../path-selector/path-selector';
import { RadiusSlider } from '../radius-slider/radius-slider';
import { RectSelector } from '../rect-selector/rect-selector';

/** How many edits can be undone. */
const HISTORY_LIMIT = 100;

/**
 * Edits the visible area of an image: a rectangle, an ellipse or a free-form shape, with
 * undo and redo. Bind `mask` (and `history`, to keep undo across instances) two-way.
 */
@Component({
  imports: [
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatSlideToggleModule,
    MatTooltipModule,
    PathSelector,
    RadiusSlider,
    RectSelector,
  ],
  selector: 'image-mask-designer',
  styleUrl: './image-mask-designer.scss',
  templateUrl: './image-mask-designer.html',
})
export class ImageMaskDesigner {
  readonly src = input.required<string>();
  readonly alt = input('');
  /** The image's size in pixels, which ratios and rounded corners are measured in. */
  readonly imageSize = input.required<Size>();
  readonly mask = model<MaskValue>(DEFAULT_MASK);
  readonly history = model<MaskHistory>(EMPTY_HISTORY);
  /** Whether dragged nodes and handles line up with the image and other nodes. */
  readonly snap = model(true);

  protected readonly ratioPresets = RATIO_PRESETS;
  protected readonly shapeOptions = SHAPE_OPTIONS;
  protected readonly orientationOptions = ORIENTATION_OPTIONS;
  protected readonly nodeTypes: { id: NodeType; label: string; icon: string }[] = [
    { id: 'sharp', label: 'Sharp', icon: 'change_history' },
    { id: 'smooth', label: 'Smooth', icon: 'line_curve' },
    { id: 'rounded', label: 'Rounded', icon: 'rounded_corner' },
  ];

  readonly canUndo = computed(() => this.history().undo.length > 0);
  readonly canRedo = computed(() => this.history().redo.length > 0);

  protected readonly free = computed(() => this.mask().shape === 'free');

  /** Free-form and 1:1 look the same either way round, so only other ratios can be turned. */
  protected readonly orientable = computed(() => hasOrientation(this.mask().ratio.value));

  /** The ratio in effect, expressed as percent width / percent height for the current image. */
  protected readonly percentRatio = computed(() => percentRatio(this.mask(), this.imageSize()));

  /** The free-form node selected in the editor, if any. */
  protected readonly selectedNode = signal<number | null>(null);

  /** The selected free-form node and what can be done with it, for the node toolbar. */
  protected readonly selected = computed(() => {
    const index = this.selectedNode();
    const path = this.mask().path;
    const node = index === null ? undefined : path.nodes[index];
    if (!this.free() || index === null || !node) {
      return null;
    }
    return {
      index,
      node,
      type: nodeType(node),
      count: path.nodes.length,
      canDelete: canDeleteNode(path),
      // Like clicking the first node while drawing.
      canClose: index === 0 && !path.closed && isUsable(path),
    };
  });

  protected readonly nodeName = computed(() => {
    const sel = this.selected();
    return sel ? `Node ${sel.index + 1} of ${sel.count}` : '';
  });

  /** The largest radius the slider offers: half the image's shorter side. */
  protected readonly maxRadius = computed(() => {
    const { width, height } = this.imageSize();
    return Math.max(1, Math.round(Math.min(width, height) / 2));
  });

  /** The selection in image pixels, for the readout under the editor. */
  protected readonly pixels = computed(() => {
    const image = this.imageSize();
    const rect = maskArea(this.mask(), image);
    if (!rect) {
      return null;
    }
    return {
      x: Math.round((rect.x * image.width) / 100),
      y: Math.round((rect.y * image.height) / 100),
      width: Math.round((rect.width * image.width) / 100),
      height: Math.round((rect.height * image.height) / 100),
    };
  });

  /** The path before the toolbar's radius slider started moving, so a slide is one undo step. */
  private radiusBefore: FreePath | null = null;

  setShape(shape: MaskShape): void {
    const before = this.mask();
    if (shape === before.shape) {
      return;
    }
    // Start the free-form shape from the outline the user already has, ready to edit.
    const path =
      shape === 'free' && before.path.nodes.length === 0
        ? before.shape === 'circle'
          ? pathFromEllipse(before.rect)
          : pathFromRect(before.rect)
        : before.path;
    this.mask.set({ ...before, shape, path });
    this.record(before);
  }

  setRatio(id: string): void {
    const preset = RATIO_PRESETS.find((p) => p.id === id);
    const before = this.mask();
    if (!preset || preset === before.ratio) {
      return;
    }
    const next = { ...before, ratio: preset };
    this.mask.set({ ...next, rect: fitToRatio(before.rect, percentRatio(next, this.imageSize())) });
    this.record(before);
  }

  setOrientation(orientation: Orientation): void {
    const before = this.mask();
    if (orientation === before.orientation) {
      return;
    }
    const image = this.imageSize();
    const next = { ...before, orientation };
    // Turn the current area rather than refit it, so flipping back and forth doesn't shrink it.
    const turned = turnRect(before.rect, image.width / image.height);
    this.mask.set({ ...next, rect: fitToRatio(turned, percentRatio(next, image)) });
    this.record(before);
  }

  /** Replaces the whole mask, such as one read from a file, as one undoable step. */
  setMask(mask: MaskValue): void {
    const before = this.mask();
    if (mask === before) {
      return;
    }
    this.selectedNode.set(null);
    this.mask.set(mask);
    this.record(before);
  }

  /** Replaces the free-form path as one undoable step. */
  editPath(path: FreePath): void {
    const before = this.mask().path;
    this.setPath(path);
    this.recordPathEdit(before);
  }

  undo(): void {
    const { undo, redo } = this.history();
    if (undo.length === 0) {
      return;
    }
    this.history.set({ undo: undo.slice(0, -1), redo: [...redo, this.mask()] });
    this.mask.set(undo[undo.length - 1]);
  }

  redo(): void {
    const { undo, redo } = this.history();
    if (redo.length === 0) {
      return;
    }
    this.history.set({ undo: [...undo, this.mask()], redo: redo.slice(0, -1) });
    this.mask.set(redo[redo.length - 1]);
  }

  protected setPath(path: FreePath): void {
    this.mask.update((mask) => ({ ...mask, path }));
  }

  protected setRect(rect: MaskRect): void {
    this.mask.update((mask) => ({ ...mask, rect }));
  }

  /**
   * Records `before` as the path to return to on undo, after the path has been changed from it.
   * Drags change the path many times and record once, when they end.
   */
  protected recordPathEdit(before: FreePath): void {
    if (before !== this.mask().path) {
      this.record({ ...this.mask(), path: before });
    }
  }

  /** Records `before` as the rectangle to return to on undo, like {@link recordPathEdit}. */
  protected recordRectEdit(before: MaskRect): void {
    if (before !== this.mask().rect) {
      this.record({ ...this.mask(), rect: before });
    }
  }

  protected setSelectedType(type: NodeType): void {
    const index = this.selectedNode();
    if (index !== null) {
      this.editPath(setNodeType(this.mask().path, index, type, this.imageSize()));
    }
  }

  protected setSelectedMirrored(mirrored: boolean): void {
    const index = this.selectedNode();
    if (index !== null) {
      this.editPath(setMirrored(this.mask().path, index, mirrored));
    }
  }

  protected deleteSelected(): void {
    const index = this.selectedNode();
    const path = this.mask().path;
    if (index !== null && canDeleteNode(path)) {
      this.selectedNode.set(null);
      this.editPath(deleteNode(path, index));
    }
  }

  protected closeShape(): void {
    this.editPath(closePath(this.mask().path));
  }

  protected previewRadius(index: number, radius: number): void {
    this.radiusBefore ??= this.mask().path;
    this.setPath(setRadius(this.mask().path, index, Math.max(1, radius)));
  }

  protected commitRadius(): void {
    const before = this.radiusBefore;
    this.radiusBefore = null;
    if (before) {
      this.recordPathEdit(before);
    }
  }

  /** Adds a state to return to on undo, and forgets what could be redone. */
  private record(before: MaskValue): void {
    this.history.update(({ undo }) => ({
      undo: [...undo, before].slice(-HISTORY_LIMIT),
      redo: [],
    }));
  }
}
