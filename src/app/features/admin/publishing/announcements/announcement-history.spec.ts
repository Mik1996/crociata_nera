import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { AnnouncementHistoryRow } from '../../../../core/backend/backend-api.types';
import { provideCocApiTest } from '../../../../testing/fixtures';
import { AnnouncementHistory } from './announcement-history';

/** First page: 25 announcements, most recent first. */
const HISTORY_URL = '/api/v1/admin/announcements/history?page=1&limit=25&sort=date&order=desc';

const published: AnnouncementHistoryRow = {
  id: 'h1',
  kind: 'record',
  state: 'published',
  clanTag: '#2JU8RPR2G',
  clanName: 'Crociata Rossa',
  subject: 'warWinStreak',
  value: 57,
  leagueName: null,
  playerName: null,
  opponentName: null,
  warResult: null,
  date: '2026-11-20T10:00:00Z',
  language: 'it-IT',
  decidedBy: 'Boss',
  postUrl: 'https://t.me/crociata_annunci/41',
};
const discarded: AnnouncementHistoryRow = {
  ...published,
  id: 'h2',
  kind: 'war',
  state: 'discarded',
  clanTag: '#2J8JVVCLC',
  clanName: 'Crociata Nera',
  subject: '20261119T213344-JPLL8YGG',
  value: null,
  opponentName: 'Les Gaulois',
  warResult: 'lose',
  language: null,
  decidedBy: null,
  postUrl: null,
};
const ok = <T>(result: T) => ({
  result,
  messages: [],
  status: { code: 200, name: 'HTTP_STATUS.OK' },
});

describe('AnnouncementHistory', () => {
  let httpMock: HttpTestingController;

  async function render(rows = [published, discarded]) {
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
    const fixture = TestBed.createComponent(AnnouncementHistory);
    fixture.detectChanges();
    httpMock.expectOne(HISTORY_URL).flush(
      ok({
        items: rows,
        total: rows.length,
        page: 1,
        limit: 25,
        summary: {
          clans: [
            { tag: '#2J8JVVCLC', name: 'Crociata Nera' },
            { tag: '#2JU8RPR2G', name: 'Crociata Rossa' },
          ],
        },
      }),
    );
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  afterEach(() => httpMock.verify());

  it('lists the announcements decided, most recent first, with who decided and the post', async () => {
    const { el } = await render();
    const rows = [...el.querySelectorAll('tr.mat-mdc-row')];
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Record');
    expect(rows[0].textContent).toContain('Crociata Rossa');
    expect(rows[0].textContent).toContain('Serie di vittorie: 57');
    expect(rows[0].textContent).toContain('Pubblicato');
    expect(rows[0].textContent).toContain('Boss');
    expect(rows[0].querySelector('a')!.getAttribute('href')).toBe(published.postUrl);

    expect(rows[1].textContent).toContain('sconfitta contro Les Gaulois');
    expect(rows[1].textContent).toContain('Scartato');
    expect(rows[1].querySelector('a')).toBeNull();
  });

  it('says when nothing was published or discarded yet', async () => {
    const { el } = await render([]);
    const rows = el.querySelectorAll('tr.mat-mdc-row');
    expect(rows).toHaveLength(1);
    expect(rows[0].classList).toContain('crn-table__no-data');
  });
});
