import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Toaster } from '../../shared/components/toaster/toaster';
import { rateLimitInterceptor, rateLimitMessage } from './rate-limit.interceptor';

describe('rateLimitInterceptor', () => {
  function setup() {
    const toaster = { warning: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([rateLimitInterceptor])),
        provideHttpClientTesting(),
        { provide: Toaster, useValue: toaster },
      ],
    });
    return { http: TestBed.inject(HttpClient), backend: TestBed.inject(HttpTestingController), toaster };
  }

  it('shows the wait of a 429 in a toast and still fails the request', () => {
    const { http, backend, toaster } = setup();
    const failed = vi.fn();
    http.post('/api/v1/bases', {}).subscribe({ error: failed });
    backend
      .expectOne('/api/v1/bases')
      .flush(
        { result: null, messages: [{ key: 'ERROR.TOO_MANY_REQUESTS' }] },
        { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '700' } },
      );
    expect(toaster.warning).toHaveBeenCalledWith('Troppe richieste: riprova tra 12 minuti.');
    expect(failed).toHaveBeenCalled();
  });

  it('leaves the other errors to the page', () => {
    const { http, backend, toaster } = setup();
    http.get('/api/v1/bases').subscribe({ error: () => undefined });
    backend.expectOne('/api/v1/bases').flush(null, { status: 409, statusText: 'Conflict' });
    expect(toaster.warning).not.toHaveBeenCalled();
  });
});

describe('rateLimitMessage', () => {
  it('speaks in seconds, minutes, or vaguely without a usable header', () => {
    expect(rateLimitMessage('42')).toEqual(['app.rateLimit.seconds', { n: 42 }]);
    expect(rateLimitMessage('60')).toEqual(['app.rateLimit.minutes', { n: 1 }]);
    expect(rateLimitMessage('61')).toEqual(['app.rateLimit.minutes', { n: 2 }]);
    expect(rateLimitMessage(null)).toEqual(['app.rateLimit.later']);
    expect(rateLimitMessage('Wed, 21 Oct 2026 07:28:00 GMT')).toEqual(['app.rateLimit.later']);
  });
});
