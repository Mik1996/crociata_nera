import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { APP_CONFIG } from '../config/app-config';
import { AuthService } from './auth.service';

/**
 * Only for signed-out users (sign-in, sign-up): signed-in users go to the home page.
 * With mock data there is no backend, so these pages are not reachable.
 */
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (inject(APP_CONFIG).useMockApi) return router.parseUrl('/');
  return auth.whenReady().pipe(map(() => (auth.isAuthenticated() ? router.parseUrl('/') : true)));
};

/**
 * Only for signed-in users: the others go to the (public) welcome page, which keeps the
 * requested page as `returnUrl` for the "Sign in" button.
 * Waits for the startup session restore, so a valid refresh cookie is not mistaken for
 * "signed out". With mock data (demo without backend) every page stays open.
 * Usable both as `canActivate` and `canActivateChild`.
 */
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (inject(APP_CONFIG).useMockApi) return true;
  return auth
    .whenReady()
    .pipe(map(() => (auth.isAuthenticated() ? true : guestRedirect(router, state.url))));
};

/**
 * Pages with the clans' data: administrators and members of a clan of the alliance (verified linked
 * account). Signed-out users go to the welcome page as with {@link authGuard}; signed-in users
 * without access go to their profile, which explains how to get it (link an account of the clans).
 * With mock data every page stays open. Usable both as `canActivate` and `canActivateChild`.
 */
export const clanGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (inject(APP_CONFIG).useMockApi) return true;
  return auth.whenReady().pipe(
    map(() => {
      if (!auth.isAuthenticated()) return guestRedirect(router, state.url);
      return auth.hasClanAccess() ? true : router.parseUrl('/profile');
    }),
  );
};

/**
 * Leaders' pages (CWL line-up): administrators, leaders and co-leaders of a clan of the alliance;
 * the other signed-in users go back to the home page. With mock data the page stays open (demo).
 */
export const leaderGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (inject(APP_CONFIG).useMockApi) return true;
  return auth.whenReady().pipe(
    map(() => {
      if (!auth.isAuthenticated()) return guestRedirect(router, state.url);
      return auth.hasLeaderAccess() ? true : router.parseUrl('/');
    }),
  );
};

/** Administration pages: signed-in users without the ADMIN role go back to the home page. */
export const adminGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (inject(APP_CONFIG).useMockApi) return router.parseUrl('/');
  return auth.whenReady().pipe(map(() => (auth.isAdmin() ? true : router.parseUrl('/'))));
};

/** Guards that let only signed-in users in. */
const SIGNED_IN_GUARDS: readonly unknown[] = [authGuard, clanGuard, leaderGuard, adminGuard];

/**
 * Whether the page shown by the router is closed to signed-out users: one of the routes on its path
 * has a guard of the signed-in users (`canActivate` on the route, `canActivateChild` on a parent).
 */
export function needsSignIn(router: Router): boolean {
  let route: ActivatedRouteSnapshot | null = router.routerState.snapshot.root;
  while (route) {
    const config = route.routeConfig;
    const guards = [
      ...(config?.canActivate ?? []),
      ...(route.firstChild ? (config?.canActivateChild ?? []) : []),
    ];
    if (guards.some((guard) => SIGNED_IN_GUARDS.includes(guard))) return true;
    route = route.firstChild;
  }
  return false;
}

/** Pages that need no return URL: after sign-in the user lands on the home page anyway. */
const HOME_URLS = new Set(['', '/']);

/** Pages that make no sense to come back to after signing in (one-time links, auth forms). */
const NO_RETURN_PREFIXES = ['/sign-', '/forgot-password', '/reset-password', '/verify-email', '/?'];

/** Query params that carry a page to come back to (none for the home page and the auth pages). */
export function returnUrlParams(returnUrl: string | null | undefined): { returnUrl?: string } {
  return returnUrl &&
    !HOME_URLS.has(returnUrl) &&
    !NO_RETURN_PREFIXES.some((p) => returnUrl.startsWith(p))
    ? { returnUrl }
    : {};
}

/** Welcome page for signed-out users: `/?returnUrl=…`. */
export function guestRedirect(router: Router, returnUrl: string) {
  return router.createUrlTree(['/'], { queryParams: returnUrlParams(returnUrl) });
}

/** Accepts only in-app paths as redirect targets (no `//evil.com` or absolute URLs). */
export function safeReturnUrl(value: string | null | undefined): string {
  return value && value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\')
    ? value
    : '/';
}
