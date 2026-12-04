import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { addNode, closePath, EMPTY_PATH, FreePath, pathFromRect } from '../free-path';
import { PathSelector } from './path-selector';

@Component({
  imports: [PathSelector],
  template: `<app-path-selector
    src="data:,"
    [snap]="snap()"
    [(path)]="path"
    (edited)="edits.push($event)"
    (undo)="undos = undos + 1"
  />`,
})
class Host {
  readonly path = signal<FreePath>(EMPTY_PATH);
  readonly snap = signal(false);
  readonly edits: FreePath[] = [];
  undos = 0;
}

describe('PathSelector', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;
  let element: HTMLElement;

  /** Dispatches a pointer event at a position in percent of the 200×100 px stage. */
  function pointer(target: Element, type: string, x: number, y: number, init: MouseEventInit = {}) {
    target.dispatchEvent(
      new MouseEvent(type, { bubbles: true, button: 0, clientX: x * 2, clientY: y, ...init }),
    );
  }

  function click(target: Element, x: number, y: number): void {
    pointer(target, 'pointerdown', x, y);
    pointer(target, 'pointerup', x, y);
  }

  beforeEach(async () => {
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    element = fixture.nativeElement;
    await fixture.whenStable();
    stage().getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 }) as DOMRect;
  });

  const stage = () => element.querySelector('.stage') as HTMLElement;
  const node = (index: number) =>
    element.querySelector(`.node[data-node="${index}"]`) as HTMLElement;
  const points = () => host.path().nodes.map((n) => [n.x, n.y]);

  async function drawTriangle(): Promise<void> {
    click(stage(), 10, 10);
    click(stage(), 90, 10);
    click(stage(), 50, 90);
    await fixture.whenStable();
  }

  it('adds a node for each click and closes the shape on the first node', async () => {
    await drawTriangle();
    expect(points()).toEqual([
      [10, 10],
      [90, 10],
      [50, 90],
    ]);
    expect(host.path().closed).toBe(false);
    expect(node(0).classList).toContain('closable');

    click(node(0), 10, 10);
    await fixture.whenStable();
    expect(host.path().closed).toBe(true);
    expect(element.querySelector('.shade')).toBeTruthy();
    // Each node and the close are separate undo steps.
    expect(host.edits).toHaveLength(4);
  });

  it('closes the shape with Enter or a double-click', async () => {
    await drawTriangle();
    stage().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(host.path().closed).toBe(true);
  });

  it("doesn't add a second node for the second click of a double-click", async () => {
    await drawTriangle();
    click(stage(), 50, 90);
    stage().dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(host.path().nodes).toHaveLength(3);
    expect(host.path().closed).toBe(true);
  });

  it('pulls out curve handles when dragging while placing a node', async () => {
    pointer(stage(), 'pointerdown', 50, 50);
    pointer(stage(), 'pointermove', 60, 50);
    pointer(stage(), 'pointerup', 60, 50);
    await fixture.whenStable();
    expect(host.path().nodes[0]).toMatchObject({ smooth: true, handleOut: { x: 10, y: 0 } });
    expect(element.querySelectorAll('.knob')).toHaveLength(2);
  });

  it('drags a node, recording one undo step for the whole drag', async () => {
    host.path.set(pathFromRect({ x: 10, y: 10, width: 40, height: 40 }));
    await fixture.whenStable();
    pointer(node(0), 'pointerdown', 10, 10);
    pointer(node(0), 'pointermove', 15, 12);
    pointer(node(0), 'pointermove', 20, 30);
    pointer(node(0), 'pointerup', 20, 30);
    expect(points()[0]).toEqual([20, 30]);
    expect(host.edits).toHaveLength(1);
    expect(host.edits[0].nodes[0]).toMatchObject({ x: 10, y: 10 });
  });

  it('snaps a dragged node to other nodes and shows a guide, unless Alt is held', async () => {
    host.snap.set(true);
    host.path.set(pathFromRect({ x: 10, y: 10, width: 40, height: 40 }));
    await fixture.whenStable();
    // 3 % of the 200 px wide stage is 6 px, within the 8 px snap distance of x = 50.
    pointer(node(0), 'pointerdown', 10, 10);
    pointer(node(0), 'pointermove', 47, 30);
    await fixture.whenStable();
    expect(points()[0]).toEqual([50, 30]);
    expect(element.querySelectorAll('.guide')).toHaveLength(1);

    pointer(node(0), 'pointermove', 47, 30, { altKey: true });
    pointer(node(0), 'pointerup', 47, 30, { altKey: true });
    await fixture.whenStable();
    expect(points()[0]).toEqual([47, 30]);
    expect(element.querySelectorAll('.guide')).toHaveLength(0);
  });

  it('moves the whole shape when dragging inside it', async () => {
    host.path.set(pathFromRect({ x: 10, y: 10, width: 40, height: 40 }));
    await fixture.whenStable();
    const fill = element.querySelector('.fill') as SVGElement;
    pointer(fill, 'pointerdown', 30, 30);
    pointer(fill, 'pointermove', 35, 40);
    pointer(fill, 'pointerup', 35, 40);
    expect(points()[0]).toEqual([15, 20]);
  });

  it('moves and deletes the selected node with the keyboard', async () => {
    host.path.set(pathFromRect({ x: 10, y: 10, width: 40, height: 40 }));
    await fixture.whenStable();
    node(1).focus();
    node(1).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(points()[1]).toEqual([50, 11]);
    node(1).dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    expect(host.path().nodes).toHaveLength(3);
    stage().dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    expect(host.undos).toBe(1);
  });

  it('draws each handle line from its node, also when the handles are not mirrored', async () => {
    host.path.set({
      closed: false,
      nodes: [
        {
          x: 50,
          y: 50,
          smooth: true,
          mirrored: false,
          handleIn: { x: -20, y: 0 },
          handleOut: { x: 10, y: -5 },
        },
      ],
    });
    await fixture.whenStable();
    const line = (side: string) => {
      const el = element.querySelector(`.handle-line[data-side="${side}"]`)!;
      return ['x1', 'y1', 'x2', 'y2'].map((a) => Number(el.getAttribute(a)));
    };
    expect(line('in')).toEqual([50, 50, 30, 50]);
    expect(line('out')).toEqual([50, 50, 60, 45]);
  });

  it('drags the radius handle along the corner to set the radius, as one undo step', async () => {
    const square = pathFromRect({ x: 10, y: 10, width: 80, height: 80 });
    host.path.set({
      ...square,
      nodes: square.nodes.map((n, i) => (i === 1 ? { ...n, radius: 20 } : n)),
    });
    await fixture.whenStable();
    const knob = element.querySelector('.radius-knob[data-node="1"]') as HTMLElement;
    expect(knob).toBeTruthy();

    // Moving 5 % in and 5 % down is √50 px along the bisector into the corner, which grows
    // the radius by √50 · (√2 + 1).
    pointer(knob, 'pointerdown', 80, 20);
    pointer(knob, 'pointermove', 75, 25);
    pointer(knob, 'pointerup', 75, 25);
    expect(host.path().nodes[1].radius).toBe(Math.round(20 + Math.sqrt(50) * (Math.SQRT2 + 1)));
    expect(host.edits).toHaveLength(1);
    expect(host.edits[0].nodes[1].radius).toBe(20);

    // Moving sideways, across the bisector, leaves the radius alone; far out stops at the max.
    pointer(knob, 'pointerdown', 80, 20);
    pointer(knob, 'pointermove', 85, 25);
    expect(host.path().nodes[1].radius).toBe(37);
    pointer(knob, 'pointermove', 0, 100);
    pointer(knob, 'pointerup', 0, 100);
    expect(host.path().nodes[1].radius).toBe(40);
  });

  it('shows no radius handle on sharp nodes', async () => {
    host.path.set(pathFromRect({ x: 10, y: 10, width: 80, height: 80 }));
    await fixture.whenStable();
    expect(element.querySelector('.radius-knob')).toBeNull();
  });

  describe('context menu', () => {
    beforeEach(async () => {
      host.path.set(pathFromRect({ x: 10, y: 10, width: 40, height: 40 }));
      await fixture.whenStable();
    });

    async function openMenu(target: Element, x: number, y: number): Promise<HTMLElement[]> {
      target.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, button: 2, clientX: x * 2, clientY: y }),
      );
      await fixture.whenStable();
      return Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-menu-item'));
    }

    function item(items: HTMLElement[], text: string): HTMLButtonElement {
      return items.find((i) => i.textContent?.includes(text)) as HTMLButtonElement;
    }

    afterEach(() => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });

    it('makes a node smooth, unmirrors it and makes it sharp again', async () => {
      item(await openMenu(node(0), 10, 10), 'Make smooth').click();
      expect(host.path().nodes[0]).toMatchObject({ smooth: true, mirrored: true });

      item(await openMenu(node(0), 10, 10), 'Mirror handles').click();
      expect(host.path().nodes[0].mirrored).toBe(false);

      item(await openMenu(node(0), 10, 10), 'Make sharp').click();
      expect(host.path().nodes[0].smooth).toBe(false);
    });

    it('makes a node rounded and sets its radius with a slider, as one undo step', async () => {
      item(await openMenu(node(1), 50, 10), 'Make rounded').click();
      // A quarter of the 40 % sides, measured as pixels on the default 100 × 100 size.
      expect(host.path().nodes[1]).toMatchObject({ smooth: false, radius: 10 });
      await fixture.whenStable();
      expect(node(1).classList).toContain('rounded');
      expect(node(1).getAttribute('aria-label')).toContain('rounded, radius 10 px');
      const editsBefore = host.edits.length;

      const items = await openMenu(node(1), 50, 10);
      expect(item(items, 'Make sharp')).toBeTruthy();
      expect(item(items, 'Make smooth')).toBeTruthy();
      expect(item(items, 'Make rounded')).toBeUndefined();
      const slider = document.querySelector('.radius input[type="range"]') as HTMLInputElement;
      // The radius, its label and the outline follow the slider while it is dragged.
      const outlineBefore = element.querySelector('.outline')!.getAttribute('d');
      slider.value = '15';
      slider.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      expect(host.path().nodes[1].radius).toBe(15);
      expect((document.querySelector('.slider-number') as HTMLInputElement).value).toBe('15');
      expect(element.querySelector('.outline')!.getAttribute('d')).not.toBe(outlineBefore);
      slider.value = '20';
      slider.dispatchEvent(new Event('input'));
      slider.dispatchEvent(new Event('change'));
      expect(host.path().nodes[1].radius).toBe(20);
      expect(host.edits.length).toBe(editsBefore + 1);
      expect(host.edits[host.edits.length - 1].nodes[1].radius).toBe(10);
    });

    it('makes a rounded node sharp again', async () => {
      item(await openMenu(node(1), 50, 10), 'Make rounded').click();
      await fixture.whenStable();
      item(await openMenu(node(1), 50, 10), 'Make sharp').click();
      expect(host.path().nodes[1]).toMatchObject({ smooth: false, radius: 0 });
    });

    it('deletes a node, but not below three', async () => {
      item(await openMenu(node(3), 10, 50), 'Delete node').click();
      expect(host.path().nodes).toHaveLength(3);
      await fixture.whenStable();

      const disabled = item(await openMenu(node(0), 10, 10), 'needs 3 nodes');
      expect(disabled.disabled).toBe(true);
    });

    it('adds a node where a line was right-clicked', async () => {
      const top = element.querySelector('.segment[data-segment="0"]') as SVGElement;
      item(await openMenu(top, 20, 9), 'Add node here').click();
      const [x, y] = points()[1];
      expect(x).toBeCloseTo(20, 3);
      expect(y).toBe(10);
      expect(points().filter((_, i) => i !== 1)).toEqual([
        [10, 10],
        [50, 10],
        [50, 50],
        [10, 50],
      ]);
    });

    it('clears the shape from an empty area', async () => {
      item(await openMenu(stage(), 80, 80), 'Clear shape').click();
      expect(host.path()).toEqual(EMPTY_PATH);
    });
  });
});

