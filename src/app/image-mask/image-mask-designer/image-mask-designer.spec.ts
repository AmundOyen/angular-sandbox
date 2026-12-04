import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { DEFAULT_MASK, MaskValue } from '../mask-value';
import { ImageMaskDesigner } from './image-mask-designer';

@Component({
  imports: [ImageMaskDesigner],
  template: `
    <image-mask-designer
      src="blob:photo"
      alt="Photo"
      [imageSize]="{ width: 800, height: 400 }"
      [(mask)]="mask"
    />
  `,
})
class Host {
  readonly mask = signal<MaskValue>(DEFAULT_MASK);
}

describe('ImageMaskDesigner', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;
  let designer: ImageMaskDesigner;
  let element: HTMLElement;

  const button = (label: string) =>
    element.querySelector(`button[aria-label="${label}"]`) as HTMLButtonElement;

  beforeEach(async () => {
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    element = fixture.nativeElement;
    await fixture.whenStable();
    designer = fixture.debugElement.query(By.directive(ImageMaskDesigner)).componentInstance;
  });

  it('edits the bound mask', async () => {
    designer.setRatio('1:1');
    await fixture.whenStable();

    // 1:1 in pixels on an 800×400 image is half as wide as tall in percent.
    expect(host.mask().rect).toEqual({ x: 30, y: 10, width: 40, height: 80 });
    expect(element.querySelector('.readout')?.textContent).toContain('320 × 320 px');
  });

  it('shows the mask it is given', async () => {
    host.mask.set({ ...DEFAULT_MASK, shape: 'circle' });
    await fixture.whenStable();
    expect(element.querySelector('app-rect-selector .selection.round')).toBeTruthy();
  });

  it('keeps its own undo history when none is bound', async () => {
    designer.setShape('free');
    await fixture.whenStable();
    expect(element.querySelector('app-path-selector')).toBeTruthy();
    expect(button('Undo').disabled).toBe(false);

    button('Undo').click();
    await fixture.whenStable();
    expect(host.mask().shape).toBe('rect');
    expect(button('Undo').disabled).toBe(true);
    expect(button('Redo').disabled).toBe(false);
  });
});
