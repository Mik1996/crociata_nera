import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RaidMember } from '../../core/models';
import { TablePdf } from '../../shared/pdf/table-pdf';
import { TablePdfExporter } from '../../shared/pdf/table-pdf-exporter';
import { provideCocApiTest } from '../../testing/fixtures';
import { RaidsPage } from './raids-page';

describe('RaidsPage', () => {
  // The demo weekends are generated from today's date: the clock is fixed (Saturday 7 November 2026,
  // Raid Weekend of 6–9 November in progress), so the weekends are the same on any day. Only `Date`
  // is faked: timers keep running, as the page needs them to settle.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-07T12:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('shows the weekend totals, the members by loot and who did not take part', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideCocApiTest()] });
    const fixture = TestBed.createComponent(RaidsPage);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelectorAll('crn-kpi-card')).toHaveLength(4);
    expect(
      Array.from(el.querySelectorAll('crn-kpi-card .kpi__image')).map((img) =>
        img.getAttribute('src'),
      ),
    ).toEqual([
      'game/misc/capital-gold-2.webp',
      'game/misc/raid.webp',
      'game/capital-halls/capital-hall-10.webp',
      'game/misc/raid-medal.webp',
    ]);
    const loot = Array.from(el.querySelectorAll('.members tr.mat-mdc-row td:last-child')).map(
      (td) => Number(td.textContent!.replace(/\D/g, '')),
    );
    expect(loot.length).toBeGreaterThan(10);
    expect([...loot].sort((a, b) => b - a)).toEqual(loot);
    // Narrow position column; the "Total" label sits under the names, not in it.
    expect(el.querySelector('.members th.mat-column-rank')!.classList).toContain('cn-rank-cell');
    expect(
      el.querySelector('.members td.mat-mdc-footer-cell.mat-column-rank')!.textContent!.trim(),
    ).toBe('');
    expect(
      el.querySelector('.members td.mat-mdc-footer-cell.mat-column-name')!.textContent,
    ).toContain('Totale');
    expect(el.querySelector('#raid-absent-title')!.textContent).toContain('Non hanno partecipato');
  });

  it('for a weekend whose members were never saved, explains it instead of an empty table', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideCocApiTest()] });
    const fixture = TestBed.createComponent(RaidsPage);
    await fixture.whenStable();
    const page = fixture.componentInstance as unknown as {
      weekends: () => { id: string }[];
      changeWeekend: (id: string) => void;
    };
    page.changeWeekend(page.weekends().at(-1)!.id);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.members')).toBeNull();
    expect(el.querySelector('.notice')!.textContent).toContain(
      'Dettaglio dei membri non disponibile',
    );
    // The totals of the weekend are still shown.
    expect(el.querySelectorAll('crn-kpi-card')).toHaveLength(4);
  });

  it('opens the weekend of the address, the latest one when it is not saved', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideCocApiTest()] });
    const fixture = TestBed.createComponent(RaidsPage);
    const page = fixture.componentInstance as unknown as {
      weekends: () => { id: string }[];
      weekend: () => { id: string } | null;
    };
    await fixture.whenStable();
    const ids = page.weekends().map((w) => w.id);
    expect(ids.length).toBeGreaterThan(1);

    fixture.componentRef.setInput('weekend', ids[1]);
    expect(page.weekend()!.id).toBe(ids[1]);
    fixture.componentRef.setInput('weekend', '1999-01-01T07:00:00.000Z');
    expect(page.weekend()!.id).toBe(ids[0]);
  });

  it('switching to another weekend shows its members', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideCocApiTest()] });
    const fixture = TestBed.createComponent(RaidsPage);
    await fixture.whenStable();
    const page = fixture.componentInstance as unknown as {
      weekends: () => { id: string }[];
      changeWeekend: (id: string) => void;
    };
    page.changeWeekend(page.weekends()[1].id);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    // The weekend before the one in progress.
    expect(el.querySelector('.weekend-state')!.textContent).toContain('30 ott');
    expect(el.querySelectorAll('.members tr.mat-mdc-row').length).toBeGreaterThan(10);
  });

  it('downloads the members of the weekend as a PDF, only when they are known', async () => {
    const exporter = { download: vi.fn((_pdf: TablePdf<unknown>) => Promise.resolve()) };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideCocApiTest(),
        { provide: TablePdfExporter, useValue: exporter },
      ],
    });
    const fixture = TestBed.createComponent(RaidsPage);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    // "Download" opens its menu: the PDF.
    el.querySelector<HTMLButtonElement>('crn-pdf-button button.download')!.click();
    await fixture.whenStable();
    document.querySelector<HTMLButtonElement>('.download-pdf')!.click();
    await fixture.whenStable();
    const pdf = exporter.download.mock.calls[0][0] as TablePdf<RaidMember>;
    expect(pdf.fileName).toMatch(/^crociata-nera-raid-2026-11-06/);
    expect(pdf.subtitle).toBe('Crociata Nera · 6 nov – 9 nov 2026 · In corso');
    expect(pdf.groups[0].rows.length).toBe(el.querySelectorAll('.members tr.mat-mdc-row').length);

    const page = fixture.componentInstance as unknown as {
      weekends: () => { id: string }[];
      changeWeekend: (id: string) => void;
    };
    page.changeWeekend(page.weekends().at(-1)!.id);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(el.querySelector('crn-pdf-button')).toBeNull();
  });
});
