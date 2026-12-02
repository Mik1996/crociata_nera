import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideCocApiTest } from '../../testing/fixtures';
import { CwlPage } from './cwl-page';

describe('CwlPage', () => {
  // The mock seasons start from the current month: mid-month its CWL is over (on the first days it has
  // just started, with few players).
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-20T12:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('shows standings, rounds and player statistics of the latest season', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideCocApiTest()] });
    const fixture = TestBed.createComponent(CwlPage);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelectorAll('.standings tr.mat-mdc-row')).toHaveLength(8);
    expect(el.querySelector('.standings .cn-row-me')!.textContent).toContain('Crociata Nera');
    expect(el.querySelectorAll('.round')).toHaveLength(7);
    expect(el.querySelectorAll('.players tr.mat-mdc-row').length).toBeGreaterThanOrEqual(15);
    expect(el.querySelector('mat-select')).not.toBeNull();
  });

  it('opens the season of the address, the latest one when the clan did not play it', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideCocApiTest()] });
    const fixture = TestBed.createComponent(CwlPage);
    const page = fixture.componentInstance as unknown as {
      seasonList: () => { season: string }[];
      selected: () => string | undefined;
    };
    await fixture.whenStable();
    const seasons = page.seasonList().map((s) => s.season);
    expect(seasons.length).toBeGreaterThan(1);

    fixture.componentRef.setInput('season', seasons[1]);
    await fixture.whenStable();
    expect(page.selected()).toBe(seasons[1]);

    fixture.componentRef.setInput('season', '1999-01');
    await fixture.whenStable();
    expect(page.selected()).toBe(seasons[0]);
  });

  it('shows the CWL of the clan of the address, with the switch on it', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideCocApiTest()] });
    const fixture = TestBed.createComponent(CwlPage);
    fixture.componentRef.setInput('clan', 'red');
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.standings .cn-row-me')!.textContent).toContain('Crociata Rossa');
    const checked = el.querySelector('crn-clan-switch [aria-checked="true"]');
    expect(checked!.textContent).toContain('Crociata Rossa');
  });
});
