import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EMPTY_PATH, RATIO_PRESETS } from '../../shape-core';
import { DEFAULT_TEMPLATE, Drawing, EMPTY_DRAWING, ShapeTemplate } from '../drawing';
import { ShapeCanvas, ShapeTool } from './shape-canvas';

/** One rectangle at 80, 60 that is 320 × 240 px on the 800 × 600 artboard. */
const START: Drawing = {
  ...EMPTY_DRAWING,
  shapes: [
    {
      id: 'a',
      name: 'Rectangle 1',
      kind: 'rect',
      rect: { x: 10, y: 10, width: 40, height: 40 },
      path: EMPTY_PATH,
      ...DEFAULT_TEMPLATE,
    },
  ],
};

@Component({
  imports: [ShapeCanvas],
  template: `
    <app-shape-canvas
      [(drawing)]="drawing"
      [(selected)]="selected"
      [(selectedNode)]="selectedNode"
      [(tool)]="tool"
      [template]="template()"
      (edited)="edits.push($event)"
    />
  `,
})
class Host {
  readonly drawing = signal(START);
  readonly selected = signal<string | null>(null);
  readonly selectedNode = signal<number | null>(null);
  readonly tool = signal<ShapeTool>('select');
  readonly template = signal<ShapeTemplate>(DEFAULT_TEMPLATE);
  readonly edits: Drawing[] = [];
}

describe('ShapeCanvas', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;
  let element: HTMLElement;

  const stage = () => element.querySelector('app-shape-canvas > .stage') as HTMLElement;
  const shapeElement = (id: string) => element.querySelector(`[data-shape-id="${id}"]`)!;
  const shapes = () => host.drawing().shapes;
  const last = () => shapes()[shapes().length - 1];

  /** Dispatches a pointer event at a position in percent of the 800 × 600 px artboard. */
  function pointer(target: Element, type: string, x: number, y: number, button = 0): void {
    target.dispatchEvent(
      new MouseEvent(type, { bubbles: true, button, clientX: x * 8, clientY: y * 6 }),
    );
  }

  function drag(target: Element, from: [number, number], to: [number, number]): void {
    pointer(target, 'pointerdown', ...from);
    pointer(stage(), 'pointermove', ...to);
    pointer(stage(), 'pointerup', ...to);
  }

  beforeEach(async () => {
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    element = fixture.nativeElement;
    await fixture.whenStable();
    stage().getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 600 }) as DOMRect;
  });

  it('draws the background and the shapes, each marked with its id', () => {
    const artwork = element.querySelector('svg.artwork')!;
    expect(artwork.getAttribute('viewBox')).toBe('0 0 800 600');
    expect(artwork.querySelector('rect')?.getAttribute('fill')).toBe('#ffffff');
    expect(shapeElement('a').getAttribute('width')).toBe('320');
    expect(stage().style.getPropertyValue('--artboard-aspect')).toBe('800 / 600');
  });

  it('selects a shape when it is clicked and edits it with the rectangle editor', async () => {
    pointer(shapeElement('a'), 'pointerdown', 20, 20);
    pointer(stage(), 'pointerup', 20, 20);
    await fixture.whenStable();

    expect(host.selected()).toBe('a');
    expect(element.querySelector('app-rect-selector')).toBeTruthy();
    expect(host.edits).toEqual([]);
  });

  it('moves a shape when it is dragged, as one edit', () => {
    drag(shapeElement('a'), [20, 20], [30, 25]);

    expect(shapes()[0].rect).toEqual({ x: 20, y: 15, width: 40, height: 40 });
    expect(host.edits).toEqual([START]);
  });

  it('clears the selection when the empty artboard is clicked', async () => {
    host.selected.set('a');
    await fixture.whenStable();

    pointer(element.querySelector('svg.artwork')!, 'pointerdown', 90, 90);
    await fixture.whenStable();

    expect(host.selected()).toBeNull();
    expect(element.querySelector('app-rect-selector')).toBeNull();
  });

  it('leaves presses on the editor to the editor', async () => {
    host.selected.set('a');
    await fixture.whenStable();

    pointer(element.querySelector('app-rect-selector .selection')!, 'pointerdown', 20, 20);
    pointer(stage(), 'pointerup', 20, 20);

    expect(host.selected()).toBe('a');
    expect(shapes()).toHaveLength(1);
  });

  it('ignores other buttons', () => {
    pointer(shapeElement('a'), 'pointerdown', 20, 20, 2);
    expect(host.selected()).toBeNull();
  });

  it('draws a rectangle with the rectangle tool, then goes back to select', async () => {
    host.tool.set('rect');
    await fixture.whenStable();
    drag(stage(), [60, 50], [80, 90]);

    expect(shapes()).toHaveLength(2);
    expect(last()).toEqual(
      expect.objectContaining({
        name: 'Rectangle 2',
        kind: 'rect',
        rect: { x: 60, y: 50, width: 20, height: 40 },
      }),
    );
    expect(host.selected()).toBe(last().id);
    expect(host.tool()).toBe('select');
    expect(host.edits).toEqual([START]);
  });

  it('draws in the ratio of the template', async () => {
    host.template.set({ ...DEFAULT_TEMPLATE, ratio: RATIO_PRESETS.find((p) => p.id === '1:1')! });
    host.tool.set('rect');
    await fixture.whenStable();
    drag(stage(), [60, 50], [90, 90]);

    const { width, height } = last().rect;
    expect(width * 8).toBeCloseTo(height * 6);
  });

  it('places a circle of the default size where it is clicked', async () => {
    host.tool.set('circle');
    await fixture.whenStable();
    pointer(stage(), 'pointerdown', 50, 50);
    pointer(stage(), 'pointerup', 50, 50);

    // 120 × 120 px around the point.
    expect(last()).toEqual(
      expect.objectContaining({
        name: 'Circle 1',
        kind: 'circle',
        rect: { x: 42.5, y: 40, width: 15, height: 20 },
      }),
    );
    expect(host.selected()).toBe(last().id);
  });

  it('paints a new shape like the template', async () => {
    host.template.set({ ...DEFAULT_TEMPLATE, fill: '#ff0000', stroke: null, strokeWidth: 6 });
    host.tool.set('rect');
    await fixture.whenStable();
    drag(stage(), [60, 50], [80, 90]);

    expect(last()).toEqual(
      expect.objectContaining({ fill: '#ff0000', stroke: null, strokeWidth: 6 }),
    );
  });

  it('starts a free-form shape with its first node and hands it to the free-form editor', async () => {
    host.tool.set('free');
    await fixture.whenStable();
    pointer(stage(), 'pointerdown', 25, 50);
    await fixture.whenStable();

    expect(last().kind).toBe('free');
    expect(last().name).toBe('Free form 1');
    expect(last().path.nodes.map((n) => [n.x, n.y])).toEqual([[25, 50]]);
    expect(host.selected()).toBe(last().id);
    expect(host.selectedNode()).toBe(0);
    expect(host.tool()).toBe('select');
    expect(host.edits).toEqual([START]);
    expect(element.querySelector('app-path-selector')).toBeTruthy();
  });

  it('moves the selected shape with the arrow keys', async () => {
    host.selected.set('a');
    await fixture.whenStable();

    stage().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    stage().dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true }),
    );

    expect(shapes()[0].rect).toEqual({ x: 11, y: 20, width: 40, height: 40 });
    expect(host.edits).toHaveLength(2);
  });
});
