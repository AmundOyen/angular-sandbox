import { Component, input, output } from '@angular/core';
import { MatSliderModule } from '@angular/material/slider';

let nextId = 0;

/**
 * A slider for a rounded corner's radius in image pixels, with a label showing the value.
 * `changing` fires on every move while dragging, so the shape can follow; `changed` fires once
 * when the slide ends, to record it as one undo step.
 */
@Component({
  selector: 'app-radius-slider',
  imports: [MatSliderModule],
  templateUrl: './radius-slider.html',
  styleUrl: './radius-slider.scss',
})
export class RadiusSlider {
  readonly value = input.required<number>();
  readonly max = input.required<number>();

  readonly changing = output<number>();
  readonly changed = output<void>();

  protected readonly labelId = `radius-slider-label-${nextId++}`;
}
