import { Clipboard } from '@angular/cdk/clipboard';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { By } from '@angular/platform-browser';
import { Subject } from 'rxjs';
import { EMPTY_PATH } from '../../shape-core';
import {
  DEFAULT_TEMPLATE,
  Drawing,
  drawingToJson,
  drawingToSvg,
  EMPTY_DRAWING,
  ShapeDesigner,
} from '../../shape-designer';
import { FileSaver } from './file-saver';
import { Shapes } from './shapes';
import { DRAWING_STORAGE_KEY, ShapesStore } from './shapes-store';

/** A rectangle at 80, 60 that is 320 × 240 px, with a 2 px stroke. */
const SAVED: Drawing = {
  ...EMPTY_DRAWING,
  shapes: [
    {
      id: 'a',
      name: 'Logo',
      kind: 'rect',
      rect: { x: 10, y: 10, width: 40, height: 40 },
      path: EMPTY_PATH,
      ...DEFAULT_TEMPLATE,
    },
  ],
};

class FakeFileSaver {
  readonly saved: { blob: Blob; name: string }[] = [];
  readonly rendered: { svg: string; width: number; height: number }[] = [];
  failPng = false;

  save(blob: Blob, name: string): void {
    this.saved.push({ blob, name });
  }

  svgToPng(svg: string, width: number, height: number): Promise<Blob> {
    this.rendered.push({ svg, width, height });
    return this.failPng
      ? Promise.reject(new Error('No PNG'))
      : Promise.resolve(new Blob(['png'], { type: 'image/png' }));
  }
}

