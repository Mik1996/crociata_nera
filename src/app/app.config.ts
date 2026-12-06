import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { DOCUMENT } from '@angular/common';
import {
  ApplicationConfig,
  DestroyRef,
  inject,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
  withNavigationErrorHandler,
  withRouterConfig,
} from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { environment } from '../environments/environment';
import { routes } from './app.routes';
import { provideCocApi } from './core/api/provide-coc-api';
import { authInterceptor } from './core/backend/auth.interceptor';
import { rateLimitInterceptor } from './core/http/rate-limit.interceptor';
import { cacheInterceptor } from './core/http/cache.interceptor';
import { AuthService } from './core/backend/auth.service';
import { provideI18n } from './core/i18n/provide-i18n';
import { AppUpdates } from './core/pwa/app-updates';
import { handleNavigationError, watchPageExit } from './core/pwa/chunk-load-error';
import { hideMissingCocImages } from './core/pwa/missing-images';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: 'top' }),
      // Failed navigations are reported by handleNavigationError only (not also as a rejected
      // promise): a page left while its code downloads is no error.
      withNavigationErrorHandler((error) => handleNavigationError(error)),
      withRouterConfig({ resolveNavigationPromiseOnError: true }),
    ),
    provideHttpClient(withFetch(), withInterceptors([cacheInterceptor, rateLimitInterceptor, authInterceptor])),
    // Restores the backend session from the refresh cookie without delaying startup
    // (skipped with mock data, which runs without any backend).
    provideAppInitializer(() => {
      if (!environment.useMockApi) inject(AuthService).restoreSession();
    }),
    // Offline support and updates (production build only: `serviceWorker` in angular.json).
    // Registered once the app is idle, so it never competes with the first page load.
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
    provideAppInitializer(() => inject(AppUpdates).start()),
    provideAppInitializer(() => {
      const win = inject(DOCUMENT).defaultView;
      if (win) watchPageExit(win);
    }),
    // Clash of Clans pictures that do not arrive (offline) are hidden, not shown broken.
    provideAppInitializer(() => {
      const destroy = hideMissingCocImages(inject(DOCUMENT));
      inject(DestroyRef).onDestroy(destroy);
    }),
    provideCocApi(environment),
    provideI18n(),
  ],
};
