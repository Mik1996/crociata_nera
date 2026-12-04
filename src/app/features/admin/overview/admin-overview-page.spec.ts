import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TelegramStatus } from '../../../core/backend/backend-api.types';
import { PendingPublications } from '../../../core/backend/pending-publications';
import { provideCocApiTest } from '../../../testing/fixtures';
import { news, ok, status, STATUS_URL } from '../publishing/publishing-testing';
import { AdminOverviewPage } from './admin-overview-page';

describe('AdminOverviewPage', () => {
  let httpMock: HttpTestingController;

  async function render(telegram: TelegramStatus, counts = { bases: 0, announcements: 0 }) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideCocApiTest({ useMockApi: true }),
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    TestBed.inject(PendingPublications).counts.set(counts);
    const fixture = TestBed.createComponent(AdminOverviewPage);
    fixture.detectChanges();
    httpMock.expectOne(STATUS_URL).flush(ok(telegram));
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const tasks = [...el.querySelectorAll<HTMLAnchorElement>('a.task')];
    return { el, tasks };
  }

  afterEach(() => httpMock.verify());

  it('lists what waits, each linking to its page', async () => {
    const { tasks } = await render(status, { bases: 3, announcements: 1 });
    expect(tasks.map((t) => t.getAttribute('href'))).toEqual([
      '/admin/bases',
      '/admin/announcements',
      // The test status has a failed post and bases waiting for a TH19 channel.
      '/admin/telegram',
      '/admin/telegram',
    ]);
    expect(tasks[0].textContent).toContain('3');
    expect(tasks[0].textContent).toContain('basi proposte da revisionare');
    expect(tasks[3].textContent).toContain('Nessun canale per TH19');
  });

  it('says when Telegram is not connected', async () => {
    const { tasks } = await render({ ...status, configured: false, chats: [] });
    expect(tasks).toHaveLength(1);
    expect(tasks[0].textContent).toContain('Telegram non è collegato');
  });

  it('warns when no channel gets the announcements', async () => {
    const { tasks } = await render({ ...status, chats: status.chats.filter((c) => c !== news) });
    expect(tasks[0].textContent).toContain('Nessun canale per gli annunci');
  });

  it('says all is done when nothing waits, and offers every page', async () => {
    const { el, tasks } = await render({
      ...status,
      basePosts: { sent: 3, waiting: [], failed: [], pending: 0 },
    });
    expect(tasks).toHaveLength(0);
    expect(el.textContent).toContain('tutto in ordine');
    expect(el.querySelectorAll('a.section')).toHaveLength(6);
  });
});
