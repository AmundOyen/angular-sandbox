import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Browser, START_PAGE } from './browser';

describe('Browser', () => {
  let fixture: ComponentFixture<Browser>;
  let element: HTMLElement;
  let replace: ReturnType<typeof vi.fn<(url: string) => void>>;

  beforeEach(async () => {
    replace = vi.fn<(url: string) => void>();
    // jsdom cannot load web pages; record where the frame is sent instead.
    vi.spyOn(HTMLIFrameElement.prototype, 'contentWindow', 'get').mockReturnValue({
      location: { replace },
    } as unknown as WindowProxy);

    fixture = TestBed.createComponent(Browser);
    element = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  afterEach(() => vi.restoreAllMocks());

  const input = () => element.querySelector<HTMLInputElement>('input')!;
  const back = () => element.querySelector<HTMLButtonElement>('button.back')!;
  const forward = () => element.querySelector<HTMLButtonElement>('button.forward')!;
  const reload = () => element.querySelector<HTMLButtonElement>('button.reload')!;

  async function visit(address: string): Promise<void> {
    input().value = address;
    input().dispatchEvent(new Event('input'));
    element.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
  }

  async function click(button: HTMLButtonElement): Promise<void> {
    button.click();
    await fixture.whenStable();
  }

  it('places the back, forward and reload buttons before the address bar', () => {
    const controls = [...element.querySelectorAll('.toolbar > *')];
    expect(controls.indexOf(back())).toBe(0);
    expect(controls.indexOf(forward())).toBe(1);
    expect(controls.indexOf(reload())).toBe(2);
    expect(controls[3].contains(input())).toBe(true);
  });

  it('opens the start page', () => {
    expect(replace).toHaveBeenLastCalledWith(START_PAGE);
    expect(input().value).toBe(START_PAGE);
    expect(back().disabled).toBe(true);
    expect(forward().disabled).toBe(true);
  });

  it('opens the address entered in the address bar', async () => {
    await visit('angular.dev');
    expect(replace).toHaveBeenLastCalledWith('https://angular.dev/');
    expect(input().value).toBe('https://angular.dev/');
    expect(back().disabled).toBe(false);
  });

  it('goes back and forward', async () => {
    await visit('angular.dev');
    await click(back());
    expect(replace).toHaveBeenLastCalledWith(START_PAGE);
    expect(input().value).toBe(START_PAGE);
    expect(forward().disabled).toBe(false);

    await click(forward());
    expect(replace).toHaveBeenLastCalledWith('https://angular.dev/');
    expect(input().value).toBe('https://angular.dev/');
    expect(forward().disabled).toBe(true);
  });

  it('reloads when the current address is entered again', async () => {
    replace.mockClear();
    await visit(START_PAGE);
    expect(replace).toHaveBeenCalledExactlyOnceWith(START_PAGE);
    expect(back().disabled).toBe(true);
  });

  it('reloads the current page with the reload button', async () => {
    await visit('angular.dev');
    await click(back());
    replace.mockClear();
    await click(reload());
    expect(replace).toHaveBeenCalledExactlyOnceWith(START_PAGE);
    expect(forward().disabled).toBe(false);
  });

  it('shows an error and stays on the page for an invalid address', async () => {
    replace.mockClear();
    await visit('javascript:alert(1)');
    expect(replace).not.toHaveBeenCalled();
    expect(element.querySelector('mat-error')?.textContent).toContain('Enter a web address');
  });

  it('restores the current address on Escape', async () => {
    input().value = 'something else';
    input().dispatchEvent(new Event('input'));
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expect(input().value).toBe(START_PAGE);
  });
});
