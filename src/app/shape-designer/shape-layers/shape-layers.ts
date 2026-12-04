import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { Component, computed, input, model, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Size } from '../../shape-core';
import { Arrange, kindIcon, Shape } from '../drawing';
import { ShapeGraphics } from '../shape-graphics/shape-graphics';

/**
 * The shapes as a list of layers, top shape first, each with a thumbnail. Click a layer to select
 * it, drag it by its handle to change the stacking order, and use the buttons above the list to
 * arrange, duplicate or delete the selected shape.
 */
@Component({
  selector: 'app-shape-layers',
  imports: [
    CdkDrag,
    CdkDragHandle,
    CdkDropList,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    ShapeGraphics,
  ],
  templateUrl: './shape-layers.html',
  styleUrl: './shape-layers.scss',
})
export class ShapeLayers {
  /** Bottom first, as they are painted. */
  readonly shapes = input.required<readonly Shape[]>();
  /** The artboard's size in pixels and its colour, for the thumbnails. */
  readonly size = input.required<Size>();
  readonly background = input<string | null>(null);
  readonly selected = model<string | null>(null);

  /** A shape was dragged to a place in the painting order, 0 being the bottom. */
  readonly moveTo = output<{ id: string; index: number }>();
  readonly arrange = output<Arrange>();
  readonly duplicate = output<void>();
  readonly delete = output<void>();

  protected readonly kindIcon = kindIcon;
  protected readonly viewBox = computed(() => `0 0 ${this.size().width} ${this.size().height}`);

  /** Top first, as in most drawing tools. */
  protected readonly layers = computed(() => [...this.shapes()].reverse());

  /** Where the selected shape is in the painting order, for what it can still be moved. */
  protected readonly position = computed(() => {
    const index = this.shapes().findIndex((shape) => shape.id === this.selected());
    return index === -1
      ? null
      : { canRaise: index < this.shapes().length - 1, canLower: index > 0 };
  });

  protected drop(event: CdkDragDrop<Shape[]>): void {
    if (event.previousIndex === event.currentIndex) {
      return;
    }
    const layers = this.layers();
    const shape = layers[event.previousIndex];
    // The list is top first; the painting order is bottom first.
    this.moveTo.emit({ id: shape.id, index: layers.length - 1 - event.currentIndex });
  }
}
