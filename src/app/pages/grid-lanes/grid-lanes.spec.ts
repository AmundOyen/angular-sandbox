import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatButtonToggleGroupHarness } from '@angular/material/button-toggle/testing';
import { MatSliderThumbHarness } from '@angular/material/slider/testing';

import { GRID_LANES_SUPPORTED } from '../../grid-lanes';
import { GridLanesPage } from './grid-lanes';

describe('GridLanesPage', () => {
  let fixture: ComponentFixture<GridLanesPage>;
  let loader: HarnessLoader;

  async function render(supported: boolean): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [GridLanesPage],
      providers: [{ provide: GRID_LANES_SUPPORTED, useValue: supported }],
    });
    fixture = TestBed.createComponent(GridLanesPage);
    loader = TestbedHarnessEnvironment.loader(fixture);
    await fixture.whenStable();
    return fixture.nativeElement;
  }

  const lanes = (element: HTMLElement) => element.querySelector<HTMLElement>('[gridLanes]')!;
  const items = (element: HTMLElement) => [...element.querySelectorAll<HTMLElement>('.item')];
  const text = (element: HTMLElement, selector: string) =>
    element.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();

  const toggles = (label: string) =>
    loader.getHarness(MatButtonToggleGroupHarness.with({ selector: `[aria-labelledby=${label}]` }));
  const setSlider = async (id: string, value: number) =>
    (await loader.getHarness(MatSliderThumbHarness.with({ selector: `#${id}` }))).setValue(value);

  async function selectItem(element: HTMLElement, number: number) {
    items(element)[number - 1].querySelector<HTMLButtonElement>('.item-label')!.click();
    await fixture.whenStable();
  }

  it('lays the items out with CSS grid lanes where the browser supports them', async () => {
    const element = await render(true);

    expect(items(element).length).toBe(12);
    expect(text(element, '.status span')).toBe(
      'Your browser supports CSS grid lanes. Laid out by: CSS grid lanes',
    );
    expect(lanes(element).style.display).toBe('grid-lanes');
    expect(lanes(element).style.getPropertyValue('grid-template-columns')).toBe(
      'repeat(auto-fill, minmax(min(200px, 100%), 1fr))',
    );
  });

  it('uses the fallback elsewhere, and can be made to use either', async () => {
    const element = await render(false);

    expect(text(element, '[data-testid=rendering]')).toBe('Laid out by: the fallback');
    expect(lanes(element).style.display).toBe('');
    expect(items(element)[0].style.position).toBe('absolute');

    await (await toggles('grid-lanes-mode')).getToggles({ text: 'CSS' }).then(([t]) => t.check());

    expect(text(element, '[data-testid=rendering]')).toBe('Laid out by: CSS grid lanes');
    expect(lanes(element).style.display).toBe('grid-lanes');
    expect(items(element)[0].style.position).toBe('');
  });

  it('changes the lanes and gaps with the sliders', async () => {
    const element = await render(true);

    await setSlider('grid-lanes-min-width', 300);
    await setSlider('grid-lanes-gap', 24);
    await setSlider('grid-lanes-row-gap', 8);
    await setSlider('grid-lanes-width', 50);

    const style = lanes(element).style;
    expect(style.getPropertyValue('grid-template-columns')).toBe(
      'repeat(auto-fill, minmax(min(300px, 100%), 1fr))',
    );
    expect(style.getPropertyValue('column-gap')).toBe('24px');
    expect(style.getPropertyValue('row-gap')).toBe('8px');
    expect(element.querySelector<HTMLElement>('.frame')!.style.width).toBe('50%');

    await (
      await toggles('grid-lanes-sizing')
    )
      .getToggles({ text: 'Fixed number' })
      .then(([t]) => t.check());
    await setSlider('grid-lanes-count', 5);

    expect(style.getPropertyValue('grid-template-columns')).toBe('repeat(5, minmax(0px, 1fr))');
  });

  it('changes an item', async () => {
    const element = await render(true);
    expect(text(element, '.editor')).toBeUndefined();

    await selectItem(element, 2);
    expect(text(element, '.editor-title')).toBe('Item 2');
    expect(items(element)[1].querySelector('.item-label')!.getAttribute('aria-pressed')).toBe(
      'true',
    );

    await (await toggles('grid-lanes-kind')).getToggles({ text: 'Box' }).then(([t]) => t.check());
    await setSlider('grid-lanes-height', 250);
    await setSlider('grid-lanes-span', 3);

    const item = items(element)[1];
    expect(item.querySelector<HTMLElement>('.box')!.style.height).toBe('250px');
    expect(item.style.gridColumn).toContain('span 3');
  });

  it('adds, removes, shuffles and resets items', async () => {
    const element = await render(true);
    const button = (label: string) =>
      [...element.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
        b.textContent?.trim().endsWith(label),
      )!;

    button('Add item').click();
    await fixture.whenStable();
    expect(items(element).length).toBe(13);
    expect(text(element, '.editor-title')).toBe('Item 13');

    button('Remove').click();
    await fixture.whenStable();
    expect(items(element).length).toBe(12);
    expect(element.querySelector('.editor')).toBeNull();

    const before = items(element).map((item) => item.innerHTML);
    vi.spyOn(Math, 'random').mockReturnValue(0);
    button('Shuffle').click();
    await fixture.whenStable();
    expect(items(element).map((item) => item.innerHTML)).not.toEqual(before);

    button('Reset').click();
    await fixture.whenStable();
    expect(items(element).map((item) => item.innerHTML)).toEqual(before);
  });
});
