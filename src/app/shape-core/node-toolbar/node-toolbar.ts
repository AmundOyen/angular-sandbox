import { Component, computed, input, model, output } from '@angular/core';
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
  setMirrored,
  setNodeType,
  setRadius,
} from '../free-path';
import { Size } from '../rect';
import { SliderField } from '../slider-field/slider-field';

/**
 * A toolbar for the selected node of a free-form shape: its type (sharp, smooth or rounded),
 * whether its handles mirror, its radius, closing the shape from the first node, and deleting it.
 * It always takes its space, so selecting a node doesn't move what is below it.
 *
 * Like the path selector, it changes `path` and emits `edited` with the path as it was before
 * each finished edit, so a radius slide is one undo step however far it moved.
 */
@Component({
  selector: 'app-node-toolbar',
  imports: [
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatSlideToggleModule,
    MatTooltipModule,
    SliderField,
  ],
  templateUrl: './node-toolbar.html',
  styleUrl: './node-toolbar.scss',
})
export class NodeToolbar {
  readonly path = model.required<FreePath>();
  /** The selected node; deleting it clears the selection. */
  readonly selected = model<number | null>(null);
  /** The area's size in pixels, which radii are measured in. */
  readonly size = input.required<Size>();

  /** Emits the path as it was before a finished edit, so the edit can be undone. */
  readonly edited = output<FreePath>();

  protected readonly nodeTypes: { id: NodeType; label: string; icon: string }[] = [
    { id: 'sharp', label: 'Sharp', icon: 'change_history' },
    { id: 'smooth', label: 'Smooth', icon: 'line_curve' },
    { id: 'rounded', label: 'Rounded', icon: 'rounded_corner' },
  ];

  /** The selected node and what can be done with it. */
  protected readonly current = computed(() => {
    const index = this.selected();
    const path = this.path();
    const node = index === null ? undefined : path.nodes[index];
    if (index === null || !node) {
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
    const current = this.current();
    return current ? `Node ${current.index + 1} of ${current.count}` : '';
  });

  /** The largest radius the slider offers: half the area's shorter side. */
  protected readonly maxRadius = computed(() => {
    const { width, height } = this.size();
    return Math.max(1, Math.round(Math.min(width, height) / 2));
  });

  /** The path before the radius slider started moving, so a slide is one undo step. */
  private radiusBefore: FreePath | null = null;

  protected setType(type: NodeType): void {
    const index = this.selected();
    if (index !== null) {
      this.edit(setNodeType(this.path(), index, type, this.size()));
    }
  }

  protected setMirrored(mirrored: boolean): void {
    const index = this.selected();
    if (index !== null) {
      this.edit(setMirrored(this.path(), index, mirrored));
    }
  }

  protected deleteSelected(): void {
    const index = this.selected();
    const path = this.path();
    if (index !== null && canDeleteNode(path)) {
      this.selected.set(null);
      this.edit(deleteNode(path, index));
    }
  }

  protected closeShape(): void {
    this.edit(closePath(this.path()));
  }

  protected previewRadius(index: number, radius: number): void {
    this.radiusBefore ??= this.path();
    this.path.set(setRadius(this.path(), index, Math.max(1, radius)));
  }

  protected commitRadius(): void {
    const before = this.radiusBefore;
    this.radiusBefore = null;
    if (before && before !== this.path()) {
      this.edited.emit(before);
    }
  }

  private edit(path: FreePath): void {
    const before = this.path();
    if (path !== before) {
      this.path.set(path);
      this.edited.emit(before);
    }
  }
}
