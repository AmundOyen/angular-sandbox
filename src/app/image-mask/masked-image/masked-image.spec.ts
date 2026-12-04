import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MaskMode } from '../mask';
import { DEFAULT_MASK, MaskValue } from '../mask-value';
import { MaskedImage } from './masked-image';

@Component({
  imports: [MaskedImage],
  template: `
    <masked-image
      src="blob:photo"
      alt="Photo"
      [imageSize]="{ width: 800, height: 400 }"
      [mask]="mask()"
      [mode]="mode()"
    >
      <p class="empty">No shape yet</p>
    </masked-image>
  `,
})
class Host {
  readonly mask = signal<MaskValue>(DEFAULT_MASK);
  readonly mode = signal<MaskMode>('crop');
}

describe('MaskedImage', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;
  let element: HTMLElement;

  beforeEach(async () => {
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    element = fixture.nativeElement;
    await fixture.whenStable();
  });

  it('crops the image to the masked area', () => {
    const crop = element.querySelector('.masked-crop') as HTMLElement;
    expect(crop.style.getPropertyValue('--crop-aspect')).toBe('640 / 320');
    expect(crop.querySelector('img')?.getAttribute('alt')).toBe('Photo');
    expect(element.querySelector('.empty')).toBeNull();
  });

  it('rounds the crop for a circle', async () => {
    host.mask.set({ ...DEFAULT_MASK, shape: 'circle' });
    await fixture.whenStable();
    expect(element.querySelector('.masked-crop.round')).toBeTruthy();
  });

  it('clips the image in place', async () => {
    host.mode.set('clip');
    await fixture.whenStable();
    const image = element.querySelector('.masked-clip') as HTMLImageElement;
    expect(image.style.clipPath).toBe('inset(10% 10% 10% 10%)');
  });

  it('shows its content while a free-form shape has too few nodes to crop to', async () => {
    host.mask.set({ ...DEFAULT_MASK, shape: 'free', path: { nodes: [], closed: false } });
    await fixture.whenStable();
    expect(element.querySelector('.masked-crop')).toBeNull();
    expect(element.querySelector('.empty')?.textContent).toContain('No shape yet');
  });
});
