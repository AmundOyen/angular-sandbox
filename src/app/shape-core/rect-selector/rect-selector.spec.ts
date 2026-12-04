import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Rect } from '../rect';
import { RectSelector } from './rect-selector';

@Component({
  imports: [RectSelector],
  template: `<app-rect-selector src="data:," [ratio]="ratio()" [(rect)]="rect" />`,
})
class Host {
  readonly rect = signal<Rect>({ x: 10, y: 10, width: 40, height: 40 });
  readonly ratio = signal<number | null>(null);
}

describe('RectSelector', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;
  let element: HTMLElement;

  /** Dispatches a pointer event at a position in percent of the 200×100 px stage. */
  function pointer(target: Element, type: string, x: number, y: number): void {
    target.dispatchEvent(
      new MouseEvent(type, { bubbles: true, button: 0, clientX: x * 2, clientY: y }),
    );
  }

  beforeEach(async () => {
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    element = fixture.nativeElement;
    await fixture.whenStable();
    const stage = element.querySelector('.stage') as HTMLElement;
    stage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 }) as DOMRect;
  });

  const stage = () => element.querySelector('.stage') as HTMLElement;
  const selection = () => element.querySelector('.selection') as HTMLElement;
  const handle = (name: string) => element.querySelector(`[data-handle="${name}"]`) as HTMLElement;

  it('positions the selection from the rect', () => {
    expect(selection().style.left).toBe('10%');
    expect(selection().style.width).toBe('40%');
  });

  it('draws a new rectangle when dragging on the image', () => {
    pointer(stage(), 'pointerdown', 60, 20);
    pointer(stage(), 'pointermove', 90, 70);
    pointer(stage(), 'pointerup', 90, 70);
    expect(host.rect()).toEqual({ x: 60, y: 20, width: 30, height: 50 });
  });

  it('keeps the previous rectangle when the image is only clicked', () => {
    pointer(stage(), 'pointerdown', 80, 80);
    pointer(stage(), 'pointerup', 80, 80);
    expect(host.rect()).toEqual({ x: 10, y: 10, width: 40, height: 40 });
  });

  it('moves the rectangle when dragging inside it', () => {
    pointer(selection(), 'pointerdown', 20, 20);
    pointer(selection(), 'pointermove', 30, 25);
    pointer(selection(), 'pointerup', 30, 25);
    expect(host.rect()).toEqual({ x: 20, y: 15, width: 40, height: 40 });
  });

  it('resizes from a corner, keeping the opposite corner fixed', () => {
    pointer(handle('nw'), 'pointerdown', 10, 10);
    pointer(handle('nw'), 'pointermove', 0, 30);
    pointer(handle('nw'), 'pointerup', 0, 30);
    expect(host.rect()).toEqual({ x: 0, y: 30, width: 50, height: 20 });
  });

  it('only offers corner handles when a ratio is set', async () => {
    expect(element.querySelectorAll('.handle').length).toBe(8);
    host.ratio.set(1);
    await fixture.whenStable();
    expect(element.querySelectorAll('.handle').length).toBe(4);
  });

  it('moves with arrow keys and resizes with Shift+arrow keys', () => {
    selection().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(host.rect()).toEqual({ x: 11, y: 10, width: 40, height: 40 });
    selection().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true }));
    expect(host.rect()).toEqual({ x: 11, y: 10, width: 40, height: 41 });
  });
});

@Component({
  imports: [RectSelector],
  template: `<app-rect-selector label="Rectangle 1" [(rect)]="rect" />`,
})
class OverlayHost {
  readonly rect = signal<Rect>({ x: 10, y: 10, width: 40, height: 40 });
}

describe('RectSelector as an overlay', () => {
  let fixture: ComponentFixture<OverlayHost>;
  let element: HTMLElement;

  function pointer(target: Element, type: string, x: number, y: number): void {
    target.dispatchEvent(
      new MouseEvent(type, { bubbles: true, button: 0, clientX: x * 2, clientY: y }),
    );
  }

  beforeEach(async () => {
    fixture = TestBed.createComponent(OverlayHost);
    element = fixture.nativeElement;
    await fixture.whenStable();
    const stage = element.querySelector('.stage') as HTMLElement;
    stage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 }) as DOMRect;
  });

  it('shows no image or shade and is named after the shape', () => {
    expect(element.querySelector('app-rect-selector')!.classList).toContain('overlay');
    expect(element.querySelector('img')).toBeNull();
    expect(element.querySelector('.shade')).toBeNull();
    expect(element.querySelector('.selection')!.getAttribute('aria-label')).toBe(
      'Rectangle 1. Arrow keys move it, Shift and arrow keys resize it, Ctrl+Z undoes.',
    );
  });

  it('leaves drags outside the rectangle to what is below, but still moves it', () => {
    const stage = element.querySelector('.stage') as HTMLElement;
    pointer(stage, 'pointerdown', 60, 20);
    pointer(stage, 'pointermove', 90, 70);
    pointer(stage, 'pointerup', 90, 70);
    expect(fixture.componentInstance.rect()).toEqual({ x: 10, y: 10, width: 40, height: 40 });

    const selection = element.querySelector('.selection') as HTMLElement;
    pointer(selection, 'pointerdown', 20, 20);
    pointer(selection, 'pointermove', 30, 25);
    pointer(selection, 'pointerup', 30, 25);
    expect(fixture.componentInstance.rect()).toEqual({ x: 20, y: 15, width: 40, height: 40 });
  });
});

