import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SliderField } from './slider-field';

@Component({
  imports: [SliderField],
  template: `<app-slider-field
    label="Radius"
    [value]="value()"
    [min]="min()"
    [max]="200"
    [disabled]="disabled()"
    (changing)="moves.push($event)"
    (changed)="ends = ends + 1"
  />`,
})
class Host {
  readonly value = signal(20);
  readonly min = signal(1);
  readonly disabled = signal(false);
  readonly moves: number[] = [];
  ends = 0;
}

describe('SliderField', () => {
  it('labels the value and reports every move and the end of a slide', async () => {
    const fixture = TestBed.createComponent(Host);
    const host = fixture.componentInstance;
    const element: HTMLElement = fixture.nativeElement;
    await fixture.whenStable();

    const label = element.querySelector('.slider-label') as HTMLLabelElement;
    const input = element.querySelector('input[type="range"]') as HTMLInputElement;
    const number = element.querySelector('.slider-number') as HTMLInputElement;
    expect(number.value).toBe('20');
    expect(input.getAttribute('aria-labelledby')).toBe(label.id);
    expect(label.htmlFor).toBe(number.id);
    expect(label.textContent).toBe('Radius');

    for (const value of ['30', '45']) {
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    input.dispatchEvent(new Event('change'));
    expect(host.moves).toEqual([30, 45]);
    expect(host.ends).toBe(1);

    host.value.set(45);
    await fixture.whenStable();
    expect(number.value).toBe('45');
  });

  describe('number field', () => {
    let fixture: ReturnType<typeof TestBed.createComponent<Host>>;
    let host: Host;
    let number: HTMLInputElement;

    function type(value: string): void {
      number.value = value;
      number.dispatchEvent(new Event('input'));
    }

    beforeEach(async () => {
      fixture = TestBed.createComponent(Host);
      host = fixture.componentInstance;
      await fixture.whenStable();
      number = fixture.nativeElement.querySelector('.slider-number');
    });

    it('reports each typed value and ends the edit when committed', () => {
      type('3');
      type('35');
      number.dispatchEvent(new Event('change'));
      expect(host.moves).toEqual([3, 35]);
      expect(host.ends).toBe(1);
    });

    it('keeps typed values between 1 and the maximum, whole pixels only', () => {
      type('500');
      type('0');
      type('12.6');
      expect(host.moves).toEqual([200, 1, 13]);
    });

    it('keeps typed values above a minimum other than 1', async () => {
      host.min.set(0);
      await fixture.whenStable();
      type('-4');
      type('0');
      expect(host.moves).toEqual([0, 0]);
    });

    it('can be disabled', async () => {
      host.disabled.set(true);
      await fixture.whenStable();
      expect(number.disabled).toBe(true);
      expect(
        (fixture.nativeElement.querySelector('input[type="range"]') as HTMLInputElement).disabled,
      ).toBe(true);
    });

    it('ignores an empty field while typing and shows the radius again when committed', () => {
      type('');
      expect(host.moves).toEqual([]);
      number.dispatchEvent(new Event('change'));
      expect(number.value).toBe('20');
    });

    it('shows the clamped radius after committing a value above the maximum', async () => {
      type('500');
      host.value.set(200);
      await fixture.whenStable();
      number.value = '500';
      number.dispatchEvent(new Event('change'));
      expect(number.value).toBe('200');
    });
  });
});
