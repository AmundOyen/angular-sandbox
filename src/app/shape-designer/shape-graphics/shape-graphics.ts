import { Component, computed, input } from '@angular/core';
import { Size } from '../../shape-core';
import { Shape, shapeGraphic, ShapeGraphic } from '../drawing';

/**
 * Draws shapes inside an `<svg>` whose `viewBox` is the artboard's size in pixels, bottom shape
 * first. Put it on a `<g>`: `<g shapeGraphics [shapes]="shapes" [size]="size"></g>`.
 *
 * With `interactive`, each element carries its shape's id in `data-shape-id`, so a pointer
 * handler on the `<svg>` can tell which shape was hit.
 */
@Component({
  selector: 'g[shapeGraphics]',
  template: `
    @for (graphic of graphics(); track graphic.id) {
      @switch (graphic.element) {
        @case ('rect') {
          <svg:rect
            [attr.data-shape-id]="interactive() ? graphic.id : null"
            [attr.x]="graphic.x"
            [attr.y]="graphic.y"
            [attr.width]="graphic.width"
            [attr.height]="graphic.height"
            [attr.fill]="graphic.paint.fill"
            [attr.stroke]="graphic.paint.stroke"
            [attr.stroke-width]="graphic.paint.strokeWidth"
          />
        }
        @case ('ellipse') {
          <svg:ellipse
            [attr.data-shape-id]="interactive() ? graphic.id : null"
            [attr.cx]="graphic.cx"
            [attr.cy]="graphic.cy"
            [attr.rx]="graphic.rx"
            [attr.ry]="graphic.ry"
            [attr.fill]="graphic.paint.fill"
            [attr.stroke]="graphic.paint.stroke"
            [attr.stroke-width]="graphic.paint.strokeWidth"
          />
        }
        @case ('path') {
          <svg:path
            [attr.data-shape-id]="interactive() ? graphic.id : null"
            [attr.d]="graphic.d"
            [attr.fill]="graphic.paint.fill"
            [attr.stroke]="graphic.paint.stroke"
            [attr.stroke-width]="graphic.paint.strokeWidth"
          />
        }
      }
    }
  `,
})
export class ShapeGraphics {
  readonly shapes = input.required<readonly Shape[]>();
  /** The artboard's size in pixels. */
  readonly size = input.required<Size>();
  readonly interactive = input(false);

  protected readonly graphics = computed(() =>
    this.shapes()
      .map((shape) => shapeGraphic(shape, this.size()))
      .filter((graphic): graphic is ShapeGraphic => graphic !== null),
  );
}