@Component({
  imports: [PathSelector],
  template: `<app-path-selector label="Shape 1" [snap]="false" [(path)]="path" />`,
})
class OverlayHost {
  readonly path = signal<FreePath>(EMPTY_PATH);
}

describe('PathSelector as an overlay', () => {
  let fixture: ComponentFixture<OverlayHost>;
  let element: HTMLElement;

  beforeEach(async () => {
    fixture = TestBed.createComponent(OverlayHost);
    element = fixture.nativeElement;
    await fixture.whenStable();
    stage().getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 }) as DOMRect;
  });

  const stage = () => element.querySelector('.stage') as HTMLElement;

  function click(x: number, y: number): void {
    for (const type of ['pointerdown', 'pointerup']) {
      stage().dispatchEvent(
        new MouseEvent(type, { bubbles: true, button: 0, clientX: x * 2, clientY: y }),
      );
    }
  }

  it('draws without an image or shade and is named after the shape', async () => {
    expect(element.querySelector('app-path-selector')!.classList).toContain('overlay');
    expect(element.querySelector('img')).toBeNull();
    expect(stage().getAttribute('aria-label')).toMatch(/^Shape 1\. Click to add nodes/);

    click(10, 10);
    click(90, 10);
    click(50, 90);
    stage().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await fixture.whenStable();

    expect(fixture.componentInstance.path().closed).toBe(true);
    expect(element.querySelector('.shade-layer')).toBeNull();
    // The closed shape can still be dragged by its inside.
    expect(element.querySelector('.fill')).toBeTruthy();
  });
});

