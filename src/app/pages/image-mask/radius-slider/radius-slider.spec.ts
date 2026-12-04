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

    const label = element.querySelector('.radius-label') as HTMLElement;
    const input = element.querySelector('input[type="range"]') as HTMLInputElement;
    expect(label.textContent).toContain('Radius 20 px');
    expect(input.getAttribute('aria-labelledby')).toBe(label.id);

    for (const value of ['30', '45']) {
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    input.dispatchEvent(new Event('change'));
    expect(host.moves).toEqual([30, 45]);
    expect(host.ends).toBe(1);

    host.value.set(45);
    await fixture.whenStable();
    expect(label.textContent).toContain('Radius 45 px');
  });
});
