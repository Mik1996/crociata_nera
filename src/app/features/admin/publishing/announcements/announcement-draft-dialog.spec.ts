import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { Announcement } from '../../../../core/backend/backend-api.types';
import { LanguageService } from '../../../../core/i18n/language.service';
import { provideCocApiTest } from '../../../../testing/fixtures';
import { AnnouncementDraftDialog, captionLength } from './announcement-draft-dialog';

const URL_BASE = '/api/v1/admin/announcements';

const month: Announcement = {
  id: 'a1',
  kind: 'month',
  state: 'draft',
  clanTag: '#2J8JVVCLC',
  clanName: 'Crociata Nera',
  subject: '2026-11',
  value: null,
  leagueName: null,
  playerName: null,
  opponentName: null,
  warResult: null,
  caption: '⚔️ **Crociata Nera · Novembre 2026**',
  captionEdited: false,
  pages: 2,
  error: null,
  interrupted: false,
  createdAt: '2026-12-01T05:00:00Z',
  updatedAt: '2026-12-01T05:00:00Z',
  publishedAt: null,
  language: 'it-IT',
  postUrl: null,
  schedule: null,
  warCall: null,
  rsvp: null,
};
const warCall: Announcement = {
  ...month,
  id: 'w1',
  kind: 'warCall',
  subject: '2026-12-06T20:00:00.000Z',
  opponentName: null,
  caption: '⚔️ **Annuncio di guerra · Crociata Nera**',
  pages: 1,
  warCall: {
    startsAt: '2026-12-06T20:00:00.000Z',
    warType: 'regular',
    opponent: null,
    message: null,
  },
  rsvp: {
    buttons: true,
    answers: [
      { name: 'Ada', username: 'ada', answer: 'yes', answeredAt: '2026-12-05T10:02:00Z' },
      { name: 'Bruno', username: null, answer: 'no', answeredAt: '2026-12-05T10:01:00Z' },
    ],
  },
};
const ok = <T>(result: T, messages: unknown[] = []) => ({
  result,
  messages,
  status: { code: 200, name: 'HTTP_STATUS.OK' },
});

