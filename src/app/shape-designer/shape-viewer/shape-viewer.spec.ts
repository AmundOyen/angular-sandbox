import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EMPTY_PATH } from '../../shape-core';
import { DEFAULT_TEMPLATE, Drawing, DrawingFit, EMPTY_DRAWING } from '../drawing';
import { ShapeViewer } from './shape-viewer';

const drawing: Drawing = {
  ...EMPTY_DRAWING,
  shapes: [
    {
      id: 'a',
      name: 'Rectangle 1',
      kind: 'rect',
      rect: { x: 10, y: 10, width: 40, height: 40 },
      path: EMPTY_PATH,
      ...DEFAULT_TEMPLATE,
      stroke: null,
    },
  ],
};

@Component({
  imports: [ShapeViewer],
  template: `
    <shape-viewer [drawing]="drawing()" [fit]="fit()" [label]="label()">
      <p class="empty">Nothing yet</p>
    </shape-viewer>
  `,
})
class Host {
  readonly drawing = signal(drawing);
  readonly fit = signal<DrawingFit>('canvas');
  readonly label = signal('');
}

describe('ShapeViewer', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;
  let element: HTMLElement;

  beforeEach(async () => {
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    element = fixture.nativeElement;
    await fixture.whenStable();
  });

  const svg = () => element.querySelector('svg.drawing') as SVGSVGElement | null;

  it('shows the whole artboard with its background and shapes', () => {
    expect(svg()?.getAttribute('viewBox')).toBe('0 0 800 600');
    expect(svg()?.style.getPropertyValue('--drawing-aspect')).toBe('800 / 600');
    expect(svg()?.getAttribute('role')).toBe('img');
    expect(svg()?.getAttribute('aria-label')).toBe('Drawing with 1 shape');

    const [background, rect] = [...svg()!.querySelectorAll('rect')];
    expect(background.getAttribute('fill')).toBe('#ffffff');
    expect(rect.getAttribute('x')).toBe('80');
    expect(rect.getAttribute('width')).toBe('320');
    expect(rect.hasAttribute('data-shape-id')).toBe(false);
  });

  it('fits to the shapes', async () => {
    host.fit.set('content');
    await fixture.whenStable();

    expect(svg()?.getAttribute('viewBox')).toBe('80 60 320 240');
    expect(svg()?.querySelector('rect')?.getAttribute('x')).toBe('80');
  });

  it('uses a given label', async () => {
    host.label.set('Company logo');
    await fixture.whenStable();

    expect(svg()?.getAttribute('aria-label')).toBe('Company logo');
  });

  it('shows its content when there are no shapes to fit to', async () => {
    host.drawing.set(EMPTY_DRAWING);
    host.fit.set('content');
    await fixture.whenStable();

    expect(svg()).toBeNull();
    expect(element.querySelector('.empty')?.textContent).toBe('Nothing yet');
  });

  it('leaves out a transparent background', async () => {
    host.drawing.set({ ...drawing, background: null });
    await fixture.whenStable();

    expect(svg()?.querySelectorAll('rect')).toHaveLength(1);
  });
});
