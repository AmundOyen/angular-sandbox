import { CdkDragDrop } from '@angular/cdk/drag-drop';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { EMPTY_PATH } from '../../shape-core';
import { Arrange, DEFAULT_TEMPLATE, Shape } from '../drawing';
import { ShapeLayers } from './shape-layers';

function shape(id: string, name: string, kind: Shape['kind'] = 'rect'): Shape {
  return {
    id,
    name,
    kind,
    rect: { x: 10, y: 10, width: 40, height: 40 },
    path: EMPTY_PATH,
    ...DEFAULT_TEMPLATE,
  };
}

@Component({
  imports: [ShapeLayers],
  template: `
    <app-shape-layers
      [shapes]="shapes()"
      [size]="{ width: 800, height: 600 }"
      background="#ffffff"
      [(selected)]="selected"
      (moveTo)="moves.push($event)"
      (arrange)="arranged.push($event)"
      (duplicate)="duplicated = duplicated + 1"
      (delete)="deleted = deleted + 1"
      (rename)="renamed.push($event)"
    />
  `,
})
class Host {
  /** Bottom first. */
  readonly shapes = signal<Shape[]>([
    shape('a', 'Rectangle 1'),
    shape('b', 'Circle 1', 'circle'),
    shape('c', 'Rectangle 2'),
  ]);
  readonly selected = signal<readonly string[]>([]);
  readonly moves: { id: string; index: number }[] = [];
  readonly arranged: Arrange[] = [];
  readonly renamed: { id: string; name: string }[] = [];
  duplicated = 0;
  deleted = 0;
}

