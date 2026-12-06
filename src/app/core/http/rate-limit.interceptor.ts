import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { Toaster } from '../../shared/components/toaster/toaster';
import { LanguageService } from '../i18n/language.service';

/**
 * Every 429 of the backend (a rate limit of `backend/src/lib/http/api-name.ts` reached) shows a warning
 * toast with the wait from `Retry-After` ("try again in 12 minutes"), wherever it happened; the error
 * still reaches the caller, which may show it in its form as well. Repeats of the same wait do not
 * stack up (the toaster shows a text once).
 */
export const rateLimitInterceptor: HttpInterceptorFn = (request, next) => {
  const toaster = inject(Toaster);
  const language = inject(LanguageService);
  return next(request).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 429) {
        toaster.warning(language.t(...rateLimitMessage(error.headers.get('retry-after'))));
      }
      return throwError(() => error);
    }),
  );
};

/** The translation key and parameters for a wait of `retryAfter` seconds (header value). */
export function rateLimitMessage(retryAfter: string | null): [string, Record<string, number>?] {
  const seconds = Number(retryAfter);
  if (!retryAfter || !Number.isFinite(seconds) || seconds <= 0) return ['app.rateLimit.later'];
  if (seconds < 60) return ['app.rateLimit.seconds', { n: Math.ceil(seconds) }];
  return ['app.rateLimit.minutes', { n: Math.ceil(seconds / 60) }];
}
