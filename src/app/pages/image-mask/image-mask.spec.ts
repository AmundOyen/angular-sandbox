import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { DEFAULT_MASK, ImageMaskDesigner, maskToJson, RATIO_PRESETS } from '../../image-mask';
import { ImageLoader, LoadedImage } from './image-loader';
import { ImageMask } from './image-mask';
import { ImageMaskStore } from './image-mask-store';

class FakeImageLoader {
  readonly released: LoadedImage[] = [];

  load(file: File): Promise<LoadedImage> {
    return Promise.resolve({ url: `blob:${file.name}`, name: file.name, width: 800, height: 400 });
  }

  release(image: LoadedImage): void {
    this.released.push(image);
  }
}

describe('ImageMask', () => {
  let fixture: ComponentFixture<ImageMask>;
  let element: HTMLElement;
  let loader: FakeImageLoader;
  let store: ImageMaskStore;

  async function selectFile(file: File): Promise<void> {
    const input = element.querySelector('[data-testid="file-input"]') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  }

  /** The designer for the open image; queried each time, as it is recreated with the image. */
  const designer = (): ImageMaskDesigner =>
    fixture.debugElement.query(By.directive(ImageMaskDesigner)).componentInstance;

  const png = (name = 'photo.png') => new File([''], name, { type: 'image/png' });

  beforeEach(async () => {
    loader = new FakeImageLoader();
    await TestBed.configureTestingModule({
      imports: [ImageMask],
      providers: [{ provide: ImageLoader, useValue: loader }],
    }).compileComponents();

    fixture = TestBed.createComponent(ImageMask);
    element = fixture.nativeElement;
    store = TestBed.inject(ImageMaskStore);
    await fixture.whenStable();
  });

  it('asks for an image when there is none', () => {
    expect(element.querySelector('.drop-zone')).toBeTruthy();
    expect(element.querySelector('app-rect-selector')).toBeNull();
  });

  it('shows the editor, preview and CSS after choosing an image', async () => {
    await selectFile(png());

    expect(element.querySelector('.file-name')?.textContent).toContain('photo.png');
    expect(element.querySelector('app-rect-selector')).toBeTruthy();
    const crop = element.querySelector('.masked-crop') as HTMLElement;
    expect(crop.style.getPropertyValue('--crop-aspect')).toBe('640 / 320');
    expect(element.querySelector('.css')?.textContent).toContain('aspect-ratio: 640 / 320;');
  });

  it('switches the preview and CSS to clip in place', async () => {
    await selectFile(png());
    store.mode.set('clip');
    await fixture.whenStable();

    const image = element.querySelector('.masked-clip') as HTMLImageElement;
    expect(image.style.clipPath).toBe('inset(10% 10% 10% 10%)');
    expect(element.querySelector('.css')?.textContent).toContain(
      'clip-path: inset(10% 10% 10% 10%);',
    );
  });

  it('fits the rectangle to a ratio preset in image pixels', async () => {
    await selectFile(png());
    designer().setRatio('1:1');
    await fixture.whenStable();

    // 1:1 in pixels on an 800×400 image is half as wide as tall in percent.
    expect(store.mask().rect).toEqual({ x: 30, y: 10, width: 40, height: 80 });
    expect(element.querySelector('.readout')?.textContent).toContain('320 × 320 px');
  });

  it('clips to an ellipse that fills the selection', async () => {
    await selectFile(png());
    designer().setShape('circle');
    store.mode.set('clip');
    await fixture.whenStable();

    // The shape doesn't change the selection; with Free it is an oval.
    expect(store.mask().rect).toEqual({ x: 10, y: 10, width: 80, height: 80 });
    const image = element.querySelector('.masked-clip') as HTMLImageElement;
    expect(image.style.clipPath).toBe('ellipse(40% 40% at 50% 50%)');
    expect(element.querySelector('app-rect-selector .selection.round')).toBeTruthy();
  });

  it('makes a true circle with a 1:1 ratio', async () => {
    await selectFile(png());
    designer().setShape('circle');
    designer().setRatio('1:1');
    await fixture.whenStable();

    expect(element.querySelector('.readout')?.textContent).toContain('320 × 320 px');
    expect(element.querySelector('.masked-crop.round')).toBeTruthy();
    expect(element.querySelector('.css')?.textContent).toContain('border-radius: 50%;');
  });

  it('offers portrait and landscape only for ratios that have them', async () => {
    const orientationToggle = () => element.querySelector('[aria-label="Orientation"]');
    await selectFile(png());
    expect(orientationToggle()).toBeNull();

    designer().setRatio('1:1');
    await fixture.whenStable();
    expect(orientationToggle()).toBeNull();

    designer().setRatio('4:3');
    await fixture.whenStable();
    expect(orientationToggle()).toBeTruthy();
    expect(element.querySelector('.readout')?.textContent).toContain('320 × 240 px');

    designer().setOrientation('portrait');
    await fixture.whenStable();
    expect(element.querySelector('.readout')?.textContent).toContain('240 × 320 px');

    // Flipping back turns the area again instead of shrinking it.
    designer().setOrientation('landscape');
    await fixture.whenStable();
    expect(element.querySelector('.readout')?.textContent).toContain('320 × 240 px');

    // 3:2 for a classic photo look fits inside the current area.
    designer().setRatio('3:2');
    await fixture.whenStable();
    expect(element.querySelector('.readout')?.textContent).toContain('320 × 213 px');
  });

  describe('free form', () => {
    it('starts from the current rectangle and hides the ratio options', async () => {
      await selectFile(png());
      designer().setShape('free');
      await fixture.whenStable();

      expect(element.querySelector('app-path-selector')).toBeTruthy();
      expect(element.querySelector('app-rect-selector')).toBeNull();
      expect(element.querySelector('[aria-label="Aspect ratio"]')).toBeNull();
      expect(store.mask().path.nodes.map((n) => [n.x, n.y])).toEqual([
        [10, 10],
        [90, 10],
        [90, 90],
        [10, 90],
      ]);
      expect(element.querySelector('.readout')?.textContent).toContain('640 × 320 px · 4 nodes');
    });

    it('starts from the ellipse when switching from a circle', async () => {
      await selectFile(png());
      designer().setShape('circle');
      designer().setShape('free');
      expect(store.mask().path.nodes.every((n) => n.smooth)).toBe(true);
    });

    it('keeps the free-form shape when switching away and back', async () => {
      await selectFile(png());
      designer().setShape('free');
      const path = store.mask().path;
      designer().setShape('rect');
      designer().setShape('free');
      expect(store.mask().path).toBe(path);
    });

    it('clips with a CSS shape and crops to its bounding box', async () => {
      await selectFile(png());
      designer().setShape('free');
      designer().editPath({ ...store.mask().path, nodes: store.mask().path.nodes.slice(0, 3) });
      await fixture.whenStable();

      expect(element.querySelector('.css')?.textContent).toContain(
        'clip-path: shape(from 0% 0%, line to 100% 0%, line to 100% 100%, close);',
      );
      store.mode.set('clip');
      await fixture.whenStable();
      expect(element.querySelector('.css')?.textContent).toContain(
        'clip-path: shape(from 10% 10%, line to 90% 10%, line to 90% 90%, close);',
      );
    });

    it('asks for more nodes until there is a shape', async () => {
      await selectFile(png());
      designer().setShape('free');
      designer().editPath({ nodes: [], closed: false });
      await fixture.whenStable();

      expect(element.querySelector('.readout')?.textContent).toContain('at least 3 nodes');
      expect(element.querySelector('.empty-preview')).toBeTruthy();
      expect(element.querySelector('.css')?.textContent).toBe('');
    });

    it('undoes and redoes edits from the toolbar', async () => {
      await selectFile(png());
      designer().setShape('free');
      const start = store.mask().path;
      designer().editPath({ ...start, nodes: start.nodes.slice(1) });
      await fixture.whenStable();

      const button = (label: string) =>
        element.querySelector(`button[aria-label="${label}"]`) as HTMLButtonElement;
      expect(button('Redo').disabled).toBe(true);
      button('Undo').click();
      await fixture.whenStable();
      expect(store.mask().path).toBe(start);
      expect(store.mask().shape).toBe('free');

      // Switching to free form is a step of its own.
      button('Undo').click();
      await fixture.whenStable();
      expect(store.mask().shape).toBe('rect');
      expect(button('Undo').disabled).toBe(true);

      button('Redo').click();
      button('Redo').click();
      await fixture.whenStable();
      expect(store.mask().shape).toBe('free');
      expect(store.mask().path.nodes).toHaveLength(3);
    });

    it('shows a radius slider in the node toolbar for a selected rounded node', async () => {
      await selectFile(png());
      designer().setShape('free');
      await fixture.whenStable();
      const toolbarSlider = () =>
        element.querySelector(
          '.node-tools app-radius-slider input[type="range"]',
        ) as HTMLInputElement;
      const node = (i: number) =>
        element.querySelector(`app-path-selector .node[data-node="${i}"]`) as HTMLElement;
      const toolbarNumber = () =>
        element.querySelector('.node-tools .radius-number') as HTMLInputElement;

      // A sharp node has no radius to set.
      node(1).dispatchEvent(new FocusEvent('focus'));
      await fixture.whenStable();
      expect(toolbarSlider()).toBeNull();

      const path = store.mask().path;
      designer().editPath({
        ...path,
        nodes: path.nodes.map((n, i) => (i === 1 ? { ...n, radius: 40 } : n)),
      });
      await fixture.whenStable();
      expect(toolbarNumber().value).toBe('40');
      const before = store.mask().path;

      // The shape and label follow the slider while dragging, and the slide is one undo step.
      const slider = toolbarSlider();
      slider.value = '60';
      slider.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      expect(store.mask().path.nodes[1].radius).toBe(60);
      expect(toolbarNumber().value).toBe('60');
      slider.value = '80';
      slider.dispatchEvent(new Event('input'));
      slider.dispatchEvent(new Event('change'));
      expect(store.mask().path.nodes[1].radius).toBe(80);
      designer().undo();
      expect(store.mask().path).toBe(before);

      // Selecting another, sharp node hides the slider again.
      node(2).dispatchEvent(new FocusEvent('focus'));
      await fixture.whenStable();
      expect(toolbarSlider()).toBeNull();
    });

    describe('node toolbar', () => {
      const tools = () => element.querySelector('.node-tools') as HTMLElement | null;
      const node = (i: number) =>
        element.querySelector(`app-path-selector .node[data-node="${i}"]`) as HTMLElement;
      const toggle = (label: string) =>
        Array.from(tools()!.querySelectorAll<HTMLButtonElement>('mat-button-toggle button')).find(
          (b) => b.textContent?.includes(label),
        )!;
      const button = (label: string) =>
        Array.from(tools()!.querySelectorAll<HTMLButtonElement>('button')).find(
          (b) => b.textContent?.includes(label) || b.getAttribute('aria-label') === label,
        )!;

      async function select(index: number): Promise<void> {
        node(index).dispatchEvent(new FocusEvent('focus'));
        await fixture.whenStable();
      }

      beforeEach(async () => {
        await selectFile(png());
        designer().setShape('free');
        await fixture.whenStable();
      });

      const hidden = () => tools()!.classList.contains('hidden');

      it('keeps its space but shows nothing until a node is selected', async () => {
        expect(hidden()).toBe(true);
        expect(tools()!.getAttribute('aria-hidden')).toBe('true');
        expect(tools()!.querySelector('button')).toBeNull();
        await select(1);
        expect(hidden()).toBe(false);
        expect(tools()!.hasAttribute('aria-hidden')).toBe(false);
        expect(tools()!.textContent).toContain('Node 2 of 4');
      });

      it('is not there for the rectangle', async () => {
        designer().setShape('rect');
        await fixture.whenStable();
        expect(tools()).toBeNull();
      });

      it('switches the node between sharp, smooth and rounded, one undo step each', async () => {
        await select(1);
        toggle('Smooth').click();
        await fixture.whenStable();
        expect(store.mask().path.nodes[1].smooth).toBe(true);
        expect(tools()!.textContent).toContain('Mirror handles');

        toggle('Rounded').click();
        await fixture.whenStable();
        // A quarter of the shorter neighbouring line: 320 px of the 800 × 400 image.
        expect(store.mask().path.nodes[1]).toMatchObject({ smooth: false, radius: 80 });
        expect(tools()!.querySelector('app-radius-slider')).toBeTruthy();
        expect(tools()!.textContent).not.toContain('Mirror handles');

        toggle('Sharp').click();
        await fixture.whenStable();
        expect(store.mask().path.nodes[1]).toMatchObject({ smooth: false, radius: 0 });

        designer().undo();
        expect(store.mask().path.nodes[1].radius).toBe(80);
      });

      it('turns mirroring of a smooth node off and on', async () => {
        await select(1);
        toggle('Smooth').click();
        await fixture.whenStable();
        const mirror = tools()!.querySelector('mat-slide-toggle button') as HTMLButtonElement;
        mirror.click();
        await fixture.whenStable();
        expect(store.mask().path.nodes[1].mirrored).toBe(false);
        mirror.click();
        await fixture.whenStable();
        expect(store.mask().path.nodes[1].mirrored).toBe(true);
      });

      it('deletes the node and hides the toolbar, but not below three nodes', async () => {
        await select(1);
        button('Delete node').click();
        await fixture.whenStable();
        expect(store.mask().path.nodes).toHaveLength(3);
        expect(hidden()).toBe(true);

        await select(0);
        expect(button('Delete node').disabled).toBe(true);
      });

      it('closes the shape from the first node while drawing', async () => {
        designer().editPath({ ...store.mask().path, closed: false });
        await select(1);
        expect(button('Close shape')).toBeUndefined();
        await select(0);
        button('Close shape').click();
        await fixture.whenStable();
        expect(store.mask().path.closed).toBe(true);
        expect(button('Close shape')).toBeUndefined();
      });
    });

    it('forgets the history when a new image is opened', async () => {
      await selectFile(png());
      designer().setShape('free');
      designer().editPath({ nodes: [], closed: false });
      expect(designer().canUndo()).toBe(true);
      await selectFile(png('other.png'));
      expect(store.history().undo).toEqual([]);
      expect(store.mask().path.nodes).toHaveLength(4);
    });
  });

  describe('undo and redo', () => {
    const button = (label: string) =>
      element.querySelector(`button[aria-label="${label}"]`) as HTMLButtonElement;

    /** Drags in the rectangle editor, in percent of a 200 × 100 px stage. */
    function drag(target: Element, from: [number, number], to: [number, number]): void {
      const at = ([x, y]: [number, number]) => ({
        bubbles: true,
        button: 0,
        clientX: x * 2,
        clientY: y,
      });
      target.dispatchEvent(new MouseEvent('pointerdown', at(from)));
      target.dispatchEvent(new MouseEvent('pointermove', at(to)));
      target.dispatchEvent(new MouseEvent('pointerup', at(to)));
    }

    beforeEach(async () => {
      await selectFile(png());
      const stage = element.querySelector('app-rect-selector .stage') as HTMLElement;
      stage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 }) as DOMRect;
    });

    it('offers undo and redo for the rectangle, starting with nothing to undo', () => {
      expect(button('Undo')).toBeTruthy();
      expect(button('Undo').disabled).toBe(true);
      expect(button('Redo').disabled).toBe(true);
    });

    it('undoes and redoes moving the rectangle, one step per drag', async () => {
      const rounded = () => {
        const { x, y, width, height } = store.mask().rect;
        return { x: Math.round(x), y: Math.round(y), width, height };
      };
      const selection = element.querySelector('app-rect-selector .selection') as HTMLElement;
      drag(selection, [50, 50], [55, 52]);
      drag(selection, [55, 52], [60, 54]);
      expect(rounded()).toEqual({ x: 20, y: 14, width: 80, height: 80 });

      designer().undo();
      expect(rounded()).toEqual({ x: 15, y: 12, width: 80, height: 80 });
      designer().undo();
      expect(rounded()).toEqual({ x: 10, y: 10, width: 80, height: 80 });
      expect(designer().canUndo()).toBe(false);

      designer().redo();
      expect(rounded()).toEqual({ x: 15, y: 12, width: 80, height: 80 });
    });

    it('undoes with Ctrl+Z and redoes with Ctrl+Shift+Z in the rectangle editor', async () => {
      const selection = element.querySelector('app-rect-selector .selection') as HTMLElement;
      const key = (init: KeyboardEventInit) =>
        selection.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }));
      key({ key: 'ArrowRight' });
      expect(store.mask().rect.x).toBe(11);
      key({ key: 'z', ctrlKey: true });
      expect(store.mask().rect.x).toBe(10);
      key({ key: 'Z', ctrlKey: true, shiftKey: true });
      expect(store.mask().rect.x).toBe(11);
    });

    it("doesn't record a click that leaves the rectangle as it was", () => {
      const stage = element.querySelector('app-rect-selector .stage') as HTMLElement;
      drag(stage, [95, 95], [95, 95]);
      expect(designer().canUndo()).toBe(false);
    });

    it('undoes switching to a circle, and a ratio with the rectangle it fitted', async () => {
      designer().setShape('circle');
      designer().setRatio('1:1');
      expect(store.mask().rect).toEqual({ x: 30, y: 10, width: 40, height: 80 });

      designer().undo();
      expect(store.mask().ratio.id).toBe('free');
      expect(store.mask().rect).toEqual({ x: 10, y: 10, width: 80, height: 80 });
      expect(store.mask().shape).toBe('circle');

      designer().undo();
      expect(store.mask().shape).toBe('rect');
    });

    it('undoes turning the orientation', () => {
      designer().setRatio('4:3');
      const landscape = store.mask().rect;
      designer().setOrientation('portrait');
      designer().undo();
      expect(store.mask().orientation).toBe('landscape');
      expect(store.mask().rect).toEqual(landscape);
    });

    it('forgets what could be redone after a new edit', () => {
      designer().setShape('circle');
      designer().undo();
      expect(designer().canRedo()).toBe(true);
      designer().setRatio('1:1');
      expect(designer().canRedo()).toBe(false);
    });

    it("doesn't record choosing the shape or ratio that is already set", () => {
      designer().setShape('rect');
      designer().setRatio('free');
      expect(designer().canUndo()).toBe(false);
    });
  });

  describe('import and export', () => {
    const fileBarButton = (label: string) =>
      Array.from(element.querySelectorAll<HTMLButtonElement>('.file-bar button')).find((b) =>
        b.textContent?.includes(label),
      )!;

    async function importMask(file: File): Promise<void> {
      const input = element.querySelector('[data-testid="mask-input"]') as HTMLInputElement;
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      input.dispatchEvent(new Event('change'));
      await vi.waitFor(() =>
        expect(document.querySelector('mat-snack-bar-container')).toBeTruthy(),
      );
      await fixture.whenStable();
    }

    const json = (text: string, name = 'saved.mask.json') =>
      new File([text], name, { type: 'application/json' });

    const saved = {
      ...DEFAULT_MASK,
      shape: 'circle' as const,
      rect: { x: 30, y: 10, width: 40, height: 80 },
      ratio: RATIO_PRESETS.find((p) => p.id === '1:1')!,
    };

    beforeEach(async () => {
      await selectFile(png());
    });

    it('offers import and export with the image', () => {
      expect(fileBarButton('Import mask')).toBeTruthy();
      expect(fileBarButton('Export mask')).toBeTruthy();
    });

    it('downloads the mask as JSON named after the image', async () => {
      designer().setShape('circle');
      let blob: Blob | undefined;
      const create = vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => {
        blob = b as Blob;
        return 'blob:mask';
      });
      const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
      let download = '';
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
        this: HTMLAnchorElement,
      ) {
        download = this.download;
      });
      try {
        fileBarButton('Export mask').click();
        expect(download).toBe('photo.mask.json');
        expect(JSON.parse(await blob!.text())).toMatchObject({
          format: 'image-mask',
          shape: 'circle',
        });
        expect(revoke).toHaveBeenCalledWith('blob:mask');
      } finally {
        create.mockRestore();
        revoke.mockRestore();
        click.mockRestore();
      }
    });

    it('imports a mask as a step that can be undone', async () => {
      await importMask(json(maskToJson(saved)));

      expect(store.mask()).toEqual(saved);
      expect(element.querySelector('.readout')?.textContent).toContain('320 × 320 px');
      expect(document.querySelector('mat-snack-bar-container')?.textContent).toContain(
        'Mask imported from "saved.mask.json"',
      );

      designer().undo();
      expect(store.mask().shape).toBe('rect');
    });

    it('explains why a file could not be imported and keeps the mask', async () => {
      const before = store.mask();
      await importMask(json('{"hello":1}', 'other.json'));

      expect(store.mask()).toBe(before);
      expect(document.querySelector('mat-snack-bar-container')?.textContent).toContain(
        'Could not import "other.json". The file is not an image mask.',
      );
    });
  });

  it('rejects files that are not images', async () => {
    await selectFile(new File(['hi'], 'notes.txt', { type: 'text/plain' }));

    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      '"notes.txt" is not an image.',
    );
    expect(element.querySelector('.drop-zone')).toBeTruthy();
  });

  it('releases the old image when replacing or removing it', async () => {
    await selectFile(png('first.png'));
    await selectFile(png('second.png'));
    expect(loader.released.map((image) => image.name)).toEqual(['first.png']);

    Array.from(element.querySelectorAll('button'))
      .find((b) => b.textContent?.includes('Remove'))!
      .click();
    await fixture.whenStable();

    expect(loader.released.map((image) => image.name)).toEqual(['first.png', 'second.png']);
    expect(element.querySelector('.drop-zone')).toBeTruthy();
  });
});
