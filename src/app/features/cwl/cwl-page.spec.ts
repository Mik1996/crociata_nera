import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { map } from 'rxjs';
import { CocApiService } from '../../core/api/coc-api';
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

  it('honours the league of the season: trophy, translated name, place and champions', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideCocApiTest()] });
    const fixture = TestBed.createComponent(CwlPage);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    // The demo's main clan is in Master League I now: the latest season was played there.
    expect(el.querySelector('.hero__name')!.textContent).toContain('Lega Master I');
    expect(el.querySelector('.altar__image')!.getAttribute('src')).toBe('game/war-leagues/master-1.webp');
    expect(el.querySelector('.fact--rank')!.textContent).toMatch(/\d+°\s*su 8/);
    // Same league after it: confirmed.
    expect(el.querySelector('.outcome--stayed')!.textContent).toContain('Confermati in Lega Master I');
    expect(el.querySelectorAll('.podium .champion')).toHaveLength(3);
  });

  it('shows neither altar nor trophy when the league of the season was not recorded', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideCocApiTest()] });
    const api = TestBed.inject(CocApiService);
    const getSeason = api.getCwlSeason.bind(api);
    vi.spyOn(api, 'getCwlSeason').mockImplementation((season, clanTag) =>
      getSeason(season, clanTag).pipe(map((s) => s && { ...s, league: null })),
    );
    const fixture = TestBed.createComponent(CwlPage);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.hero--plain')).not.toBeNull();
    expect(el.querySelector('.altar, crn-altar-3d')).toBeNull();
    expect(el.querySelector('.hero__name')!.textContent).toContain('Lega non registrata');
    expect(el.querySelector('.outcome')).toBeNull();
  });

  it('tells a promotion from the league of the season after it', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideCocApiTest()] });
    const fixture = TestBed.createComponent(CwlPage);
    const page = fixture.componentInstance as unknown as { seasonList: () => { season: string }[] };
    await fixture.whenStable();
    fixture.componentRef.setInput('season', page.seasonList()[1].season);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.hero__name')!.textContent).toContain('Lega Master II');
    expect(el.querySelector('.outcome--promoted')!.textContent).toContain('Promossi in Lega Master I');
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