describe('ShapeLayers', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;
  let element: HTMLElement;

  beforeEach(async () => {
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    element = fixture.nativeElement;
    await fixture.whenStable();
  });

  const names = () => [...element.querySelectorAll('.layer-name')].map((n) => n.textContent);
  const layer = (name: string) =>
    [...element.querySelectorAll<HTMLButtonElement>('.layer-button')].find((b) =>
      b.textContent?.includes(name),
    )!;
  const action = (label: string) =>
    element.querySelector(`[aria-label="${label}"]`) as HTMLButtonElement;

  it('lists the shapes top first, each with a thumbnail', () => {
    expect(names()).toEqual(['Rectangle 2', 'Circle 1', 'Rectangle 1']);
    const thumb = element.querySelector('.thumb')!;
    expect(thumb.getAttribute('viewBox')).toBe('0 0 800 600');
    expect(thumb.querySelector('rect')?.getAttribute('fill')).toBe('#ffffff');
    expect(element.querySelectorAll('.thumb')[1].querySelector('ellipse')).toBeTruthy();
  });

  it('selects a shape when its layer is clicked', async () => {
    layer('Circle 1').click();
    await fixture.whenStable();

    expect(host.selected()).toEqual(['b']);
    expect(layer('Circle 1').getAttribute('aria-pressed')).toBe('true');
    expect(layer('Rectangle 1').getAttribute('aria-pressed')).toBe('false');
  });

  it('disables the actions without a selection', () => {
    for (const label of ['Bring to front', 'Bring forward', 'Send backward', 'Send to back']) {
      expect(action(label).disabled).toBe(true);
    }
    expect(action('Duplicate').disabled).toBe(true);
    expect(action('Delete').disabled).toBe(true);
  });

  it('only offers the moves the selected shape can make', async () => {
    host.selected.set(['c']);
    await fixture.whenStable();
    expect(action('Bring forward').disabled).toBe(true);
    expect(action('Bring to front').disabled).toBe(true);
    expect(action('Send backward').disabled).toBe(false);

    host.selected.set(['a']);
    await fixture.whenStable();
    expect(action('Bring forward').disabled).toBe(false);
    expect(action('Send to back').disabled).toBe(true);
  });

  it('emits the actions for the selected shape', async () => {
    host.selected.set(['b']);
    await fixture.whenStable();

    action('Bring to front').click();
    action('Bring forward').click();
    action('Send backward').click();
    action('Send to back').click();
    action('Duplicate').click();
    action('Delete').click();

    expect(host.arranged).toEqual(['front', 'forward', 'backward', 'back']);
    expect(host.duplicated).toBe(1);
    expect(host.deleted).toBe(1);
  });

  it('turns a dragged layer into a place in the painting order', () => {
    const layers = fixture.debugElement.query(By.directive(ShapeLayers)).componentInstance as {
      drop(event: Partial<CdkDragDrop<Shape[]>>): void;
    };

    // The top layer (c) dragged to the bottom of the list goes to the bottom of the drawing.
    layers.drop({ previousIndex: 0, currentIndex: 2 });
    // The bottom layer (a) dragged one place up.
    layers.drop({ previousIndex: 2, currentIndex: 1 });
    layers.drop({ previousIndex: 1, currentIndex: 1 });

    expect(host.moves).toEqual([
      { id: 'c', index: 0 },
      { id: 'a', index: 1 },
    ]);
  });

  it('says how to start when there are no shapes', async () => {
    host.shapes.set([]);
    await fixture.whenStable();

    expect(element.querySelector('.layer-list')).toBeNull();
    expect(element.querySelector('.empty')?.textContent).toContain('No shapes yet');
  });

  describe('with several shapes', () => {
    const click = async (name: string, init: MouseEventInit = {}) => {
      layer(name).dispatchEvent(new MouseEvent('click', { bubbles: true, ...init }));
      await fixture.whenStable();
    };

    it('adds a layer to the selection or takes it out with Ctrl or Cmd', async () => {
      await click('Rectangle 2');
      await click('Rectangle 1', { ctrlKey: true });
      expect(host.selected()).toEqual(['c', 'a']);
      expect(layer('Rectangle 2').getAttribute('aria-pressed')).toBe('true');
      expect(layer('Rectangle 1').getAttribute('aria-pressed')).toBe('true');

      await click('Rectangle 2', { metaKey: true });
      expect(host.selected()).toEqual(['a']);
    });

    it('selects every layer from the last one selected with Shift', async () => {
      await click('Rectangle 2');
      await click('Rectangle 1', { shiftKey: true });
      expect(host.selected()).toEqual(['b', 'a', 'c']);

      // The range starts from the same layer again.
      await click('Circle 1', { shiftKey: true });
      expect(host.selected()).toEqual(['b', 'c']);

      await click('Rectangle 1');
      expect(host.selected()).toEqual(['a']);
    });

    it('only offers the moves some of them can still make', async () => {
      host.selected.set(['b', 'c']);
      await fixture.whenStable();
      expect(action('Bring forward').disabled).toBe(true);
      expect(action('Send backward').disabled).toBe(false);

      host.selected.set(['a', 'c']);
      await fixture.whenStable();
      expect(action('Bring forward').disabled).toBe(false);
      expect(action('Send backward').disabled).toBe(false);

      host.selected.set(['a', 'b', 'c']);
      await fixture.whenStable();
      expect(action('Bring forward').disabled).toBe(true);
      expect(action('Send backward').disabled).toBe(true);
      expect(action('Delete').disabled).toBe(false);
    });
  });

  describe('renaming a layer', () => {
    const field = () => element.querySelector<HTMLInputElement>('.layer-rename');

    const open = async (name: string, how: 'dblclick' | 'f2' = 'dblclick') => {
      const button = layer(name);
      button.dispatchEvent(
        how === 'dblclick'
          ? new MouseEvent('dblclick', { bubbles: true })
          : new KeyboardEvent('keydown', { key: 'F2', bubbles: true }),
      );
      await fixture.whenStable();
    };

    const type = async (name: string, key: 'Enter' | 'Escape') => {
      field()!.value = name;
      field()!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await fixture.whenStable();
    };

    it('turns the name into a field on double-click, with the name selected', async () => {
      await open('Circle 1');

      expect(field()).toBeTruthy();
      expect(field()!.value).toBe('Circle 1');
      expect(document.activeElement).toBe(field());
      expect(field()!.selectionEnd! - field()!.selectionStart!).toBe('Circle 1'.length);
      expect(names()).toEqual(['Rectangle 2', 'Rectangle 1']);
    });

    it('keeps the new name on Enter and goes back to the layer', async () => {
      await open('Circle 1', 'f2');
      await type('  Sun  ', 'Enter');

      expect(host.renamed).toEqual([{ id: 'b', name: 'Sun' }]);
      expect(field()).toBeNull();
      expect(document.activeElement).toBe(layer('Circle 1'));
    });

    it('keeps the new name when the field loses focus', async () => {
      await open('Circle 1');
      field()!.value = 'Sun';
      field()!.dispatchEvent(new FocusEvent('blur'));
      await fixture.whenStable();

      expect(host.renamed).toEqual([{ id: 'b', name: 'Sun' }]);
      expect(field()).toBeNull();
    });

    it('drops the change on Escape, and ignores a blank or unchanged name', async () => {
      await open('Circle 1');
      await type('Sun', 'Escape');
      expect(field()).toBeNull();

      await open('Circle 1');
      await type('   ', 'Enter');
      await open('Circle 1');
      await type('Circle 1', 'Enter');

      expect(host.renamed).toEqual([]);
      expect(document.activeElement).toBe(layer('Circle 1'));
    });
  });
});