@Component({
  imports: [PathSelector],
  template: `
    <div (pointerdown)="passed = passed + 1">
      <app-path-selector [snapLines]="{ xs: [75], ys: [] }" [(path)]="path" />
    </div>
  `,
})
class SnapHost {
  /** A triangle from 10 to 40 across. */
  readonly path = signal<FreePath>(
    closePath(
      [
        { x: 10, y: 10 },
        { x: 40, y: 10 },
        { x: 25, y: 40 },
      ].reduce(addNode, EMPTY_PATH),
    ),
  );
  passed = 0;
}

describe('PathSelector snapping to extra lines', () => {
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
  const xs = () => host.path().nodes.map((n) => n.x);

  beforeEach(async () => {
    fixture = TestBed.createComponent(SnapHost);
    host = fixture.componentInstance;
    element = fixture.nativeElement;
    await fixture.whenStable();
    stage().getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 }) as DOMRect;
  });

  it('snaps a dragged node to them', () => {
    const node = element.querySelector('.node[data-node="1"]')!;
    pointer(node, 'pointerdown', 40, 10);
    pointer(stage(), 'pointermove', 73, 22);
    pointer(stage(), 'pointerup', 73, 22);

    expect(host.path().nodes[1]).toEqual(expect.objectContaining({ x: 75, y: 22 }));
  });

  it('lines up the edges of a moved shape with them', async () => {
    const fill = element.querySelector('.fill')!;
    pointer(fill, 'pointerdown', 25, 20);
    pointer(stage(), 'pointermove', 58, 20);
    await fixture.whenStable();

    // Its right edge, at 73, snaps to 75.
    expect(xs().map((x) => +x.toFixed(6))).toEqual([45, 75, 60]);
    expect(element.querySelector('.guide')?.getAttribute('x1')).toBe('75');
    pointer(stage(), 'pointerup', 58, 20);
  });

  it('leaves a press on the shape with Shift, Ctrl or Cmd to the page', () => {
    const fill = element.querySelector('.fill')!;
    pointer(fill, 'pointerdown', 25, 20, { shiftKey: true });
    pointer(stage(), 'pointermove', 52, 20);
    pointer(stage(), 'pointerup', 52, 20);

    expect(xs()).toEqual([10, 40, 25]);
    expect(host.passed).toBe(1);
  });
});
