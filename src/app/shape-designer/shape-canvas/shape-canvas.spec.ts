import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EMPTY_PATH, RATIO_PRESETS } from '../../shape-core';
import { DEFAULT_TEMPLATE, Drawing, EMPTY_DRAWING, ShapeTemplate } from '../drawing';
import { ImageDrop, ShapeCanvas, ShapeTool } from './shape-canvas';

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
      [snap]="snap()"
      [(editingMask)]="editingMask"
      [acceptImages]="acceptImages()"
      (imageDrop)="drops.push($event)"
      (edited)="edits.push($event)"
    />
  `,
})
class Host {
  readonly drawing = signal(START);
  readonly selected = signal<readonly string[]>([]);
  readonly selectedNode = signal<number | null>(null);
  readonly tool = signal<ShapeTool>('select');
  readonly template = signal<ShapeTemplate>(DEFAULT_TEMPLATE);
  readonly snap = signal(true);
  readonly editingMask = signal(false);
  readonly acceptImages = signal(true);
  readonly drops: ImageDrop[] = [];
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
  function pointer(
    target: Element,
    type: string,
    x: number,
    y: number,
    button = 0,
    init: MouseEventInit = {},
  ): void {
    target.dispatchEvent(
      new MouseEvent(type, { bubbles: true, button, clientX: x * 8, clientY: y * 6, ...init }),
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

    expect(host.selected()).toEqual(['a']);
    expect(element.querySelector('app-rect-selector')).toBeTruthy();
    expect(host.edits).toEqual([]);
  });

  it('moves a shape when it is dragged, as one edit', () => {
    drag(shapeElement('a'), [20, 20], [30, 25]);

    expect(shapes()[0].rect).toEqual({ x: 20, y: 15, width: 40, height: 40 });
    expect(host.edits).toEqual([START]);
  });

  it('clears the selection when the empty artboard is clicked', async () => {
    host.selected.set(['a']);
    await fixture.whenStable();

    pointer(element.querySelector('svg.artwork')!, 'pointerdown', 90, 90);
    await fixture.whenStable();

    expect(host.selected()).toEqual([]);
    expect(element.querySelector('app-rect-selector')).toBeNull();
  });

  it('leaves presses on the editor to the editor', async () => {
    host.selected.set(['a']);
    await fixture.whenStable();

    pointer(element.querySelector('app-rect-selector .selection')!, 'pointerdown', 20, 20);
    pointer(stage(), 'pointerup', 20, 20);

    expect(host.selected()).toEqual(['a']);
    expect(shapes()).toHaveLength(1);
  });

  it('ignores other buttons', () => {
    pointer(shapeElement('a'), 'pointerdown', 20, 20, 2);
    expect(host.selected()).toEqual([]);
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
    expect(host.selected()).toEqual([last().id]);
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
    expect(host.selected()).toEqual([last().id]);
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
    expect(host.selected()).toEqual([last().id]);
    expect(host.selectedNode()).toBe(0);
    expect(host.tool()).toBe('select');
    expect(host.edits).toEqual([START]);
    expect(element.querySelector('app-path-selector')).toBeTruthy();
  });

  it('moves the selected shape with the arrow keys', async () => {
    host.selected.set(['a']);
    await fixture.whenStable();

    stage().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    stage().dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true }),
    );

    expect(shapes()[0].rect).toEqual({ x: 11, y: 20, width: 40, height: 40 });
    expect(host.edits).toHaveLength(2);
  });

  describe('with two shapes', () => {
    /** b is 160 × 120 px at 480, 360. */
    const TWO: Drawing = {
      ...START,
      shapes: [
        START.shapes[0],
        {
          ...START.shapes[0],
          id: 'b',
          name: 'Rectangle 2',
          rect: { x: 60, y: 60, width: 20, height: 20 },
        },
      ],
    };

    beforeEach(async () => {
      host.drawing.set(TWO);
      await fixture.whenStable();
    });

    const click = async (target: Element, x: number, y: number, init: MouseEventInit = {}) => {
      pointer(target, 'pointerdown', x, y, 0, init);
      pointer(stage(), 'pointerup', x, y);
      await fixture.whenStable();
    };

    const guides = () =>
      [...element.querySelectorAll('.guides line')].map((line) =>
        line.getAttribute('x1') === '0'
          ? { y: line.getAttribute('y1') }
          : { x: line.getAttribute('x1') },
      );

    it('adds a shape to the selection or takes it out with Shift, Ctrl or Cmd', async () => {
      await click(shapeElement('a'), 20, 20);
      await click(shapeElement('b'), 70, 70, { shiftKey: true });

      expect(host.selected()).toEqual(['a', 'b']);
      expect(element.querySelector('app-rect-selector')).toBeNull();
      expect(element.querySelectorAll('svg.outlines rect')).toHaveLength(2);
      const box = element.querySelector('.group-box') as HTMLElement;
      expect([box.style.left, box.style.top, box.style.width, box.style.height]).toEqual([
        '10%',
        '10%',
        '70%',
        '70%',
      ]);

      await click(shapeElement('a'), 20, 20, { ctrlKey: true });
      expect(host.selected()).toEqual(['b']);
      expect(host.edits).toEqual([]);
    });

    it('takes the shape in the editor out of the selection with a modifier', async () => {
      host.selected.set(['a']);
      await fixture.whenStable();

      const editor = element.querySelector('app-rect-selector .selection')!;
      await click(editor, 20, 20, { metaKey: true });

      expect(host.selected()).toEqual([]);
      expect(shapes()[0].rect).toEqual(TWO.shapes[0].rect);
    });

    it('selects the shapes a marquee touches', async () => {
      pointer(element.querySelector('svg.artwork')!, 'pointerdown', 55, 55);
      pointer(stage(), 'pointermove', 95, 95);
      await fixture.whenStable();

      expect(host.selected()).toEqual(['b']);
      const marquee = element.querySelector('.marquee') as HTMLElement;
      expect(parseFloat(marquee.style.left)).toBeCloseTo(55);
      expect(parseFloat(marquee.style.width)).toBeCloseTo(40);

      pointer(stage(), 'pointerup', 95, 95);
      await fixture.whenStable();
      expect(element.querySelector('.marquee')).toBeNull();
      expect(host.edits).toEqual([]);
    });

    it('adds what a marquee touches to the selection with Shift', async () => {
      host.selected.set(['b']);
      await fixture.whenStable();

      pointer(element.querySelector('svg.artwork')!, 'pointerdown', 5, 5, 0, { shiftKey: true });
      pointer(stage(), 'pointermove', 15, 15);
      pointer(stage(), 'pointerup', 15, 15);

      expect(host.selected()).toEqual(['b', 'a']);
    });

    it('moves all the selected shapes when one of them is dragged', async () => {
      host.selected.set(['a', 'b']);
      await fixture.whenStable();

      drag(shapeElement('b'), [70, 70], [73, 72]);

      expect(shapes().map((s) => [s.rect.x, s.rect.y])).toEqual([
        [13, 12],
        [63, 62],
      ]);
      expect(host.selected()).toEqual(['a', 'b']);
      expect(host.edits).toEqual([TWO]);
    });

    it('moves all the selected shapes with the arrow keys', async () => {
      host.selected.set(['a', 'b']);
      await fixture.whenStable();

      stage().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));

      expect(shapes().map((s) => s.rect.x)).toEqual([9, 59]);
      expect(host.edits).toEqual([TWO]);
    });

    it("lines a moved shape up with another shape's edge, and shows the guide", async () => {
      // a's right edge goes to 59.5, half a percent from b's left edge.
      pointer(shapeElement('a'), 'pointerdown', 20, 20);
      pointer(stage(), 'pointermove', 29.5, 23);
      await fixture.whenStable();

      expect(shapes()[0].rect).toEqual({ x: 20, y: 13, width: 40, height: 40 });
      expect(guides()).toEqual([{ x: '60' }]);

      pointer(stage(), 'pointerup', 29.5, 23);
      await fixture.whenStable();
      expect(element.querySelector('.guides')).toBeNull();
    });

    it("doesn't snap with Alt held or with snapping off", async () => {
      pointer(shapeElement('a'), 'pointerdown', 20, 20);
      pointer(stage(), 'pointermove', 29.5, 23, 0, { altKey: true });
      await fixture.whenStable();
      expect(shapes()[0].rect.x).toBeCloseTo(19.5);
      expect(element.querySelector('.guides')).toBeNull();
      pointer(stage(), 'pointerup', 29.5, 23);

      host.drawing.set(TWO);
      host.snap.set(false);
      await fixture.whenStable();
      drag(shapeElement('a'), [20, 20], [29.5, 23]);
      expect(shapes()[0].rect.x).toBeCloseTo(19.5);
    });

    it("snaps the corners of a new shape to the other shapes' edges", async () => {
      host.tool.set('rect');
      await fixture.whenStable();
      drag(stage(), [59.5, 35], [80.5, 45]);

      expect(last().rect).toEqual({ x: 60, y: 35, width: 20, height: 10 });
    });
  });

  describe('with an image', () => {
    /** A 400 × 300 px image shown 320 × 240 px at 80, 60. */
    const PHOTO: Drawing = {
      ...START,
      shapes: [
        {
          ...START.shapes[0],
          id: 'i',
          name: 'Photo',
          kind: 'image',
          fill: null,
          stroke: null,
          image: { src: 'data:image/png;base64,AAAA', width: 400, height: 300, mask: null },
        },
      ],
    };
    const mask = {
      kind: 'rect' as const,
      rect: { x: 0, y: 0, width: 50, height: 50 },
      path: EMPTY_PATH,
    };
    const MASKED: Drawing = {
      ...PHOTO,
      shapes: [{ ...PHOTO.shapes[0], image: { ...PHOTO.shapes[0].image!, mask } }],
    };
    const image = () => element.querySelector('svg.artwork image[data-shape-id="i"]')!;

    beforeEach(async () => {
      host.drawing.set(MASKED);
      await fixture.whenStable();
    });

    it('draws it cut to its mask, with a clip path of its own', () => {
      const clip = image().getAttribute('clip-path')!;
      const id = /^url\(#(.+)\)$/.exec(clip)![1];

      expect(element.querySelector(`clipPath[id="${id}"] rect`)?.getAttribute('width')).toBe('160');
      expect(image().getAttribute('width')).toBe('320');
      expect(element.querySelector('image.revealed')).toBeNull();
    });

    it('resizes it at its own ratio, showing what its mask hides', async () => {
      host.selected.set(['i']);
      await fixture.whenStable();

      expect(element.querySelectorAll('app-rect-selector .handle')).toHaveLength(4);
      expect(element.querySelector('image.revealed')?.getAttribute('opacity')).toBe('0.3');
      expect(element.querySelector('.mask-frame')).toBeNull();
    });

    it('edits the mask on double-click, giving it one first if it has none', async () => {
      host.drawing.set(PHOTO);
      host.selected.set(['i']);
      await fixture.whenStable();

      stage().dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      await fixture.whenStable();

      expect(host.editingMask()).toBe(true);
      expect(shapes()[0].image!.mask).toEqual({
        kind: 'rect',
        rect: { x: 0, y: 0, width: 100, height: 100 },
        path: EMPTY_PATH,
      });
      expect(host.edits).toEqual([PHOTO]);
      const frame = element.querySelector('.mask-frame') as HTMLElement;
      expect([frame.style.left, frame.style.width]).toEqual(['10%', '40%']);
      expect(frame.querySelector('app-rect-selector')).toBeTruthy();
    });

    it('drags the mask over the image, as one edit', async () => {
      host.selected.set(['i']);
      host.editingMask.set(true);
      await fixture.whenStable();
      const editor = element.querySelector('.mask-frame app-rect-selector .stage') as HTMLElement;
      editor.getBoundingClientRect = () =>
        ({ left: 80, top: 60, width: 320, height: 240 }) as DOMRect;

      const at = (target: Element, type: string, x: number, y: number) =>
        target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }));
      at(editor.querySelector('.selection')!, 'pointerdown', 120, 90);
      at(editor, 'pointermove', 152, 114);
      at(editor, 'pointerup', 152, 114);

      // 32 × 24 px is a tenth of the image each way.
      expect(shapes()[0].image!.mask!.rect).toEqual({ x: 10, y: 10, width: 50, height: 50 });
      expect(shapes()[0].rect).toEqual(MASKED.shapes[0].rect);
      expect(host.edits).toEqual([MASKED]);
    });

    it('cuts what shows of it at the edges when it is dragged past them, as one edit', async () => {
      host.selected.set(['i']);
      await fixture.whenStable();
      const editor = element.querySelector('app-rect-selector .stage') as HTMLElement;
      editor.getBoundingClientRect = () =>
        ({ left: 0, top: 0, width: 800, height: 600 }) as DOMRect;

      // What shows is the image's top-left quarter, 160 × 120 px at 80, 60.
      const box = () => element.querySelector('app-rect-selector .selection') as HTMLElement;
      expect([box().style.width, box().style.height]).toEqual(['20%', '20%']);
      pointer(box(), 'pointerdown', 20, 20);
      pointer(stage(), 'pointermove', 100, 100);
      pointer(stage(), 'pointerup', 100, 100);
      await fixture.whenStable();

      // Half of what showed is past the right and bottom edges, so the mask loses that half.
      expect(shapes()[0].rect).toEqual({ x: 90, y: 90, width: 40, height: 40 });
      expect(shapes()[0].image!.mask!.rect).toEqual({ x: 0, y: 0, width: 25, height: 25 });
      expect([box().style.width, box().style.height]).toEqual(['10%', '10%']);
      expect(host.edits).toEqual([MASKED]);
    });

    it('cuts nothing if it is dragged back onto the artboard before letting go', async () => {
      host.selected.set(['i']);
      await fixture.whenStable();
      const box = element.querySelector('app-rect-selector .selection')!;

      pointer(box, 'pointerdown', 20, 20, 0, { altKey: true });
      pointer(stage(), 'pointermove', 100, 100, 0, { altKey: true });
      expect(shapes()[0].image!.mask!.rect.width).toBe(25);
      pointer(stage(), 'pointermove', 30, 20, 0, { altKey: true });
      pointer(stage(), 'pointerup', 30, 20);

      expect(shapes()[0].rect).toEqual({ x: 20, y: 10, width: 40, height: 40 });
      expect(shapes()[0].image!.mask).toBe(MASKED.shapes[0].image!.mask);
      expect(host.edits).toHaveLength(1);
    });

    it('edits the mask only on the part of the image on the artboard', async () => {
      const small = { ...mask, rect: { x: 0, y: 0, width: 25, height: 25 } };
      const past: Drawing = {
        ...PHOTO,
        shapes: [
          {
            ...PHOTO.shapes[0],
            rect: { x: 80, y: 80, width: 40, height: 40 },
            image: { ...PHOTO.shapes[0].image!, mask: small },
          },
        ],
      };
      host.drawing.set(past);
      host.selected.set(['i']);
      host.editingMask.set(true);
      await fixture.whenStable();

      // The image's top-left quarter is on the artboard: 160 × 120 px at 640, 480.
      const frame = element.querySelector('.mask-frame') as HTMLElement;
      expect([frame.style.left, frame.style.top, frame.style.width]).toEqual(['80%', '80%', '20%']);
      const editor = frame.querySelector('app-rect-selector .stage') as HTMLElement;
      editor.getBoundingClientRect = () =>
        ({ left: 640, top: 480, width: 160, height: 120 }) as DOMRect;
      const at = (target: Element, type: string, x: number, y: number) =>
        target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }));
      at(editor.querySelector('.selection')!, 'pointerdown', 680, 510);
      at(editor, 'pointermove', 1000, 510);
      at(editor, 'pointerup', 1000, 510);

      // Its right edge stops at the artboard's, halfway across the image.
      expect(shapes()[0].image!.mask!.rect).toEqual({ x: 25, y: 0, width: 25, height: 25 });
      expect(host.edits).toEqual([past]);
    });

    it('stops editing the mask when the artboard is pressed anywhere else', async () => {
      host.selected.set(['i']);
      host.editingMask.set(true);
      await fixture.whenStable();

      pointer(element.querySelector('svg.artwork')!, 'pointerdown', 90, 90);
      await fixture.whenStable();

      expect(host.editingMask()).toBe(false);
      expect(host.selected()).toEqual([]);
    });

    it('passes image files dropped on the artboard on, with where they were dropped', async () => {
      const photo = new File(['png'], 'photo.png', { type: 'image/png' });
      const notes = new File(['text'], 'notes.txt', { type: 'text/plain' });
      const drag = (type: string, files: File[]) => {
        const event = new MouseEvent(type, {
          bubbles: true,
          cancelable: true,
          clientX: 400,
          clientY: 150,
        });
        Object.defineProperty(event, 'dataTransfer', {
          value: { types: ['Files'], files, dropEffect: 'none' },
        });
        stage().dispatchEvent(event);
        return event;
      };

      expect(drag('dragover', [photo]).defaultPrevented).toBe(true);
      await fixture.whenStable();
      expect(stage().classList).toContain('dropping');

      drag('drop', [notes, photo]);
      await fixture.whenStable();
      expect(host.drops).toEqual([{ files: [photo], at: { x: 50, y: 25 } }]);
      expect(stage().classList).not.toContain('dropping');

      host.acceptImages.set(false);
      await fixture.whenStable();
      expect(drag('dragover', [photo]).defaultPrevented).toBe(false);
    });
  });
});
