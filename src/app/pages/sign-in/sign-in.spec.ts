import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { AuthService } from '../../auth/auth';
import { FakeAuthBackend, provideFakeAuth } from '../../auth/testing';
import { SignIn } from './sign-in';

@Component({ template: 'kanban' })
class Blank {}

describe('SignIn', () => {
  let backend: FakeAuthBackend;

  async function render(url = '/sign-in?returnUrl=%2Fkanban') {
    backend = new FakeAuthBackend(null);
    TestBed.configureTestingModule({
      providers: [
        provideFakeAuth(backend),
        provideRouter([
          { path: 'sign-in', component: SignIn },
          { path: 'kanban', component: Blank },
          { path: '', component: Blank },
        ]),
      ],
    });
    await TestBed.inject(AuthService).init();
    const harness = await RouterTestingHarness.create(url);
    const element = harness.routeNativeElement!;
    const button = () => element.querySelector<HTMLButtonElement>('button')!;
    return { harness, element, button };
  }

  it('signs in and returns to the requested page', async () => {
    const { harness, button } = await render();
    button().click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/kanban');
  });

  it('shows an error when sign-in fails', async () => {
    const { harness, element, button } = await render();
    backend.signInError = { code: 'auth/popup-blocked' };
    button().click();
    await harness.fixture.whenStable();
    expect(element.querySelector('[role=alert]')?.textContent).toContain('Allow pop-ups');
    expect(TestBed.inject(Router).url).toBe('/sign-in?returnUrl=%2Fkanban');
  });

  it('shows nothing when the user closes the popup', async () => {
    const { harness, element, button } = await render();
    backend.signInError = { code: 'auth/popup-closed-by-user' };
    button().click();
    await harness.fixture.whenStable();
    expect(element.querySelector('[role=alert]')).toBeNull();
  });

  it('ignores a return URL to another site', async () => {
    const { harness, button } = await render('/sign-in?returnUrl=https:%2F%2Fevil.example');
    button().click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/');
  });
});
