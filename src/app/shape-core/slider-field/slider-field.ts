import { Component, input, output } from '@angular/core';
import { MatSliderModule } from '@angular/material/slider';

let nextId = 0;

/**
 * A labelled slider and a number field for a whole number of pixels, such as a rounded corner's
 * radius or a stroke width.
 *
 * `changing` fires on every move of the slider and every valid keystroke in the field, so the
 * shape can follow; `changed` fires once when a slide ends or the field is committed (Enter or
 * leaving it), to record the edit as one undo step. Typed values are kept between `min` and `max`.
 */
@Component({
  selector: 'app-slider-field',
  imports: [MatSliderModule],
  templateUrl: './slider-field.html',
  styleUrl: './slider-field.scss',
})
export class SliderField {
  readonly label = input.required<string>();
  readonly value = input.required<number>();
  readonly min = input(1);
  readonly max = input.required<number>();
  readonly disabled = input(false);

  readonly changing = output<number>();
  readonly changed = output<void>();

  private readonly id = nextId++;
  protected readonly labelId = `slider-field-label-${this.id}`;
  protected readonly numberId = `slider-field-number-${this.id}`;

  protected onNumberInput(field: HTMLInputElement): void {
    // While typing, a half-typed or empty value is left alone until it's a number.
    const value = field.valueAsNumber;
    if (Number.isFinite(value)) {
      this.changing.emit(this.clamp(value));
    }
  }

  protected onNumberChange(field: HTMLInputElement): void {
    this.changed.emit();
    // Show the value actually used, e.g. after typing more than the maximum or clearing it.
    field.value = String(this.value());
  }

  private clamp(value: number): number {
    return Math.min(this.max(), Math.max(this.min(), Math.round(value)));
  }
}
