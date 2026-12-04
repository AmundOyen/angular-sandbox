import { Component, computed, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';

let nextId = 0;

/** `#rgb` or `#rrggbb`, with or without the `#`, as lowercase `#rrggbb`; null if it isn't one. */
export function parseHexColor(text: string): string | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim());
  if (!match) {
    return null;
  }
  const hex = match[1].toLowerCase();
  return hex.length === 3 ? `#${[...hex].map((c) => c + c).join('')}` : `#${hex}`;
}

/**
 * A colour picker, its hex code, and a switch for no colour at all.
 *
 * `changing` fires as the picker moves, so the drawing can follow; `changed` fires once when a
 * colour is committed (the picker closes, the hex code is entered, or "None" is toggled), to
 * record the edit as one undo step. Turning "None" off brings back the colour used before.
 *
 * With `mixed`, the shapes it edits have different colours: it shows "Mixed" instead of one,
 * and whatever is picked, including none, applies to all of them.
 */
@Component({
  selector: 'app-color-field',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './color-field.html',
  styleUrl: './color-field.scss',
})
export class ColorField {
  readonly label = input.required<string>();
  /** A `#rrggbb` colour, or null for none. */
  readonly value = input.required<string | null>();
  /** The colour differs between the things it edits; `value` is then ignored. */
  readonly mixed = input(false);

  readonly changing = output<string | null>();
  readonly changed = output<void>();

  private readonly id = nextId++;
  protected readonly labelId = `color-field-label-${this.id}`;
  protected readonly hexId = `color-field-hex-${this.id}`;

  /** The colour "None" turns back into, and what the picker shows meanwhile. */
  protected readonly lastColor = signal('#000000');

  protected onPick(picker: HTMLInputElement): void {
    this.lastColor.set(picker.value);
    this.changing.emit(picker.value);
  }

  protected onHexChange(field: HTMLInputElement): void {
    const color = parseHexColor(field.value);
    if (color && (this.mixed() || color !== this.value())) {
      this.lastColor.set(color);
      this.changing.emit(color);
      this.changed.emit();
    }
    // Show the colour actually used, e.g. after typing something that isn't one.
    field.value = this.mixed() ? '' : (this.value() ?? '');
  }

  /** A colour is shown, or several: the toggle turns them off. */
  protected readonly hasColor = computed(() => this.mixed() || !!this.value());

  protected toggleNone(): void {
    const value = this.value();
    if (value && !this.mixed()) {
      this.lastColor.set(value);
    }
    this.changing.emit(this.hasColor() ? null : this.lastColor());
    this.changed.emit();
  }
}
