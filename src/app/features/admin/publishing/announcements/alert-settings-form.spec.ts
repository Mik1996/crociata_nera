import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { ALERT_KINDS, AlertSettings } from '../../../../core/backend/backend-api.types';
import { provideCocApiTest } from '../../../../testing/fixtures';
import { AlertSettingsForm } from './alert-settings-form';

const URL = '/api/v1/admin/alerts';
const NERA = '#2J8JVVCLC';
const ROSSA = '#2JU8RPR2G';

const settings: AlertSettings = {
  language: 'it-IT',
  warReminderHours: 3,
  raidReminderHours: 12,
  switches: ALERT_KINDS.flatMap((kind) =>
    [NERA, ROSSA].map((clanTag) => ({
      kind,
      clanTag,
      enabled: !(kind === 'warEnd' && clanTag === ROSSA),
    })),
  ),
};
const ok = <T>(result: T, messages: unknown[] = []) => ({
  result,
  messages,
  status: { code: 200, name: 'HTTP_STATUS.OK' },
});

describe('AlertSettingsForm', () => {
  let httpMock: HttpTestingController;

  async function render(production = false) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideCocApiTest({ useMockApi: true, production }),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(AlertSettingsForm);
    fixture.detectChanges();
    httpMock.expectOne(`${URL}/settings`).flush(ok(settings));
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  const toggles = (el: HTMLElement) =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('.matrix__toggle button[role="switch"]'));
  const button = (el: HTMLElement, text: string) =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes(text),
    )!;

  afterEach(() => httpMock.verify());

  it('shows a switch per kind and clan, grouped by war, CWL and Raid Weekend', async () => {
    const { el } = await render();
    expect(
      Array.from(el.querySelectorAll('.group__title')).map((t) => t.textContent?.trim()),
    ).toEqual(['Guerra', 'Lega delle guerre tra clan', 'Raid della capitale']);
    expect(toggles(el)).toHaveLength(ALERT_KINDS.length * 2);
    // Row "War result": on for Nera, off for Rossa.
    const warEnd = toggles(el).slice(6, 8);
    expect(warEnd.map((t) => t.getAttribute('aria-checked'))).toEqual(['true', 'false']);
    expect(warEnd[1]!.getAttribute('aria-label')).toBe('Risultato della guerra per Crociata Rossa');
    expect(el.textContent).toContain('3 h prima della fine');
    expect(button(el, 'Salva').disabled).toBe(true);
  });

  it('saves only what changed', async () => {
    const { fixture, el } = await render();
    toggles(el)[0]!.click();
    toggles(el)[7]!.click();
    await fixture.whenStable();
    expect(button(el, 'Salva').disabled).toBe(false);

    button(el, 'Salva').click();
    const req = httpMock.expectOne(`${URL}/settings`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      switches: [
        { kind: 'warPreparation', clanTag: NERA, enabled: false },
        { kind: 'warEnd', clanTag: ROSSA, enabled: true },
      ],
    });
    req.flush(
      ok({
        ...settings,
        switches: settings.switches.map((s) => ({
          ...s,
          enabled: !(s.kind === 'warPreparation' && s.clanTag === NERA),
        })),
      }),
    );
    await fixture.whenStable();
    expect(toggles(el)[0]!.getAttribute('aria-checked')).toBe('false');
    expect(button(el, 'Salva').disabled).toBe(true);
  });

  it('goes back to the saved settings', async () => {
    const { fixture, el } = await render();
    toggles(el)[0]!.click();
    await fixture.whenStable();
    button(el, 'Annulla modifiche').click();
    await fixture.whenStable();
    expect(toggles(el)[0]!.getAttribute('aria-checked')).toBe('true');
    expect(button(el, 'Salva').disabled).toBe(true);
  });

  it('sends a test message and shows why it could not', async () => {
    const { fixture, el } = await render();
    button(el, 'Invia prova').click();
    const req = httpMock.expectOne(`${URL}/test`);
    expect(req.request.method).toBe('POST');
    req.flush(
      {
        result: null,
        messages: [{ key: 'ERROR.TELEGRAM_NO_ALERTS_CHAT' }],
        status: { code: 409, name: 'HTTP_STATUS.CONFLICT' },
      },
      { status: 409, statusText: 'Conflict' },
    );
    await fixture.whenStable();
    expect(el.querySelector('crn-alert')!.textContent).toContain('Nessun canale avvisi');
  });

  it('sends a sample of every alert for the clan chosen, in development builds', async () => {
    const { fixture, el } = await render();
    expect(el.textContent).toContain('Solo in sviluppo');
    button(el, 'Invia esempi').click();
    const req = httpMock.expectOne(`${URL}/samples`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ clanTag: NERA });
    req.flush(ok({ count: 12 }, [{ key: 'SUCCESS.ALERT_SAMPLES_SENT', params: { count: 12 } }]));
    await fixture.whenStable();
    expect(button(el, 'Invia esempi').disabled).toBe(false);
  });

  it('has no samples in production builds', async () => {
    const { el } = await render(true);
    expect(button(el, 'Invia esempi')).toBeUndefined();
    expect(el.querySelector('.samples')).toBeNull();
  });
});
