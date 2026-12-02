import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, Routes } from '@angular/router';

import { App, APP_NAV_ITEMS_STORAGE_KEY } from './app';
import { AuthService } from './auth/auth';
import { FakeAuthBackend, provideFakeAuth } from './auth/testing';

@Component({ template: '' })
class Blank {}

const routes: Routes = [
  { path: '', component: Blank, title: 'Home', data: { navIcon: 'home' } },
  { path: 'accordion', component: Blank, title: 'Accordion', data: { navIcon: 'view_agenda' } },
  { path: 'navigator', component: Blank, title: 'Navigator', data: { navIcon: 'drag_indicator' } },
];

describe('App', () => {
  let backend: FakeAuthBackend;
  let reload: ReturnType<typeof vi.fn<() => void>>;

  beforeEach(async () => {
    localStorage.clear();
    document.documentElement.style.colorScheme = '';
    backend = new FakeAuthBackend();
    reload = vi.fn<() => void>();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes), provideFakeAuth(backend, reload)],
    }).compileComponents();
  });

  async function render() {
    await TestBed.inject(AuthService).init();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const tile = (label: string) =>
      [...element.querySelectorAll<HTMLElement>('dnd-navigator .tile')].find(
        (el) => el.querySelector('.tile-label')?.textContent?.trim() === label,
      )!;
    return { fixture, element, tile };
  }

  it('hides the navigator and account menu when signed out', async () => {
    backend.user = null;
    const { element } = await render();
    expect(element.querySelector('dnd-navigator')).toBeNull();
    expect(element.querySelector('.account')).toBeNull();
  });

  it('signs out from the account menu', async () => {
    const { fixture, element } = await render();
    element.querySelector<HTMLButtonElement>('.account')!.click();
    await fixture.whenStable();
    const menu = document.querySelector('.mat-mdc-menu-panel')!;
    expect(menu.textContent).toContain('Test User');
    expect(menu.textContent).toContain('test@example.com');

    menu.querySelector<HTMLButtonElement>('.sign-out')!.click();
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
  });

  it('renders the toolbar with the title', async () => {
    const { element } = await render();
    expect(element.querySelector('mat-toolbar')?.textContent).toContain('angular-sandbox');
  });

  it('switches between light and dark mode from the toolbar', async () => {
    const { fixture, element } = await render();
    const toggle = element.querySelector<HTMLButtonElement>('.color-scheme-toggle')!;
    expect(toggle.getAttribute('aria-label')).toBe('Switch to dark mode');

    toggle.click();
    await fixture.whenStable();
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(toggle.getAttribute('aria-label')).toBe('Switch to light mode');
  });

  it('shows a navigator item for each page', async () => {
    const { element } = await render();
    const labels = [...element.querySelectorAll('dnd-navigator .tile-label')].map((el) =>
      el.textContent?.trim(),
    );
    expect(labels).toEqual(['Home', 'Accordion', 'Navigator']);
  });

  it('navigates when an item is clicked and highlights the current page', async () => {
    const { fixture, tile } = await render();
    tile('Accordion').click();
    await fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/accordion');
    expect(tile('Accordion').classList).toContain('active');
    expect(tile('Home').classList).not.toContain('active');
  });

  it('restores a saved layout', async () => {
    localStorage.setItem(
      APP_NAV_ITEMS_STORAGE_KEY,
      JSON.stringify([{ kind: 'item', id: '/navigator', label: 'Navigator', icon: 'x' }]),
    );
    const { element } = await render();
    const labels = [...element.querySelectorAll('dnd-navigator .tile-label')].map((el) =>
      el.textContent?.trim(),
    );
    expect(labels).toEqual(['Navigator', 'Home', 'Accordion']);
  });
});