@Component({
  imports: [RectSelector],
  template: `
    <div (pointerdown)="passed = passed + 1">
      <app-rect-selector
        [snap]="snap()"
        [snapLines]="{ xs: [75], ys: [] }"
        [movable]="movable()"
        [(rect)]="rect"
      />
    </div>
  `,
})
class SnapHost {
  readonly rect = signal<Rect>({ x: 10, y: 10, width: 40, height: 40 });
  readonly snap = signal(true);
  readonly movable = signal(true);
  passed = 0;
}

describe('RectSelector snapping', () => {
  let fixture: ComponentFixture<SnapHost>;
  let host: SnapHost;
  let element: HTMLElement;

  /** A pointer event at a position in percent of the 200×100 px stage; 8 px is 4% across. */
  function pointer(target: Element, type: string, x: number, y: number, init: MouseEventInit = {}) {
    target.dispatchEvent(
      new MouseEvent(type, { bubbles: true, button: 0, clientX: x * 2, clientY: y, ...init }),
    );
  }

  const stage = () => element.querySelector('.stage') as HTMLElement;
  const selection = () => element.querySelector('.selection') as HTMLElement;

  beforeEach(async () => {
    fixture = TestBed.createComponent(SnapHost);
    host = fixture.componentInstance;
    element = fixture.nativeElement;
    await fixture.whenStable();
    stage().getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 }) as DOMRect;
  });

  it('lines a moved rectangle up with a nearby line and shows the guide', async () => {
    pointer(selection(), 'pointerdown', 20, 20);
    pointer(stage(), 'pointermove', 43.5, 20);
    await fixture.whenStable();

    // Its right edge, at 73.5, snaps to 75.
    expect(host.rect().x).toBe(35);
    expect(element.querySelector('.guide')?.getAttribute('x1')).toBe('75');

    pointer(stage(), 'pointerup', 43.5, 20);
    await fixture.whenStable();
    expect(element.querySelector('.guide')).toBeNull();
  });

  it('snaps a dragged corner', () => {
    pointer(element.querySelector('[data-handle="se"]')!, 'pointerdown', 50, 50);
    pointer(stage(), 'pointermove', 73, 50);
    pointer(stage(), 'pointerup', 73, 50);

    expect(host.rect()).toEqual({ x: 10, y: 10, width: 65, height: 40 });
  });

  it("doesn't snap with Alt held, or with snapping off", async () => {
    pointer(selection(), 'pointerdown', 20, 20);
    pointer(stage(), 'pointermove', 43.5, 20, { altKey: true });
    pointer(stage(), 'pointerup', 43.5, 20);
    expect(host.rect().x).toBe(33.5);

    host.snap.set(false);
    host.rect.set({ x: 10, y: 10, width: 40, height: 40 });
    await fixture.whenStable();
    pointer(selection(), 'pointerdown', 20, 20);
    pointer(stage(), 'pointermove', 43.5, 20);
    pointer(stage(), 'pointerup', 43.5, 20);
    expect(host.rect().x).toBe(33.5);
  });

  it('leaves a press with Shift, Ctrl or Cmd to the page', () => {
    for (const init of [{ shiftKey: true }, { ctrlKey: true }, { metaKey: true }]) {
      pointer(selection(), 'pointerdown', 20, 20, init);
      pointer(stage(), 'pointermove', 30, 30, init);
      pointer(stage(), 'pointerup', 30, 30, init);
    }

    expect(host.rect()).toEqual({ x: 10, y: 10, width: 40, height: 40 });
    expect(host.passed).toBe(3);
  });

  it('leaves dragging the rectangle to the page when it is not movable, but not its handles', async () => {
    host.movable.set(false);
    await fixture.whenStable();

    pointer(selection(), 'pointerdown', 20, 20);
    pointer(stage(), 'pointermove', 30, 30);
    pointer(stage(), 'pointerup', 30, 30);
    expect(host.rect()).toEqual({ x: 10, y: 10, width: 40, height: 40 });
    expect(host.passed).toBe(1);

    const handle = selection().querySelector('[data-handle="se"]')!;
    pointer(handle, 'pointerdown', 50, 50);
    pointer(stage(), 'pointermove', 60, 60);
    pointer(stage(), 'pointerup', 60, 60);
    expect(host.rect().width).toBeGreaterThan(40);
    expect(host.passed).toBe(1);
  });
});
