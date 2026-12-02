import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { authGuard, AuthService, safeReturnUrl, signedOutGuard, signInErrorMessage } from './auth';
import { AUTH_BACKEND } from './auth-backend';
import { FakeAuthBackend, provideFakeAuth, TEST_USER } from './testing';

@Component({ template: '' })
class Blank {}

describe('AuthService', () => {
  let backend: FakeAuthBackend;
  let reload: ReturnType<typeof vi.fn<() => void>>;

  function setUp(user = TEST_USER as typeof TEST_USER | null) {
    backend = new FakeAuthBackend(user);
    reload = vi.fn<() => void>();
    TestBed.configureTestingModule({
      providers: [
        provideFakeAuth(backend, reload),
        provideRouter([
          { path: 'sign-in', component: Blank, canActivate: [signedOutGuard] },
          { path: 'kanban', component: Blank, canActivate: [authGuard] },
          { path: '', component: Blank },
        ]),
      ],
    });
    return TestBed.inject(AuthService);
  }

  it('knows the user from the previous session after init', async () => {
    const auth = setUp();
    expect(auth.signedIn()).toBe(false);
    await auth.init();
    expect(auth.user()).toEqual(TEST_USER);
  });

  it('counts as signed out when the backend fails to load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    TestBed.configureTestingModule({
      providers: [{ provide: AUTH_BACKEND, useValue: () => Promise.reject(new Error('offline')) }],
    });
    const auth = TestBed.inject(AuthService);
    await auth.init();
    expect(auth.signedIn()).toBe(false);
  });

  it('signs in and out, reloading after sign-out', async () => {
    const auth = setUp(null);
    await auth.init();
    await auth.signIn();
    expect(auth.user()).toEqual(TEST_USER);

    await auth.signOut();
    expect(auth.user()).toBeNull();
    expect(reload).toHaveBeenCalled();
  });

  it('sends signed-out users to sign-in with a return URL', async () => {
    const auth = setUp(null);
    await auth.init();
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/kanban?x=1');
    expect(router.url).toBe('/sign-in?returnUrl=%2Fkanban%3Fx%3D1');
  });

  it('keeps signed-in users off the sign-in page', async () => {
    const auth = setUp();
    await auth.init();
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/sign-in');
    expect(router.url).toBe('/');
    await router.navigateByUrl('/kanban');
    expect(router.url).toBe('/kanban');
  });
});

describe('signInErrorMessage', () => {
  it('ignores a cancelled sign-in', () => {
    expect(signInErrorMessage({ code: 'auth/popup-closed-by-user' })).toBeNull();
  });

  it('explains a blocked popup, and falls back to a generic message', () => {
    expect(signInErrorMessage({ code: 'auth/popup-blocked' })).toContain('Allow pop-ups');
    expect(signInErrorMessage(new Error('boom'))).toBe('Sign-in failed. Please try again.');
  });
});

describe('safeReturnUrl', () => {
  it.each([
    ['/kanban?x=1', '/kanban?x=1'],
    [null, '/'],
    ['https://evil.example', '/'],
    ['//evil.example', '/'],
    ['/\\evil.example', '/'],
  ])('%s → %s', (value, expected) => {
    expect(safeReturnUrl(value)).toBe(expected);
  });
});
