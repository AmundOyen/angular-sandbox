import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RadiusSlider } from './radius-slider';

@Component({
  imports: [RadiusSlider],
  template: `<app-radius-slider
    [value]="value()"
    [max]="200"
    (changing)="moves.push($event)"
    (changed)="ends = ends + 1"
  />`,
})
class Host {
  readonly value = signal(20);
  readonly moves: number[] = [];
  ends = 0;
}

describe('RadiusSlider', () => {
  it('labels the value and reports every move and the end of a slide', async () => {
    const fixture = TestBed.createComponent(Host);
    const host = fixture.componentInstance;
    const element: HTMLElement = fixture.nativeElement;
    await fixture.whenStable();

    const label = element.querySelector('.radius-label') as HTMLLabelElement;
    const input = element.querySelector('input[type="range"]') as HTMLInputElement;
    const number = element.querySelector('.radius-number') as HTMLInputElement;
    expect(number.value).toBe('20');
    expect(input.getAttribute('aria-labelledby')).toBe(label.id);
    expect(label.htmlFor).toBe(number.id);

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
      number = fixture.nativeElement.querySelector('.radius-number');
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
