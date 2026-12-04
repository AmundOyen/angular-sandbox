import { Component, computed, input } from '@angular/core';
import { artboardSize, Drawing, DrawingFit, drawingViewBox } from '../drawing';
import { ShapeGraphics } from '../shape-graphics/shape-graphics';

/**
 * Shows a drawing as an inline SVG that scales to the element's width: the whole artboard, or
 * with `fit="content"` only the part the shapes cover. Content inside the element is shown
 * instead while there are no shapes to fit to.
 */
@Component({
  selector: 'shape-viewer',
  imports: [ShapeGraphics],
  templateUrl: './shape-viewer.html',
  styleUrl: './shape-viewer.scss',
})
export class ShapeViewer {
  readonly drawing = input.required<Drawing>();
  readonly fit = input<DrawingFit>('canvas');
  /** Describes the drawing for screen readers. */
  readonly label = input('');

  protected readonly size = computed(() => artboardSize(this.drawing()));
  protected readonly box = computed(() => drawingViewBox(this.drawing(), this.fit()));

  protected readonly viewBox = computed(() => {
    const box = this.box();
    return box ? `${box.x} ${box.y} ${box.width} ${box.height}` : null;
  });

  protected readonly ariaLabel = computed(() => {
    const count = this.drawing().shapes.length;
    return this.label() || `Drawing with ${count} ${count === 1 ? 'shape' : 'shapes'}`;
  });
}