describe('Shapes', () => {
  let fixture: ComponentFixture<Shapes>;
  let element: HTMLElement;
  let store: ShapesStore;
  let files: FakeFileSaver;
  let copied: string[];
  let messages: string[];
  let snackBarAction: Subject<void>;

  /** Creates the page, with `saved` in local storage as left by an earlier visit. */
  async function open(saved?: string): Promise<void> {
    if (saved !== undefined) {
      localStorage.setItem(DRAWING_STORAGE_KEY, saved);
    }
    fixture = TestBed.createComponent(Shapes);
    element = fixture.nativeElement;
    store = TestBed.inject(ShapesStore);
    await fixture.whenStable();
  }

  const designer = (): ShapeDesigner =>
    fixture.debugElement.query(By.directive(ShapeDesigner)).componentInstance;

  const button = (text: string) =>
    Array.from(element.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.trim() === text || b.textContent?.trim().endsWith(` ${text}`),
    )!;

  const stored = () => localStorage.getItem(DRAWING_STORAGE_KEY);

  async function importFile(file: File): Promise<void> {
    const input = element.querySelector('[data-testid="drawing-input"]') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(messages.length).toBeGreaterThan(0));
    await fixture.whenStable();
  }

  beforeEach(async () => {
    localStorage.clear();
    files = new FakeFileSaver();
    copied = [];
    messages = [];
    snackBarAction = new Subject();
    await TestBed.configureTestingModule({
      imports: [Shapes],
      providers: [
        { provide: FileSaver, useValue: files },
        {
          provide: Clipboard,
          useValue: {
            copy: (text: string) => {
              copied.push(text);
              return true;
            },
          },
        },
        {
          provide: MatSnackBar,
          useValue: {
            open: (message: string) => {
              messages.push(message);
              return { onAction: () => snackBarAction };
            },
          },
        },
      ],
    }).compileComponents();
  });

  afterEach(() => localStorage.clear());

  describe('on a first visit', () => {
    beforeEach(() => open());

    it('starts with an empty artboard', () => {
      expect(element.querySelector('.file-size')?.textContent).toContain('800 × 600 px · 0 shapes');
      expect(button('Clear').disabled).toBe(true);
      expect(element.querySelector('.svg-code')?.textContent).toContain(
        '<rect x="0" y="0" width="800" height="600" fill="#ffffff"/>',
      );
    });

    it("doesn't save anything until the drawing changes", async () => {
      expect(stored()).toBeNull();

      designer().resize(640, 480);
      await fixture.whenStable();
      expect(JSON.parse(stored()!)).toMatchObject({ format: 'shape-drawing', width: 640 });
    });

    it('has nothing to show or export when fitting to no shapes', async () => {
      button('Fit to shapes').click();
      await fixture.whenStable();

      expect(store.fit()).toBe('content');
      expect(element.querySelector('.empty-preview')).toBeTruthy();
      expect(button('Copy').disabled).toBe(true);
      expect(button('PNG').disabled).toBe(true);
    });
  });

  describe('with a saved drawing', () => {
    beforeEach(() => open(drawingToJson(SAVED)));

    it('restores it', () => {
      expect(store.drawing()).toEqual(SAVED);
      expect(element.querySelector('.file-size')?.textContent).toContain('1 shape');
      expect(element.querySelector('.layer-name')?.textContent).toBe('Logo');
      expect(element.querySelector('shape-viewer svg')).toBeTruthy();
    });

    it('saves every change', async () => {
      designer().select('a');
      designer().setStyle({ fill: '#ff0000' });
      await fixture.whenStable();

      expect(JSON.parse(stored()!).shapes[0].fill).toBe('#ff0000');
    });

    it('exports it as JSON', async () => {
      button('Export').click();

      expect(files.saved).toHaveLength(1);
      expect(files.saved[0].name).toBe('drawing.json');
      expect(files.saved[0].blob.type).toBe('application/json');
      expect(await files.saved[0].blob.text()).toBe(drawingToJson(SAVED));
    });

    it('clears it, with an undo in the snackbar', async () => {
      button('Clear').click();
      await fixture.whenStable();
      expect(store.drawing().shapes).toEqual([]);
      expect(messages).toEqual(['Drawing cleared']);

      snackBarAction.next();
      await fixture.whenStable();
      expect(store.drawing()).toEqual(SAVED);
    });

    it('copies and downloads the SVG, cropped like the preview', async () => {
      button('Fit to shapes').click();
      await fixture.whenStable();
      const svg = drawingToSvg(SAVED, 'content');
      expect(element.querySelector('.svg-code')?.textContent).toBe(svg);

      button('Copy').click();
      expect(copied).toEqual([svg]);
      expect(messages).toEqual(['SVG copied to clipboard']);

      button('SVG').click();
      expect(files.saved[0].name).toBe('drawing.svg');
      expect(files.saved[0].blob.type).toBe('image/svg+xml');
      expect(await files.saved[0].blob.text()).toBe(svg);
    });

    it('renders the PNG at the size of the SVG', async () => {
      button('PNG').click();
      await vi.waitFor(() => expect(files.saved).toHaveLength(1));
      expect(files.rendered[0]).toEqual({ svg: drawingToSvg(SAVED), width: 800, height: 600 });
      expect(files.saved[0].name).toBe('drawing.png');

      store.fit.set('content');
      await fixture.whenStable();
      button('PNG').click();
      await vi.waitFor(() => expect(files.saved).toHaveLength(2));
      expect(files.rendered[1]).toMatchObject({ width: 322, height: 242 });
    });

    it('says so when the PNG cannot be rendered', async () => {
      files.failPng = true;
      button('PNG').click();

      await vi.waitFor(() => expect(messages).toEqual(['Could not render the PNG']));
      expect(files.saved).toEqual([]);
    });

    it('imports a drawing as a step that can be undone', async () => {
      const other: Drawing = { ...SAVED, width: 400, height: 300 };
      await importFile(new File([drawingToJson(other)], 'other.json'));

      expect(store.drawing()).toEqual(other);
      expect(messages).toEqual(['Drawing imported from "other.json"']);

      designer().undo();
      expect(store.drawing()).toEqual(SAVED);
    });

    it('explains why a file could not be imported and keeps the drawing', async () => {
      await importFile(new File(['{"format":"image-mask"}'], 'mask.json'));

      expect(store.drawing()).toEqual(SAVED);
      expect(messages).toEqual(['Could not import "mask.json". The file is not a shape drawing.']);
    });
  });

  it("starts empty, without overwriting it, when the saved drawing can't be read", async () => {
    await open('{"format":"shape-drawing","version":99}');

    expect(store.drawing()).toEqual(EMPTY_DRAWING);
    expect(stored()).toBe('{"format":"shape-drawing","version":99}');
  });
});
