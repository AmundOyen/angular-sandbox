import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { Size } from '../../shape-core';
import { Shape, shapeGraphic, ShapeGraphic } from '../drawing';

let nextId = 0;

/**
 * Draws shapes inside an `<svg>` whose `viewBox` is the artboard's size in pixels, bottom shape
 * first. Put it on a `<g>`: `<g shapeGraphics [shapes]="shapes" [size]="size"></g>`. An image is
 * cut to its mask with a clip path whose id is unique to this instance.
 *
 * With `interactive`, each element carries its shape's id in `data-shape-id`, so a pointer
 * handler on the `<svg>` can tell which shape was hit. With `outlines`, it draws only the shapes'
 * outlines, an image's being its mask, for the page to style. The image whose id is `revealed`
 * also shows its hidden part, faintly.
 */
@Component({
  selector: 'g[shapeGraphics]',
  imports: [NgTemplateOutlet],
  template: `
    @for (graphic of graphics(); track graphic.id; let i = $index) {
      @let shapeId = interactive() ? graphic.id : null;
      @if (graphic.element !== 'image') {
        <ng-container
          [ngTemplateOutlet]="outline"
          [ngTemplateOutletContext]="{ $implicit: graphic, paint: graphic.paint, id: shapeId }"
        />
      } @else if (outlines()) {
        <ng-container
          [ngTemplateOutlet]="outline"
          [ngTemplateOutletContext]="{ $implicit: graphic.clip, paint: graphic.paint, id: null }"
        />
      } @else {
        @let clipId = idPrefix + '-' + i;
        <svg:clipPath [attr.id]="clipId">
          <ng-container
            [ngTemplateOutlet]="outline"
            [ngTemplateOutletContext]="{ $implicit: graphic.clip, paint: null, id: null }"
          />
        </svg:clipPath>
        @if (graphic.id === revealed()) {
          <svg:image
            class="revealed"
            opacity="0.3"
            preserveAspectRatio="none"
            [attr.href]="graphic.href"
            [attr.x]="graphic.x"
            [attr.y]="graphic.y"
            [attr.width]="graphic.width"
            [attr.height]="graphic.height"
          />
        }
        <svg:image
          preserveAspectRatio="none"
          [attr.data-shape-id]="shapeId"
          [attr.href]="graphic.href"
          [attr.x]="graphic.x"
          [attr.y]="graphic.y"
          [attr.width]="graphic.width"
          [attr.height]="graphic.height"
          [attr.clip-path]="'url(#' + clipId + ')'"
        />
        @if (graphic.paint.stroke !== 'none') {
          <ng-container
            [ngTemplateOutlet]="outline"
            [ngTemplateOutletContext]="{
              $implicit: graphic.clip,
              paint: graphic.paint,
              id: shapeId,
            }"
          />
        }
      }
    }

    <!-- A rectangle, ellipse or path, painted if a paint is given. -->
    <ng-template #outline let-g let-paint="paint" let-id="id">
      @switch (g.element) {
        @case ('rect') {
          <svg:rect
            [attr.data-shape-id]="id"
            [attr.x]="g.x"
            [attr.y]="g.y"
            [attr.width]="g.width"
            [attr.height]="g.height"
            [attr.fill]="paint?.fill"
            [attr.stroke]="paint?.stroke"
            [attr.stroke-width]="paint?.strokeWidth"
          />
        }
        @case ('ellipse') {
          <svg:ellipse
            [attr.data-shape-id]="id"
            [attr.cx]="g.cx"
            [attr.cy]="g.cy"
            [attr.rx]="g.rx"
            [attr.ry]="g.ry"
            [attr.fill]="paint?.fill"
            [attr.stroke]="paint?.stroke"
            [attr.stroke-width]="paint?.strokeWidth"
          />
        }
        @case ('path') {
          <svg:path
            [attr.data-shape-id]="id"
            [attr.d]="g.d"
            [attr.fill]="paint?.fill"
            [attr.stroke]="paint?.stroke"
            [attr.stroke-width]="paint?.strokeWidth"
          />
        }
      }
    </ng-template>
  `,
})
export class ShapeGraphics {
  readonly shapes = input.required<readonly Shape[]>();
  /** The artboard's size in pixels. */
  readonly size = input.required<Size>();
  readonly interactive = input(false);
  /** Draws only outlines: no images, and the paint left for the page to style. */
  readonly outlines = input(false);
  /** An image layer that also shows what its mask hides, faintly. */
  readonly revealed = input<string | null>(null);

  protected readonly idPrefix = `shape-clip-${nextId++}`;

  protected readonly graphics = computed(() =>
    this.shapes()
      .map((shape) => shapeGraphic(shape, this.size()))
      .filter((graphic): graphic is ShapeGraphic => graphic !== null),
  );
}
