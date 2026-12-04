import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { EMPTY_PATH } from '../../shape-core';
import {
  DEFAULT_TEMPLATE,
  Drawing,
  DrawingHistory,
  EMPTY_DRAWING,
  EMPTY_HISTORY,
  Shape,
  updateMask,
} from '../drawing';
import { ImageReader } from '../image-reader';
import { ShapeDesigner } from './shape-designer';

function shape(id: string, name: string, change: Partial<Shape> = {}): Shape {
  return {
    id,
    name,
    kind: 'rect',
    rect: { x: 10, y: 10, width: 40, height: 40 },
    path: EMPTY_PATH,
    ...DEFAULT_TEMPLATE,
    ...change,
  };
}

/** Two rectangles, a below b. */
const START: Drawing = {
  ...EMPTY_DRAWING,
  shapes: [
    shape('a', 'Rectangle 1'),
    shape('b', 'Rectangle 2', { rect: { x: 50, y: 50, width: 20, height: 20 } }),
  ],
};

@Component({
  imports: [ShapeDesigner],
  template: `
    <shape-designer
      [(drawing)]="drawing"
      [(history)]="history"
      [(selected)]="selected"
      [images]="images()"
      (imageError)="errors.push($event)"
    />
    <input class="outside" />
  `,
})
class Host {
  readonly drawing = signal(START);
  readonly history = signal<DrawingHistory>(EMPTY_HISTORY);
  readonly selected = signal<readonly string[]>([]);
  readonly images = signal(false);
  readonly errors: string[] = [];
}

