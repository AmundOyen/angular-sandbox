import { CdkCopyToClipboard } from '@angular/cdk/clipboard';
import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  canDeleteNode,
  closePath,
  cssShape,
  deleteNode,
  FreePath,
  freeMaskCss,
  isUsable,
  nodeType,
  NodeType,
  pathBounds,
  setMirrored,
  setNodeType,
  setRadius,
} from './free-path';
import { ImageMaskStore } from './image-mask-store';
import {
  clipPath,
  cropStyles,
  maskCss,
  MaskMode,
  ORIENTATION_OPTIONS,
  RATIO_PRESETS,
  SHAPE_OPTIONS,
} from './mask';
import { PathSelector } from './path-selector/path-selector';
import { RadiusSlider } from './radius-slider/radius-slider';
import { RectSelector } from './rect-selector/rect-selector';

@Component({
  imports: [
    CdkCopyToClipboard,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatProgressBarModule,
    MatSlideToggleModule,
    MatTooltipModule,
    PathSelector,
    RadiusSlider,
    RectSelector,
  ],
  selector: 'app-image-mask',
  styleUrl: './image-mask.scss',
  templateUrl: './image-mask.html',
})
export class ImageMask {
  protected readonly store = inject(ImageMaskStore);
  private readonly snackBar = inject(MatSnackBar);

  protected readonly ratioPresets = RATIO_PRESETS;
  protected readonly shapeOptions = SHAPE_OPTIONS;
  protected readonly orientationOptions = ORIENTATION_OPTIONS;
  protected readonly dragOver = signal(false);

  protected readonly free = computed(() => this.store.shape() === 'free');

  /** The free-form node selected in the editor, if any. */
  protected readonly selectedNode = signal<number | null>(null);

  /** The selected free-form node and what can be done with it, for the node toolbar. */
  protected readonly nodeName = computed(() => {
    const sel = this.selected();
    return sel ? `Node ${sel.index + 1} of ${sel.count}` : '';
  });

  protected readonly selected = computed(() => {
    const index = this.selectedNode();
    const path = this.store.path();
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

  protected readonly nodeTypes: { id: NodeType; label: string; icon: string }[] = [
    { id: 'sharp', label: 'Sharp', icon: 'change_history' },
    { id: 'smooth', label: 'Smooth', icon: 'line_curve' },
    { id: 'rounded', label: 'Rounded', icon: 'rounded_corner' },
  ];

  protected setSelectedType(type: NodeType): void {
    const index = this.selectedNode();
    if (index !== null) {
      this.store.editPath(setNodeType(this.store.path(), index, type, this.imageSize()));
    }
  }

  protected setSelectedMirrored(mirrored: boolean): void {
    const index = this.selectedNode();
    if (index !== null) {
      this.store.editPath(setMirrored(this.store.path(), index, mirrored));
    }
  }

  protected deleteSelected(): void {
    const index = this.selectedNode();
    const path = this.store.path();
    if (index !== null && canDeleteNode(path)) {
      this.selectedNode.set(null);
      this.store.editPath(deleteNode(path, index));
    }
  }

  protected closeShape(): void {
    this.store.editPath(closePath(this.store.path()));
  }

  /** The largest radius the slider offers: half the image's shorter side. */
  protected readonly maxRadius = computed(() => {
    const { width, height } = this.imageSize();
    return Math.max(1, Math.round(Math.min(width, height) / 2));
  });

  /** The path before the toolbar's radius slider started moving, so a slide is one undo step. */
  private radiusBefore: FreePath | null = null;

  protected previewRadius(index: number, radius: number): void {
    this.radiusBefore ??= this.store.path();
    this.store.path.set(setRadius(this.store.path(), index, Math.max(1, radius)));
  }

  protected commitRadius(): void {
    const before = this.radiusBefore;
    this.radiusBefore = null;
    if (before) {
      this.store.recordPathEdit(before);
    }
  }

  /** The image's size in pixels, which rounded corners need to stay circular. */
  protected readonly imageSize = computed(() => {
    const image = this.store.image();
    return image ? { width: image.width, height: image.height } : { width: 100, height: 100 };
  });

  /** The area the mask covers: the rectangle, or the box around the free-form shape. */
  protected readonly area = computed(() =>
    this.free() ? pathBounds(this.store.path(), this.imageSize()) : this.store.rect(),
  );

  protected readonly clipPath = computed(() =>
    this.free()
      ? cssShape(this.store.path(), undefined, this.imageSize())
      : clipPath(this.store.rect(), this.store.shape()),
  );

  protected readonly crop = computed(() => {
    const image = this.store.image();
    const area = this.area();
    if (!image || !area) {
      return null;
    }
    return {
      ...cropStyles(area, image.width, image.height),
      // A free-form shape is cut out of its bounding box after scaling it to fill the frame.
      clipPath: this.free() ? cssShape(this.store.path(), area, this.imageSize()) : null,
    };
  });

  protected readonly css = computed(() => {
    const image = this.store.image();
    if (!image) {
      return '';
    }
    return this.free()
      ? freeMaskCss(this.store.mode(), this.store.path(), image.width, image.height)
      : maskCss(
          this.store.mode(),
          this.store.rect(),
          image.width,
          image.height,
          this.store.shape(),
        );
  });

  /** The selection in image pixels, for the readout under the editor. */
  protected readonly pixels = computed(() => {
    const image = this.store.image();
    const rect = this.area();
    if (!image || !rect) {
      return null;
    }
    return {
      x: Math.round((rect.x * image.width) / 100),
      y: Math.round((rect.y * image.height) / 100),
      width: Math.round((rect.width * image.width) / 100),
      height: Math.round((rect.height * image.height) / 100),
    };
  });

  protected onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // Reset so choosing the same file again still fires a change event.
    input.value = '';
    if (file) {
      void this.store.open(file);
    }
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragOver.set(true);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragOver.set(false);
    const file = event.dataTransfer?.files[0];
    if (file) {
      void this.store.open(file);
    }
  }

  protected setMode(mode: MaskMode): void {
    this.store.mode.set(mode);
  }

  protected onCopied(copied: boolean): void {
    this.snackBar.open(copied ? 'CSS copied to clipboard' : 'Could not copy the CSS', undefined, {
      duration: 2500,
    });
  }
}
