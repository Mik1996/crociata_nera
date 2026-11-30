import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter, Router } from '@angular/router';
import { PendingPublications } from '../../../../core/backend/pending-publications';
import { provideCocApiTest } from '../../../../testing/fixtures';
import { TelegramAnnouncements } from './telegram-announcements';

const URL_BASE = '/api/v1/admin/announcements';
const ok = <T>(result: T) => ({
  result,
  messages: [],
  status: { code: 200, name: 'HTTP_STATUS.OK' },
});

describe('TelegramAnnouncements', () => {
  let httpMock: HttpTestingController;

  async function render(view?: string) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideCocApiTest({ useMockApi: true }),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(TelegramAnnouncements);
    if (view) fixture.componentRef.setInput('view', view);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  afterEach(() => httpMock.verify());

  const chips = (el: HTMLElement) =>
    [...el.querySelectorAll<HTMLElement>('.views mat-chip-option')].map((c) =>
      c.textContent!.trim(),
    );

  it('opens on the drafts, with how many wait, and loads nothing of the other views', async () => {
    const { fixture, el } = await render();
    httpMock
      .expectOne((r) => r.url === URL_BASE)
      .flush(ok({ items: [], total: 0, page: 1, limit: 25, summary: { clans: [], drafts: 2 } }));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(TestBed.inject(PendingPublications).counts().announcements).toBe(2);
    const [drafts, history, settings] = chips(el);
    expect(drafts).toContain('Da decidere');
    expect(drafts).toContain('2');
    expect(history).toContain('Storico');
    expect(settings).toContain('Impostazioni');
    expect(el.querySelector('crn-announcement-drafts')).not.toBeNull();
    expect(el.querySelector('crn-announcement-history')).toBeNull();
    expect(el.querySelector('crn-announcement-settings-form')).toBeNull();
  });

  it('shows the history with ?view=history', async () => {
    const { el } = await render('history');
    httpMock
      .expectOne((r) => r.url === `${URL_BASE}/history`)
      .flush(ok({ items: [], total: 0, page: 1, limit: 25, summary: { clans: [] } }));
    expect(el.querySelector('crn-announcement-history')).not.toBeNull();
    expect(el.querySelector('crn-announcement-drafts')).toBeNull();
  });

  it('shows the kinds that get drafts with ?view=settings', async () => {
    const { el } = await render('settings');
    httpMock
      .expectOne(`${URL_BASE}/settings`)
      .flush(ok({ kinds: [{ kind: 'month', enabled: true }] }));
    expect(el.querySelector('crn-announcement-settings-form')).not.toBeNull();
  });

  it('puts the view chosen in the URL, the default one left out', async () => {
    const { fixture, el } = await render('settings');
    httpMock.expectOne(`${URL_BASE}/settings`).flush(ok({ kinds: [] }));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const chip = (label: string) =>
      [...el.querySelectorAll<HTMLElement>('.views mat-chip-option')]
        .find((c) => c.textContent!.includes(label))!
        .querySelector<HTMLElement>('.mdc-evolution-chip__action--primary')!;
    chip('Storico').click();
    fixture.detectChanges();
    expect(navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({ queryParams: { view: 'history' } }),
    );
    chip('Da decidere').click();
    expect(navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({ queryParams: { view: null } }),
    );
  });
});
