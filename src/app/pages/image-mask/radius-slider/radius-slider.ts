import { Component, input, output } from '@angular/core';
import { MatSliderModule } from '@angular/material/slider';

let nextId = 0;

/**
 * A slider and a number field for a rounded corner's radius in image pixels.
 *
 * `changing` fires on every move of the slider and every valid keystroke in the field, so the
 * shape can follow; `changed` fires once when a slide ends or the field is committed (Enter or
 * leaving it), to record the edit as one undo step. Typed values are kept between 1 and `max`.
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

  private readonly id = nextId++;
  protected readonly labelId = `radius-slider-label-${this.id}`;
  protected readonly numberId = `radius-slider-number-${this.id}`;

  protected onNumberInput(field: HTMLInputElement): void {
    // While typing, a half-typed or empty value is left alone until it's a number.
    const value = field.valueAsNumber;
    if (Number.isFinite(value)) {
      this.changing.emit(this.clamp(value));
    }
  }

  protected onNumberChange(field: HTMLInputElement): void {
    this.changed.emit();
    // Show the radius actually used, e.g. after typing more than the maximum or clearing it.
    field.value = String(this.value());
  }

  private clamp(value: number): number {
    return Math.min(this.max(), Math.max(1, Math.round(value)));
  }
}