describe('ShapeDesigner', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;
  let element: HTMLElement;
  let designer: ShapeDesigner;

  const ids = () => host.drawing().shapes.map((s) => s.id);
  const find = (id: string) => host.drawing().shapes.find((s) => s.id === id);
  const designerElement = () => element.querySelector('shape-designer') as HTMLElement;
  const stage = () => element.querySelector('app-shape-canvas > .stage') as HTMLElement;
  const query = <T extends Element = HTMLElement>(selector: string) =>
    element.querySelector(selector) as T;

  async function press(key: string, init: KeyboardEventInit = {}, target?: Element) {
    (target ?? designerElement()).dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
    );
    await fixture.whenStable();
  }

  async function select(id: string | null) {
    designer.select(id);
    await fixture.whenStable();
  }

  /** Clicks a button toggle by its text or aria-label, within a container. */
  async function toggle(container: string, name: string) {
    const button = [...element.querySelectorAll<HTMLButtonElement>(`${container} button`)].find(
      (b) => b.textContent?.trim() === name || b.getAttribute('aria-label') === name,
    );
    button!.click();
    await fixture.whenStable();
  }

  /** Commits a value in a hex colour field, picked by its label. */
  async function enterColor(label: string, value: string) {
    const field = query<HTMLInputElement>(`input[aria-label="${label} hex code"]`);
    field.value = value;
    field.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  }

  beforeEach(async () => {
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    element = fixture.nativeElement;
    await fixture.whenStable();
    designer = fixture.debugElement.query(By.directive(ShapeDesigner)).componentInstance;
  });

  describe('without a selection', () => {
    it('shows the artboard and its layers', () => {
      expect(query('.properties-title').textContent).toBe('Artboard');
      expect([...element.querySelectorAll('.layer-name')].map((n) => n.textContent)).toEqual([
        'Rectangle 2',
        'Rectangle 1',
      ]);
      expect(query('.readout').textContent).toContain('2 shapes · 800 × 600 px artboard');
    });

    it('resizes the artboard as an undoable step, keeping it big enough for the shapes', async () => {
      const width = query<HTMLInputElement>('.size-input');
      width.value = '1000';
      width.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      expect(host.drawing().width).toBe(1000);
      expect(find('b')!.rect.x).toBeCloseTo(40);

      width.value = '10';
      width.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      // b reaches 70% of 800 px.
      expect(host.drawing().width).toBe(560);
      expect(width.value).toBe('560');

      designer.undo();
      designer.undo();
      expect(host.drawing()).toBe(START);
    });

    it('changes the background', async () => {
      await enterColor('Background', '#000000');
      expect(host.drawing().background).toBe('#000000');
      expect(host.history().undo).toEqual([START]);
    });
  });

  describe('with a shape selected', () => {
    beforeEach(() => select('a'));

    it('shows its properties', () => {
      expect(query('.properties-title').textContent).toBe('Rectangle 1');
      expect(query('.readout').textContent).toContain('Rectangle 1: x 80, y 60 · 320 × 240 px');
    });

    it('changes its fill and stroke, each as one step', async () => {
      await enterColor('Fill', '#ff0000');
      await enterColor('Stroke', '#00ff00');

      expect(find('a')).toEqual(expect.objectContaining({ fill: '#ff0000', stroke: '#00ff00' }));
      expect(host.history().undo).toHaveLength(2);

      designer.undo();
      expect(find('a')!.stroke).toBe(DEFAULT_TEMPLATE.stroke);
      expect(find('a')!.fill).toBe('#ff0000');
    });

    it('records a stroke width typed into its field as one step', async () => {
      const number = query<HTMLInputElement>('.properties .slider-number');
      for (const value of ['1', '12']) {
        number.value = value;
        number.dispatchEvent(new Event('input'));
      }
      number.dispatchEvent(new Event('change'));
      await fixture.whenStable();

      expect(find('a')!.strokeWidth).toBe(12);
      expect(host.history().undo).toEqual([START]);
    });

    it('turns off the stroke width without a stroke', async () => {
      await toggle('.properties app-color-field:nth-of-type(2)', 'No stroke');

      expect(find('a')!.stroke).toBeNull();
      expect(query<HTMLInputElement>('.properties .slider-number').disabled).toBe(true);
    });

    it('fits it to a ratio', async () => {
      await toggle('.ratios', '1:1');

      const { width, height } = find('a')!.rect;
      expect(find('a')!.ratio.id).toBe('1:1');
      expect(width * 8).toBeCloseTo(height * 6);
      // Only ratios with two forms can be turned.
      expect(query('[aria-label="Orientation"]')).toBeNull();

      await toggle('.ratios', '16:9');
      expect(query('[aria-label="Orientation"]')).toBeTruthy();
    });

    it('turns it into a free-form shape and back, undoably', async () => {
      await toggle('[aria-label="Shape"]', 'Free form');

      expect(find('a')!.kind).toBe('free');
      expect(find('a')!.name).toBe('Free form 1');
      expect(find('a')!.path.nodes).toHaveLength(4);
      expect(element.querySelector('app-path-selector')).toBeTruthy();

      designer.undo();
      await fixture.whenStable();
      expect(find('a')!.kind).toBe('rect');
      expect(element.querySelector('app-rect-selector')).toBeTruthy();
    });

    it('brings it forward, to the front and back with the layer buttons', async () => {
      query<HTMLButtonElement>('[aria-label="Bring forward"]').click();
      await fixture.whenStable();
      expect(ids()).toEqual(['b', 'a']);

      query<HTMLButtonElement>('[aria-label="Send to back"]').click();
      await fixture.whenStable();
      expect(ids()).toEqual(['a', 'b']);
      expect(host.history().undo).toHaveLength(2);
    });

    it('arranges it with Ctrl+] and Ctrl+[', async () => {
      await press(']', { ctrlKey: true });
      expect(ids()).toEqual(['b', 'a']);

      await press('[', { metaKey: true });
      expect(ids()).toEqual(['a', 'b']);

      await press('}', { ctrlKey: true, shiftKey: true });
      expect(ids()).toEqual(['b', 'a']);

      // By key position, for keyboards where the brackets need another key.
      await press('(', { ctrlKey: true, shiftKey: true, code: 'BracketLeft' });
      expect(ids()).toEqual(['a', 'b']);
    });

    it('duplicates it with Ctrl+D and selects the copy', async () => {
      await press('d', { ctrlKey: true });

      expect(host.drawing().shapes).toHaveLength(3);
      const copy = host.drawing().shapes[1];
      expect(copy.name).toBe('Rectangle 1 copy');
      expect(host.selected()).toEqual([copy.id]);
    });

    it('deletes it with Delete, and brings it back with Ctrl+Z', async () => {
      await press('Delete');
      expect(ids()).toEqual(['b']);
      expect(host.selected()).toEqual([]);

      await press('z', { ctrlKey: true });
      expect(ids()).toEqual(['a', 'b']);

      await press('Z', { ctrlKey: true, shiftKey: true });
      expect(ids()).toEqual(['b']);

      await press('z', { ctrlKey: true });
      await press('y', { ctrlKey: true });
      expect(ids()).toEqual(['b']);
    });

    it('leaves keys typed into a text field alone', async () => {
      await press('Delete', {}, query('.properties .hex'));
      await press('r', {}, query('.properties .hex'));

      expect(ids()).toEqual(['a', 'b']);
      expect(designer.tool()).toBe('select');
    });

    it('drops the selection with Escape', async () => {
      await press('Escape');
      expect(host.selected()).toEqual([]);
      expect(query('.properties-title').textContent).toBe('Artboard');
    });

    it('lets go of a free-form node with Escape before the shape', async () => {
      await toggle('[aria-label="Shape"]', 'Free form');
      const node = query('app-path-selector .node[data-node="1"]');
      node.focus();
      await fixture.whenStable();
      expect(query('.node-tools').classList).not.toContain('hidden');

      await press('Escape', {}, node);
      expect(query('.node-tools').classList).toContain('hidden');
      expect(host.selected()).toEqual(['a']);

      await press('Escape', {}, query('app-path-selector'));
      expect(host.selected()).toEqual([]);
    });

    it('drops the selection when undo takes the shape away', async () => {
      await press('d', { ctrlKey: true });
      expect(host.selected()).not.toEqual(['a']);

      designer.undo();
      expect(host.selected()).toEqual([]);
    });
  });

  describe('with several shapes selected', () => {
    beforeEach(async () => {
      host.drawing.set({
        ...START,
        shapes: [START.shapes[0], { ...START.shapes[1], fill: '#00ff00', strokeWidth: 6 }],
      });
      designer.setSelection(['a', 'b']);
      await fixture.whenStable();
    });

    const strokeWidthLabel = () => query('.properties app-slider-field').textContent;

    it('shows what they share, and that the rest is mixed', () => {
      expect(query('.properties-title').textContent).toBe('2 shapes');
      expect(query('.readout').textContent).toContain(
        '2 shapes selected: x 80, y 60 · 480 × 360 px',
      );
      expect(query<HTMLInputElement>('input[aria-label="Fill hex code"]').placeholder).toBe(
        'Mixed',
      );
      expect(query<HTMLInputElement>('input[aria-label="Stroke hex code"]').value).toBe(
        DEFAULT_TEMPLATE.stroke!,
      );
      expect(strokeWidthLabel()).toContain('Stroke width (mixed)');
      // Kinds and ratios are set one shape at a time.
      expect(query('[aria-label="Shape"]')).toBeNull();
      expect(query('.ratios')).toBeNull();
      expect(element.querySelector('app-rect-selector')).toBeNull();
    });

    it('restyles them all as one step', async () => {
      await enterColor('Fill', '#0000ff');

      expect(host.drawing().shapes.map((s) => s.fill)).toEqual(['#0000ff', '#0000ff']);
      expect(host.history().undo).toHaveLength(1);
      expect(query<HTMLInputElement>('input[aria-label="Fill hex code"]').value).toBe('#0000ff');

      designer.undo();
      expect(find('b')!.fill).toBe('#00ff00');
    });

    it('duplicates them all with Ctrl+D and selects the copies', async () => {
      await press('d', { ctrlKey: true });

      expect(host.drawing().shapes.map((s) => s.name)).toEqual([
        'Rectangle 1',
        'Rectangle 1 copy',
        'Rectangle 2',
        'Rectangle 2 copy',
      ]);
      expect(host.selected()).toEqual([host.drawing().shapes[1].id, host.drawing().shapes[3].id]);
      expect(host.history().undo).toHaveLength(1);
    });

    it('deletes them all with Delete, as one step', async () => {
      await press('Delete');
      expect(ids()).toEqual([]);
      expect(host.selected()).toEqual([]);

      designer.undo();
      expect(ids()).toEqual(['a', 'b']);
    });

    it('drops the whole selection with Escape', async () => {
      await press('Escape');
      expect(host.selected()).toEqual([]);
    });
  });

  it('selects every shape with Ctrl+A', async () => {
    await press('a', { ctrlKey: true });

    expect(host.selected()).toEqual(['a', 'b']);
    expect(query('.properties-title').textContent).toBe('2 shapes');
  });

  it('renames a shape from its layer, undoably', async () => {
    await select('a');
    const layer = [...element.querySelectorAll('.layer-button')].find((b) =>
      b.textContent?.includes('Rectangle 1'),
    )!;
    layer.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await fixture.whenStable();

    const field = query<HTMLInputElement>('.layer-rename');
    field.value = 'Base';
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await fixture.whenStable();

    expect(find('a')!.name).toBe('Base');
    expect(query('.properties-title').textContent).toBe('Base');
    expect(host.history().undo).toEqual([START]);

    designer.undo();
    expect(find('a')!.name).toBe('Rectangle 1');
  });

  it('turns snapping off and on with its switch', async () => {
    const snap = query('mat-slide-toggle button');
    expect(snap.getAttribute('aria-checked')).toBe('true');

    snap.click();
    await fixture.whenStable();
    expect(designer.snap()).toBe(false);
    expect(snap.getAttribute('aria-checked')).toBe('false');
  });

  describe('images', () => {
    const photo = { src: 'data:image/png;base64,AAAA', width: 400, height: 300, name: 'beach.png' };
    const addButton = () => query<HTMLButtonElement>('.add-image');
    const image = () => host.drawing().shapes.find((s) => s.kind === 'image')!;

    it('can only be added with `images`', async () => {
      expect(addButton()).toBeNull();
      expect(query('.hint').textContent).not.toContain('add an image');

      host.images.set(true);
      await fixture.whenStable();
      expect(addButton().textContent).toContain('Image');
      expect(query('.hint').textContent).toContain('add an image');
    });

    it('opens the file picker from the button or with I', async () => {
      host.images.set(true);
      await fixture.whenStable();
      const picker = query<HTMLInputElement>('[data-testid="image-input"]');
      const click = vi.spyOn(picker, 'click').mockImplementation(() => undefined);

      addButton().click();
      await press('i');
      expect(click).toHaveBeenCalledTimes(2);
    });

    it('reads picked files into layers, and says which could not be read', async () => {
      host.images.set(true);
      await fixture.whenStable();
      vi.spyOn(TestBed.inject(ImageReader), 'read').mockImplementation((file: File) =>
        file.name.endsWith('.png') ? Promise.resolve(photo) : Promise.reject(new Error('no')),
      );
      const picker = query<HTMLInputElement>('[data-testid="image-input"]');
      Object.defineProperty(picker, 'files', {
        value: [new File([''], 'notes.txt'), new File([''], 'beach.png')],
      });
      picker.dispatchEvent(new Event('change'));
      await vi.waitFor(() => expect(host.drawing().shapes).toHaveLength(3));

      expect(host.errors).toEqual(['Could not read notes.txt as an image.']);
      expect(image().name).toBe('beach');
    });

    describe('added', () => {
      beforeEach(async () => {
        designer.addImage(photo);
        await fixture.whenStable();
      });

      it('goes on top, selected, as a step that can be undone', () => {
        expect(ids()).toHaveLength(3);
        expect(host.selected()).toEqual([image().id]);
        expect(query('.properties-title').textContent).toBe('beach');
        expect(query('.readout').textContent).toContain('beach: x 200, y 150 · 400 × 300 px');

        designer.undo();
        expect(ids()).toEqual(['a', 'b']);
      });

      it('has a mask and a stroke instead of a kind and a fill', () => {
        expect(query('.image-size').textContent).toContain('400 × 300 px image');
        expect(query('[aria-label="Mask"]')).toBeTruthy();
        expect(query('[aria-label="Shape"]')).toBeNull();
        expect(query('input[aria-label="Fill hex code"]')).toBeNull();
        expect(query('input[aria-label="Stroke hex code"]')).toBeTruthy();
        expect(query('.ratios')).toBeNull();
      });

      it('is masked with a circle, which is then edited', async () => {
        await toggle('[aria-label="Mask"]', 'Circle mask');

        expect(image().image!.mask!.kind).toBe('circle');
        expect(designer.editingMask()).toBe(true);
        expect(query('.mask-frame app-rect-selector')).toBeTruthy();
        expect(query('.edit-mask').textContent).toContain('Done');
        expect(query('.hint').textContent).toContain('choose what shows of the image');
        expect(query('[aria-label="Mask aspect ratio"]')).toBeTruthy();

        await toggle('[aria-label="Mask aspect ratio"]', '1:1');
        const { width, height } = image().image!.mask!.rect;
        expect(width * 400).toBeCloseTo(height * 300);
      });

      it('reads out what shows of it', async () => {
        designer.setMask('rect');
        host.drawing.update((d) =>
          updateMask(d, image().id, { rect: { x: 50, y: 0, width: 50, height: 100 } }),
        );
        await fixture.whenStable();

        // The right half of the 400 × 300 px image at 200, 150.
        expect(query('.readout').textContent).toContain('beach: x 400, y 150 · 200 × 300 px');
      });

      it('stops editing a mask that an undo takes away', async () => {
        designer.setMask('circle');
        designer.undo();
        await fixture.whenStable();

        expect(image().image!.mask).toBeNull();
        expect(designer.editingMask()).toBe(false);
        expect(query('.edit-mask').textContent).toContain('Edit mask');
      });

      it('stops editing the mask with Escape before it lets go of the image', async () => {
        designer.setMask('free');
        await fixture.whenStable();
        expect(query('.mask-frame app-path-selector')).toBeTruthy();

        await press('Escape');
        expect(designer.editingMask()).toBe(false);
        expect(host.selected()).toEqual([image().id]);

        await press('Escape');
        expect(host.selected()).toEqual([]);
      });

      it('shows all of it again without a mask, and gets one back from Edit mask', async () => {
        designer.setMask('rect');
        await fixture.whenStable();
        await toggle('[aria-label="Mask"]', 'No mask');
        expect(image().image!.mask).toBeNull();
        expect(designer.editingMask()).toBe(false);

        query<HTMLButtonElement>('.edit-mask').click();
        await fixture.whenStable();
        expect(image().image!.mask!.kind).toBe('rect');
        expect(designer.editingMask()).toBe(true);
        expect(host.history().undo).toHaveLength(4);
      });

      it("doesn't give its look to the next shape drawn", async () => {
        designer.setSelection(['a', image().id]);
        designer.setTool('rect');
        await fixture.whenStable();
        stage().getBoundingClientRect = () =>
          ({ left: 0, top: 0, width: 800, height: 600 }) as DOMRect;
        const at = (type: string, x: number, y: number) =>
          stage().dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }));
        at('pointerdown', 600, 60);
        at('pointermove', 700, 300);
        at('pointerup', 700, 300);

        const created = host.drawing().shapes[3];
        expect(created.kind).toBe('rect');
        expect(created.fill).toBe(DEFAULT_TEMPLATE.fill);
      });
    });
  });

  describe('tools', () => {
    it('picks a tool with its key, which clears the selection', async () => {
      await select('a');
      await press('r');
      expect(designer.tool()).toBe('rect');
      expect(host.selected()).toEqual([]);
      expect(query('.hint').textContent).toContain('Drag on the artboard to draw a rectangle');

      await press('o');
      expect(designer.tool()).toBe('circle');
      await press('p');
      expect(query('.hint').textContent).toContain('first node of a free-form shape');
      await press('v');
      expect(designer.tool()).toBe('select');
    });

    it('draws a new shape in the style of the shape selected last', async () => {
      await select('a');
      await enterColor('Fill', '#ff0000');
      await select(null);

      designer.setTool('rect');
      await fixture.whenStable();
      stage().getBoundingClientRect = () =>
        ({ left: 0, top: 0, width: 800, height: 600 }) as DOMRect;
      const at = (type: string, x: number, y: number) =>
        stage().dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }));
      at('pointerdown', 600, 60);
      at('pointermove', 700, 300);
      at('pointerup', 700, 300);
      await fixture.whenStable();

      const created = host.drawing().shapes[2];
      expect(created.fill).toBe('#ff0000');
      expect(host.selected()).toEqual([created.id]);
      expect(query('.properties-title').textContent).toBe('Rectangle 3');
    });

    it('removes a free-form shape left with one node, and the step that placed it', async () => {
      designer.setTool('free');
      await fixture.whenStable();
      stage().getBoundingClientRect = () =>
        ({ left: 0, top: 0, width: 800, height: 600 }) as DOMRect;
      stage().dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, clientX: 400, clientY: 300 }),
      );
      await fixture.whenStable();
      expect(host.drawing().shapes).toHaveLength(3);
      expect(host.history().undo).toHaveLength(1);

      await select('a');
      expect(host.drawing()).toEqual(START);
      expect(host.history().undo).toEqual([]);
    });
  });

  it('replaces the whole drawing as an undoable step', async () => {
    await select('a');
    designer.setDrawing(EMPTY_DRAWING);
    await fixture.whenStable();

    expect(host.drawing()).toBe(EMPTY_DRAWING);
    expect(host.selected()).toEqual([]);
    expect(query('.layers-empty, .empty')).toBeTruthy();

    designer.undo();
    expect(host.drawing()).toBe(START);
  });

  it('keeps at most 100 steps to undo', () => {
    for (let i = 0; i < 105; i++) {
      designer.resize(800 + i + 1, 600);
    }
    expect(host.history().undo).toHaveLength(100);
    expect(host.history().undo[0].width).toBe(805);
  });

  it('ignores shortcuts from outside the designer', async () => {
    await select('a');
    await press('Delete', {}, query('.outside'));
    expect(ids()).toEqual(['a', 'b']);
  });
});
