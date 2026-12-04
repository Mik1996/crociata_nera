import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatSidenav } from '@angular/material/sidenav';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { authGuard } from '../core/backend/auth.guards';
import { AuthService } from '../core/backend/auth.service';
import { PendingPublications } from '../core/backend/pending-publications';
import { provideCocApiTest } from '../testing/fixtures';
import { Shell } from './shell';

describe('Shell', () => {
  it('signed out, offers only the public pages and the settings', () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideCocApiTest({ useMockApi: false }),
      ],
    });
    const fixture = TestBed.createComponent(Shell);
    // The clan request stays pending: render without waiting for stability.
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    const items = Array.from(el.querySelectorAll('nav a [matListItemTitle]')).map((s) =>
      s.textContent?.trim(),
    );
    expect(items).toEqual(['Benvenuto', 'Unisciti a noi']);
    expect(el.querySelector('.sidenav__bottom a')!.textContent).toContain('Impostazioni');
    expect(el.querySelector('a.account')!.getAttribute('href')).toContain('/sign-in');
  });

  it('with access to the clans, puts battle first and the public pages at the bottom', () => {
    TestBed.configureTestingModule({
      // Mock data: every page is open (demo without backend).
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideCocApiTest({ useMockApi: true }),
      ],
    });
    const fixture = TestBed.createComponent(Shell);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    const groups = Array.from(el.querySelectorAll('nav .nav-group')).map((h) =>
      h.textContent?.trim(),
    );
    expect(groups).toEqual(['Battaglia', 'Il Clan', 'Arsenale', "L'alleanza"]);
    const items = Array.from(el.querySelectorAll('nav a [matListItemTitle]')).map((s) =>
      s.textContent?.trim(),
    );
    expect(items[0]).toBe('Dashboard');
    expect(items.slice(-2)).toEqual(['Benvenuto', 'Unisciti a noi']);
  });

  it('tells when the browser is offline', () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideCocApiTest({ useMockApi: false }),
      ],
    });
    const fixture = TestBed.createComponent(Shell);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.offline-banner')).toBeNull();

    window.dispatchEvent(new Event('offline'));
    fixture.detectChanges();
    expect(el.querySelector('.offline-banner')?.textContent).toContain('Sei offline');

    window.dispatchEvent(new Event('online'));
    fixture.detectChanges();
    expect(el.querySelector('.offline-banner')).toBeNull();
  });

  it('closes the floating navigation on a page change, keeps the pinned one open', async () => {
    @Component({ template: '' })
    class Blank {}
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'a', component: Blank },
          { path: 'b', component: Blank },
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideCocApiTest({ useMockApi: false }),
      ],
    });
    localStorage.setItem('cn.navigationPinned', 'false');
    try {
      const fixture = TestBed.createComponent(Shell);
      fixture.detectChanges();
      const sidenav = fixture.debugElement.query(By.directive(MatSidenav)).injector.get(MatSidenav);
      const router = TestBed.inject(Router);

      await sidenav.open();
      await router.navigateByUrl('/a');
      expect(sidenav.opened).toBe(false);

      // Pinned: the navigation stays open.
      fixture.nativeElement.querySelector('.sidenav__pin button').click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(sidenav.opened).toBe(true);
      await router.navigateByUrl('/b');
      expect(sidenav.opened).toBe(true);
    } finally {
      localStorage.removeItem('cn.navigationPinned');
    }
  });

  it('account menu links to the player page of each verified game account, by name', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideCocApiTest({ useMockApi: false }),
      ],
    });
    const httpMock = TestBed.inject(HttpTestingController);
    TestBed.inject(AuthService).restoreSession();
    const players = [
      { tag: '#AAA', verified: true },
      { tag: '#BBB', verified: true },
      { tag: '#OLD', verified: false },
    ];
    httpMock.expectOne('/api/v1/auth/refresh').flush({
      result: {
        accessToken: 'tok',
        accessTokenExpiresAt: '',
        user: {
          id: '1',
          email: 'k@c.it',
          username: 'Knight',
          roles: ['USER'],
          players,
          emailVerified: true,
          clanAccess: true,
          createdAt: '',
        },
      },
      messages: [],
      status: { code: 200, name: 'HTTP_STATUS.OK' },
    });
    const fixture = TestBed.createComponent(Shell);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    // The names come from the game profiles, read through the backend.
    httpMock.expectOne('/api/v1/players/%23AAA/profile').flush({
      result: { tag: '#AAA', name: 'Ixion' },
      messages: [],
      status: { code: 200, name: 'HTTP_STATUS.OK' },
    });
    httpMock
      .expectOne('/api/v1/players/%23BBB/profile')
      .flush({}, { status: 500, statusText: 'Error' });
    expect(httpMock.match((r) => r.url.includes('%23OLD'))).toEqual([]);
    // The badge in the header comes from the public data of the clans: not under test.
    httpMock.match('/api/v1/welcome');
    httpMock.match('/api/v1/site');
    httpMock.match('/api/v1/clans');
    // The clans of the accounts, for the colours of the site (ClanTheme): not under test.
    httpMock.expectOne('/api/v1/auth/me/memberships').flush({
      result: [],
      messages: [],
      status: { code: 200, name: 'HTTP_STATUS.OK' },
    });

    el.querySelector<HTMLButtonElement>('button.account')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const links = Array.from(
      document.querySelectorAll<HTMLAnchorElement>('.account-menu__players a'),
    );
    expect(links.map((a) => a.textContent?.trim())).toEqual(['Ixion', '#BBB']);
    expect(links[0].getAttribute('href')).toBe('/players/%23AAA');

    // A token refresh with the same accounts does not read the names again.
    TestBed.inject(AuthService).refresh().subscribe();
    httpMock.expectOne('/api/v1/auth/refresh').flush({
      result: {
        accessToken: 'tok2',
        accessTokenExpiresAt: '',
        user: {
          id: '1',
          email: 'k@c.it',
          username: 'Knight',
          roles: ['USER'],
          players: players.map((p) => ({ ...p })),
          emailVerified: true,
          clanAccess: true,
          createdAt: '',
        },
      },
      messages: [],
      status: { code: 200, name: 'HTTP_STATUS.OK' },
    });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(httpMock.match((r) => r.url.includes('/profile'))).toEqual([]);
  });

  it('shows administrators how many publications wait for them, read again at every opening', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideCocApiTest({ useMockApi: false }),
      ],
    });
    const httpMock = TestBed.inject(HttpTestingController);
    // As on a page load: the shell is shown first, the session is confirmed afterwards.
    const fixture = TestBed.createComponent(Shell);
    fixture.detectChanges();
    TestBed.inject(AuthService).restoreSession();
    httpMock.expectOne('/api/v1/auth/refresh').flush({
      result: {
        accessToken: 'tok',
        accessTokenExpiresAt: '',
        user: {
          id: '1',
          email: 'k@c.it',
          username: 'Boss',
          roles: ['USER', 'ADMIN'],
          players: [],
          emailVerified: true,
          clanAccess: true,
          createdAt: '',
        },
      },
      messages: [],
      status: { code: 200, name: 'HTTP_STATUS.OK' },
    });
    fixture.detectChanges();
    httpMock.match('/api/v1/welcome');
    httpMock.match('/api/v1/site');
    httpMock.match('/api/v1/clans');
    const ok = (bases: number, announcements = 0) => ({
      result: { bases, announcements },
      messages: [],
      status: { code: 200, name: 'HTTP_STATUS.OK' },
    });
    // Read as soon as the session is confirmed, before opening anything.
    httpMock.expectOne('/api/v1/admin/publishing/pending-count').flush(ok(2, 1));
    fixture.detectChanges();
    // Shown on the account button at once, before the menu is opened.
    const button = fixture.nativeElement.querySelector('button.account') as HTMLElement;
    expect(button.querySelector('.account__badge')!.textContent!.trim()).toBe('3');
    expect(button.getAttribute('aria-label')).toContain('3 cose da decidere');
    // The administration stays out of the navigation: its pages are reached from the account menu.
    const nav = fixture.nativeElement.querySelector('nav') as HTMLElement;
    expect(nav.querySelector('a[href^="/admin"]')).toBeNull();

    fixture.nativeElement.querySelector('button.account').click();
    fixture.detectChanges();
    // Read again when the menu opens.
    httpMock.expectOne('/api/v1/admin/publishing/pending-count').flush(ok(4));
    fixture.detectChanges();
    await fixture.whenStable();
    const entry = document.querySelector<HTMLAnchorElement>('.account-menu a[href="/admin"]')!;
    const badge = entry.querySelector('.menu-badge')!;
    expect(badge.textContent!.trim()).toBe('4');
    expect(badge.getAttribute('aria-label')).toBe('4 cose da decidere');

    // Nothing left to review: no badge.
    document.querySelector<HTMLElement>('.cdk-overlay-backdrop')?.click();
    fixture.nativeElement.querySelector('button.account').click();
    fixture.detectChanges();
    httpMock.expectOne('/api/v1/admin/publishing/pending-count').flush(ok(0));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.querySelector('.account-menu a[href="/admin"] .menu-badge')).toBeNull();
    expect(fixture.nativeElement.querySelector('.account__badge')).toBeNull();
    httpMock.verify();
    TestBed.inject(PendingPublications).stop();
  });

  it('signed out, leaves a protected page for the welcome page but stays on a public one', async () => {
    @Component({ template: '' })
    class Blank {}
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', component: Blank },
          { path: 'settings', component: Blank },
          {
            path: '',
            canActivateChild: [authGuard],
            children: [{ path: 'dashboard', component: Blank }],
          },
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideCocApiTest({ useMockApi: false }),
      ],
    });
    const httpMock = TestBed.inject(HttpTestingController);
    const auth = TestBed.inject(AuthService);
    const router = TestBed.inject(Router);
    const fixture = TestBed.createComponent(Shell);
    const signIn = () => {
      auth.refresh().subscribe();
      httpMock.expectOne('/api/v1/auth/refresh').flush({
        result: {
          accessToken: 'tok',
          accessTokenExpiresAt: '',
          user: { id: '1', email: 'k@c.it', username: 'Knight', roles: ['USER'], players: [] },
        },
        messages: [],
        status: { code: 200, name: 'HTTP_STATUS.OK' },
      });
      fixture.detectChanges();
    };
    const signOut = async () => {
      auth.signOut().subscribe();
      httpMock.expectOne('/api/v1/auth/sign-out').flush({});
      fixture.detectChanges();
      await fixture.whenStable();
    };

    signIn();
    await router.navigateByUrl('/settings');
    await signOut();
    expect(router.url).toBe('/settings');

    signIn();
    await router.navigateByUrl('/dashboard');
    expect(router.url).toBe('/dashboard');
    await signOut();
    expect(router.url).toBe('/?returnUrl=%2Fdashboard');
  });
});
