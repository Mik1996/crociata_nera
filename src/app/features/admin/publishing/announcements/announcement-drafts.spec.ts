import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { AnnouncementDraftRow } from '../../../../core/backend/backend-api.types';
import { PendingPublications } from '../../../../core/backend/pending-publications';
import { provideCocApiTest } from '../../../../testing/fixtures';
import { AnnouncementDrafts } from './announcement-drafts';

const URL_BASE = '/api/v1/admin/announcements';
/** First page: 25 drafts, newest first. */
const DRAFTS_URL = `${URL_BASE}?page=1&limit=25&sort=createdAt&order=desc`;

const month: AnnouncementDraftRow = {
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
  createdAt: '2026-12-01T05:00:00Z',
  captionEdited: false,
  failed: false,
  interrupted: false,
  scheduledAt: null,
};
const record: AnnouncementDraftRow = {
  ...month,
  id: 'a2',
  kind: 'record',
  clanTag: '#2JU8RPR2G',
  clanName: 'Crociata Rossa',
  subject: 'warWinStreak',
  value: 57,
  failed: true,
};
const war: AnnouncementDraftRow = {
  ...month,
  id: 'a3',
  kind: 'war',
  subject: '20261119T213344-JPLL8YGG',
  opponentName: 'Les Gaulois',
  warResult: 'win',
  captionEdited: true,
};
const ok = <T>(result: T, messages: unknown[] = []) => ({
  result,
  messages,
  status: { code: 200, name: 'HTTP_STATUS.OK' },
});
const page = (items: AnnouncementDraftRow[]) =>
  ok({
    items,
    total: items.length,
    page: 1,
    limit: 25,
    summary: {
      clans: [
        { tag: '#2J8JVVCLC', name: 'Crociata Nera' },
        { tag: '#2JU8RPR2G', name: 'Crociata Rossa' },
      ],
      drafts: items.length,
    },
  });

describe('AnnouncementDrafts', () => {
  let httpMock: HttpTestingController;

  async function render(items = [month, record, war]) {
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
    const fixture = TestBed.createComponent(AnnouncementDrafts);
    fixture.detectChanges();
    httpMock.expectOne(DRAFTS_URL).flush(page(items));
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  afterEach(() => {
    httpMock.verify();
    TestBed.inject(MatDialog).closeAll();
  });

  const rows = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('tr.row')];
  const button = (root: ParentNode, text: string) =>
    [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent!.includes(text),
    )!;

  it('lists the drafts as a table, marking those to check, with how many wait', async () => {
    const { el } = await render();
    expect(rows(el)).toHaveLength(3);
    expect(rows(el)[0].textContent).toContain('Mese');
    expect(rows(el)[0].textContent).toContain('Crociata Nera');
    expect(rows(el)[0].textContent).toContain('Novembre 2026');
    expect(rows(el)[1].textContent).toContain('Serie di vittorie: 57');
    expect(rows(el)[1].querySelector('.attention__warn')).not.toBeNull();
    expect(rows(el)[2].textContent).toContain('vittoria contro Les Gaulois');
    expect(rows(el)[2].querySelector('.attention__edited')).not.toBeNull();
    expect(TestBed.inject(PendingPublications).counts().announcements).toBe(3);
  });

  it('names promotions, Legend seasons, Raid Weekends and clan levels in the language of the page', async () => {
    const { el } = await render([
      {
        ...month,
        id: 'p',
        kind: 'promotion',
        subject: '#P',
        value: 105000035,
        leagueName: 'Legend League II',
        playerName: 'Dragone Nero',
      },
      { ...month, id: 'l', kind: 'legendSeason', subject: '#P', value: 5091, playerName: 'Mik' },
      { ...month, id: 'r', kind: 'raid', subject: '2026-11-13T07:00:00.000Z' },
      { ...month, id: 'c', kind: 'clanLevel', subject: 'clanLevel', value: 17 },
    ]);
    const text = rows(el)
      .map((r) => r.textContent)
      .join('|');
    expect(text).toContain('Dragone Nero sale in Lega Leggende II');
    expect(text).toContain('Mik chiude la stagione Leggenda con 5.091 trofei');
    expect(text).toContain('Raid Weekend del 13 novembre 2026');
    expect(text).toContain('Livello 17');
  });

  it('opens a draft in a dialog, and reads the list again when it closes', async () => {
    const { fixture, el } = await render();
    rows(el)[0].click();
    fixture.detectChanges();
    const req = await vi.waitFor(() => {
      TestBed.tick();
      return httpMock.expectOne((r) => r.url === `${URL_BASE}/a1`);
    });
    expect(document.querySelector('crn-announcement-draft-dialog')).not.toBeNull();
    req.flush(ok({ ...month, caption: 'x', pages: 0 }));
    TestBed.inject(MatDialog).closeAll();
    const reload = await vi.waitFor(() => {
      TestBed.tick();
      return httpMock.expectOne(DRAFTS_URL);
    });
    reload.flush(page([month, record, war]));
    await fixture.whenStable();
  });

  it('discards the drafts ticked together, after confirmation', async () => {
    const { fixture, el } = await render();
    rows(el)[0].querySelector<HTMLInputElement>('.select input')!.click();
    rows(el)[2].querySelector<HTMLInputElement>('.select input')!.click();
    fixture.detectChanges();
    // Ticking does not open the draft.
    expect(document.querySelector('crn-announcement-draft-dialog')).toBeNull();
    expect(el.querySelector('.bulk')!.textContent).toContain('Selezionate: 2');
    button(el, 'Scarta selezionate (2)').click();
    await fixture.whenStable();
    const dialog = document.querySelector('crn-announcement-discard-dialog')!;
    expect(dialog.textContent).toContain('Crociata Nera · Novembre 2026');
    expect(dialog.textContent).toContain('Crociata Nera · vittoria contro Les Gaulois');
    dialog.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    const req = httpMock.expectOne(`${URL_BASE}/discard`);
    expect(req.request.body).toEqual({ ids: ['a1', 'a3'] });
    req.flush(ok({ discarded: ['a1', 'a3'] }));
    const reload = await vi.waitFor(() => {
      TestBed.tick();
      return httpMock.expectOne(DRAFTS_URL);
    });
    reload.flush(page([record]));
    await fixture.whenStable();
    expect(el.textContent).toContain('Bozze scartate: 2.');
    expect(el.querySelector('.bulk')).toBeNull();
    expect(rows(el)).toHaveLength(1);
  });

  it('ticks every draft of the page at once', async () => {
    const { fixture, el } = await render();
    el.querySelector<HTMLInputElement>('th.select input')!.click();
    fixture.detectChanges();
    expect(el.querySelector('.bulk')!.textContent).toContain('Selezionate: 3');
    button(el, 'Deseleziona').click();
    fixture.detectChanges();
    expect(el.querySelector('.bulk')).toBeNull();
  });
});