describe('AnnouncementDraftDialog', () => {
  let httpMock: HttpTestingController;
  let close: ReturnType<typeof vi.fn>;

  async function render(announcement: Announcement = month) {
    vi.stubGlobal(
      'URL',
      Object.assign(URL, {
        createObjectURL: () => 'blob:page',
        revokeObjectURL: () => undefined,
      }),
    );
    close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideCocApiTest({ useMockApi: true }),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: MAT_DIALOG_DATA, useValue: { id: announcement.id } },
        { provide: MatDialogRef, useValue: { close } },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(AnnouncementDraftDialog);
    fixture.detectChanges();
    expectOne(`${URL_BASE}/${announcement.id}`).flush(ok(announcement));
    await flushImages(announcement);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  /** Answers the requests of the pictures (pending, they keep the page unstable). */
  async function flushImages(a: Announcement) {
    for (let page = 1; page <= a.pages; page++) {
      const url = `${URL_BASE}/${a.id}/images/${page}`;
      const req = await vi.waitFor(() => {
        TestBed.tick();
        return expectOne(url);
      });
      req.flush(new Blob(['jpeg']));
    }
  }

  /** The request to a URL (whatever its `lang`), checking it carries the language of the page. */
  function expectOne(url: string) {
    const req = httpMock.expectOne((r) => r.url === url);
    expect(req.request.params.get('lang')).toBe('it-IT');
    return req;
  }

  const button = (root: ParentNode, text: string) =>
    [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent!.includes(text),
    )!;

  afterEach(() => {
    httpMock.verify();
    TestBed.inject(MatDialog).closeAll();
    vi.unstubAllGlobals();
  });

  it('shows the draft with its pictures and caption', async () => {
    const { el } = await render();
    expect(el.textContent).toContain('Crociata Nera · Novembre 2026');
    expect(el.textContent).toContain('Bozza');
    expect(el.querySelectorAll('crn-announcement-images img')).toHaveLength(2);
    expect(el.querySelector('textarea')!.value).toBe(month.caption);
  });

  it('tells when the last publication failed', async () => {
    const { el } = await render({ ...month, pages: 1, error: 'Bad Request: too many photos' });
    expect(el.textContent).toContain('Pubblicazione non riuscita: Bad Request: too many photos');
  });

  it('asks the draft again in the new language when the language changes', async () => {
    await render({ ...month, pages: 0 });
    TestBed.inject(LanguageService).use('en-US').subscribe();
    const req = await vi.waitFor(() => {
      TestBed.tick();
      return httpMock.expectOne((r) => r.url === `${URL_BASE}/a1`);
    });
    expect(req.request.params.get('lang')).toBe('en-US');
    req.flush(ok({ ...month, pages: 0 }));
  });

  it('saves a caption written by hand, and restores the automatic one', async () => {
    const { fixture, el } = await render();
    const textarea = el.querySelector('textarea')!;
    textarea.value = '  **Bravi!**  ';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    button(el, 'Salva didascalia').click();
    const req = expectOne(`${URL_BASE}/a1`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ caption: '**Bravi!**' });
    const edited = {
      ...month,
      caption: '**Bravi!**',
      captionEdited: true,
      updatedAt: '2026-12-01T06:00:00Z',
    };
    req.flush(ok(edited));
    // New version: the pictures are drawn again.
    await flushImages(edited);
    await fixture.whenStable();
    expect(el.textContent).toContain('Didascalia salvata.');

    button(el, 'Ripristina').click();
    const reset = expectOne(`${URL_BASE}/a1`);
    expect(reset.request.body).toEqual({ caption: null });
    reset.flush(ok(month));
    await flushImages(month);
  });

  it('counts the visible characters and refuses a caption too long', async () => {
    expect(captionLength('**ab** c')).toBe(4);
    const { fixture, el } = await render();
    const textarea = el.querySelector('textarea')!;
    textarea.value = 'x'.repeat(1025);
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(el.textContent).toContain('1025 / 1024');
    expect(button(el, 'Salva didascalia').disabled).toBe(true);
  });

  it('publishes after confirmation, then closes', async () => {
    const { fixture, el } = await render();
    button(el, 'Pubblica').click();
    await fixture.whenStable();
    const dialog = document.querySelector('crn-announcement-decision-dialog')!;
    expect(dialog.textContent).toContain('Crociata Nera · Novembre 2026');
    dialog.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    const req = expectOne(`${URL_BASE}/a1/publish`);
    expect(req.request.method).toBe('POST');
    req.flush(ok({ ...month, state: 'published', publishedAt: '2026-12-01T07:00:00Z' }));
    await fixture.whenStable();
    expect(close).toHaveBeenCalledWith('published');
  });

  it('shows who answered a war call, and takes its buttons off', async () => {
    const { fixture, el } = await render(warCall);
    expect(el.textContent).toContain('Ci sono (1)');
    expect(el.textContent).toContain('Non ci sono (1)');
    expect(el.textContent).toContain('@ada');
    expect(button(el, 'Modifica')).toBeTruthy();

    el.querySelector<HTMLButtonElement>('mat-slide-toggle button')!.click();
    const req = expectOne(`${URL_BASE}/w1/rsvp`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ enabled: false });
    req.flush(ok({ ...warCall, rsvp: { ...warCall.rsvp!, buttons: false } }));
    // A changed announcement has its pictures drawn again.
    await flushImages(warCall);
    await fixture.whenStable();
    expect(el.textContent).toContain('Pulsanti di adesione tolti.');
  });

  it('tells when a draft publishes by itself, and cancels it', async () => {
    const scheduled = {
      ...month,
      pages: 0,
      schedule: { at: '2026-12-05T17:00:00Z', language: 'en-US' as const },
    };
    const { fixture, el } = await render(scheduled);
    expect(el.textContent).toContain('Verrà pubblicato da solo il');
    expect(el.textContent).toContain('in inglese');
    expect(
      [...el.querySelectorAll('button')].some((b) => b.textContent!.trim() === 'Programma'),
    ).toBe(false);

    button(el, 'Annulla programmazione').click();
    const req = expectOne(`${URL_BASE}/a1/schedule`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ at: null });
    req.flush(ok({ ...scheduled, schedule: null }));
    await fixture.whenStable();
    expect(el.textContent).toContain('Programmazione annullata');
    expect(button(el, 'Programma')).toBeTruthy();
  });
});
