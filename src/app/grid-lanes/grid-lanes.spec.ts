import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { GridLanesMode } from './grid-lanes-types';
import { GRID_LANES_SUPPORTED, GridLanes } from './grid-lanes';

@Component({
  imports: [GridLanes],
  template: `
    <div
      gridLanes
      #lanes="gridLanes"
      [gridLanesMode]="mode()"
      [gridLanesCount]="count()"
      gridLanesMinWidth="200"
      gridLanesGap="10"
      [gridLanesTolerance]="0"
    >
      @for (height of heights(); track $index) {
        <div
          class="item"
          [attr.data-height]="height"
          [style.grid-column]="'span ' + spans()[$index]"
        ></div>
      }
    </div>
    <p class="rendering">{{ lanes.rendering() }}</p>
  `,
})
class Host {
  readonly mode = signal<GridLanesMode>('auto');
  readonly count = signal<number | null>(null);
  readonly heights = signal([100, 50, 80, 30]);
  readonly spans = signal([1, 1, 1, 1]);
}

describe('GridLanes', () => {
  beforeEach(() => {
    // jsdom lays nothing out: the host is 650px wide, and each item as high as it says.
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
      return this.hasAttribute('gridlanes') ? 650 : 0;
    });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      return { height: Number(this.getAttribute('data-height') ?? 0) } as DOMRect;
    });
  });

  afterEach(() => vi.restoreAllMocks());

  async function render(supported: boolean): Promise<ComponentFixture<Host>> {
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [{ provide: GRID_LANES_SUPPORTED, useValue: supported }],
    });
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    return fixture;
  }

  const host = (fixture: ComponentFixture<Host>): HTMLElement =>
    fixture.nativeElement.querySelector('[gridLanes]');

  const positions = (fixture: ComponentFixture<Host>) =>
    [...host(fixture).querySelectorAll<HTMLElement>('.item')].map((item) => [
      item.style.getPropertyValue('inset-inline-start'),
      item.style.getPropertyValue('inset-block-start'),
      item.style.width,
    ]);

  it('uses CSS grid lanes where the browser supports them', async () => {
    const fixture = await render(true);
    const style = host(fixture).style;

    expect(style.display).toBe('grid-lanes');
    expect(style.getPropertyValue('grid-template-columns')).toBe(
      'repeat(auto-fill, minmax(min(200px, 100%), 1fr))',
    );
    expect(style.getPropertyValue('column-gap')).toBe('10px');
    expect(style.getPropertyValue('row-gap')).toBe('10px');
    expect(positions(fixture)[0]).toEqual(['', '', '']);
    expect(fixture.nativeElement.querySelector('.rendering').textContent).toBe('native');
  });

  it('uses a fixed number of lanes when given one', async () => {
    const fixture = await render(true);
    fixture.componentInstance.count.set(4);
    await fixture.whenStable();

    expect(host(fixture).style.getPropertyValue('grid-template-columns')).toBe(
      'repeat(4, minmax(0px, 1fr))',
    );
  });

  it('positions the items itself where the browser does not support grid lanes', async () => {
    const fixture = await render(false);

    expect(host(fixture).style.display).toBe('');
    expect(host(fixture).style.position).toBe('relative');
    expect(positions(fixture)).toEqual([
      ['0px', '0px', '210px'],
      ['220px', '0px', '210px'],
      ['440px', '0px', '210px'],
      ['220px', '60px', '210px'],
    ]);
    expect(host(fixture).style.height).toBe('100px');
    expect(fixture.nativeElement.querySelector('.rendering').textContent).toBe('fallback');
  });

  it('lets items span lanes in the fallback', async () => {
    const fixture = await render(false);
    fixture.componentInstance.spans.set([1, 1, 1, 2]);
    await fixture.whenStable();

    expect(positions(fixture)[3]).toEqual(['220px', '90px', '430px']);
  });

  it('lays out items that are added in the fallback', async () => {
    const fixture = await render(false);
    fixture.componentInstance.heights.update((heights) => [...heights, 40]);
    fixture.componentInstance.spans.update((spans) => [...spans, 1]);
    await fixture.whenStable();
    // The new item is laid out when the browser reports it.
    await new Promise((resolve) => setTimeout(resolve));

    expect(positions(fixture)[4]).toEqual(['440px', '90px', '210px']);
    expect(host(fixture).style.height).toBe('130px');
  });

  it('can be made to use either layout', async () => {
    const fixture = await render(true);
    fixture.componentInstance.mode.set('fallback');
    await fixture.whenStable();

    expect(host(fixture).style.display).toBe('');
    expect(positions(fixture)[1]).toEqual(['220px', '0px', '210px']);

    fixture.componentInstance.mode.set('native');
    await fixture.whenStable();

    expect(host(fixture).style.display).toBe('grid-lanes');
    expect(host(fixture).style.position).toBe('');
    expect(host(fixture).style.height).toBe('');
    expect(positions(fixture)[1]).toEqual(['', '', '']);
  });
});
