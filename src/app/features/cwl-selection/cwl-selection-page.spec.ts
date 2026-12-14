import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../core/backend/auth.service';
import {
  CwlSelectionGroup,
  CwlSelectionPermissions,
  CwlSelectionPlayer,
  CwlSelectionView,
} from '../../core/backend/backend-api.types';
import { inSelectionGroup, startersFirst } from '../../core/utils/cwl-lineups';
import { CwlSelectionService } from '../../core/backend/cwl-selection.service';
import { DEFAULT_CWL_RULES } from '../../core/utils/cwl-selection-rules';
import { PdfCell, TablePdf } from '../../shared/pdf/table-pdf';
import { TablePdfExporter } from '../../shared/pdf/table-pdf-exporter';
import { provideCocApiTest } from '../../testing/fixtures';
import { CwlSelectionPage } from './cwl-selection-page';
import { cwlLineupPdf } from './cwl-lineup-pdf';

function player(rank: number, status: CwlSelectionPlayer['status']): CwlSelectionPlayer {
  return {
    rank,
    tag: `#P${rank}`,
    name: `Player ${rank}`,
    // '#TEST' is the main clan of the test configuration.
    clanTag: rank === 6 ? '#2RRYUGQYJ' : '#TEST',
    role: rank === 1 ? 'coLeader' : 'member',
    league:
      rank === 7
        ? null
        : { id: 105000030 - rank, name: `League ${rank}`, iconUrl: `https://x.io/l${rank}.png` },
    townHallLevel: status === 'ineligible' ? 15 : 17,
    eligible: status !== 'ineligible' && status !== 'excluded',
    status,
    ineligibleReason: status === 'ineligible' ? 'townHall' : null,
    score: 100 - rank,
    breakdown: {
      cwlCommendations: 25,
      cwlPerformance: 15,
      commendations: 0,
      war: 20,
      heroes: 12,
      townHall: 10,
      league: 4,
      missedAttacks: rank === 2 ? -3 : 0,
      activity: rank === 5 ? -5 : 0,
    },
    war: {
      wars: 3,
      attacksUsed: 5,
      attacksAvailable: 6,
      averageStarsPerAttack: 2.6,
      averageDestruction: 91,
      maxPoints: rank === 3 ? 65 : 40,
    },
    cwl:
      rank === 3
        ? null
        : {
            clanTag: rank === 2 ? '#2JU8RPR2G' : '#2J8JVVCLC',
            allAttacks: rank === 1,
            striker: rank === 1 ? 'gold' : null,
            wars: 7,
            attacks: rank === 2 ? 6 : 7,
            missed: rank === 2 ? 1 : 0,
            averageStarsPerAttack: 2.4,
            averageDestruction: 88,
          },
    heroes: rank === 4 ? null : { levels: 92, equipment: 80 },
    activity: {
      joinedAt: rank === 5 ? '2026-11-10T00:00:00.000Z' : null,
      newcomer: rank === 5,
    },
    exclusion:
      status === 'excluded'
        ? {
            reason: 'Away all month',
            untilRevoked: rank === 1,
            excludedBy: 'boss',
            excludedAt: '2026-11-13T10:00:00.000Z',
          }
        : null,
    squad: status === 'starter' || status === 'reserve' ? 'main' : null,
    squads: status === 'ineligible' ? [] : ['main'],
    forced: null,
    automaticStatus: null,
    automaticSquad: null,
  };
}

const SELECTION: CwlSelectionView = {
  season: '2026-12',
  state: 'open',
  signupStart: '2026-12-01T00:00:00.000Z',
  closedAt: null,
  closedBy: null,
  closedAutomatically: false,
  canReopen: false,
  editableLineups: [],
  seasons: [
    { season: '2026-12', state: 'open' },
    { season: '2026-11', state: 'closed' },
  ],
  generatedAt: '2026-11-14T10:00:00.000Z',
  starters: 15,
  reserves: 3,
  overflow: null,
  rules: {
    ...DEFAULT_CWL_RULES,
    eligibility: { ...DEFAULT_CWL_RULES.eligibility, townHalls: [16, 17] },
  },
  rulesUpdatedAt: null,
  cwlSeason: '2026-10',
  warWindow: { from: '2026-08-16T10:00:00.000Z', days: 90, wars: 20 },
  players: [
    player(1, 'excluded'),
    ...Array.from({ length: 15 }, (_, i) => player(i + 2, 'starter')),
    ...[17, 18, 19].map((rank) => player(rank, 'reserve')),
    player(20, 'bench'),
    player(21, 'ineligible'),
  ],
  permissions: { manage: true, export: true, lineups: ['main'] },
};

/** The ranking as the backend pages it (one page with every player). */
const PLAYERS_PAGE = {
  items: SELECTION.players,
  total: SELECTION.players.length,
  page: 1,
  limit: null,
};

/** `getPlayersTable` as the backend answers: a group's players, a line-up's starters first. */
function groupPages(players: readonly CwlSelectionPlayer[]) {
  return vi.fn((_query: unknown, _season?: string, group?: CwlSelectionGroup) => {
    const rows = group ? players.filter((p) => inSelectionGroup(p, group)) : [...players];
    const items = group && group !== 'out' ? startersFirst(rows) : rows;
    return of({ ...PLAYERS_PAGE, items, total: items.length });
  });
}

/** The row of the player at a rank, whichever table it is in. */
function rowOf(el: HTMLElement, rank: number): HTMLTableRowElement {
  return [...el.querySelectorAll<HTMLTableRowElement>('tr.mat-mdc-row')].find(
    (row) => row.querySelector('td.rank')!.textContent!.trim() === String(rank),
  )!;
}

/** Ranks of the rows of a table of the page (`.group`, in order). */
function ranksIn(table: Element): string[] {
  return [...table.querySelectorAll('tr.mat-mdc-row td.rank')].map((td) => td.textContent!.trim());
}

const CLOSED: CwlSelectionView = {
  ...SELECTION,
  season: '2026-11',
  state: 'closed',
  signupStart: '2026-11-01T00:00:00.000Z',
  closedAt: '2026-11-01T09:12:00.000Z',
  closedBy: 'boss',
  canReopen: true,
};

describe('CwlSelectionPage', () => {
  afterEach(() => vi.useRealTimers());

  /** The actions are shown, as for administrators and the leader of Crociata Nera. */
  async function render() {
    const exporter = { download: vi.fn((_pdf: TablePdf<unknown>) => Promise.resolve()) };
    const service = {
      get: vi.fn((season?: string) => of(season === '2026-11' ? CLOSED : SELECTION)),
      getPlayersTable: groupPages(SELECTION.players),
      exclude: vi.fn(),
      readmit: vi.fn(() => of(undefined)),
      place: vi.fn(() => of({})),
      unplace: vi.fn(() => of(undefined)),
      close: vi.fn(() => of(CLOSED)),
      reopen: vi.fn(() => of(SELECTION)),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideCocApiTest(),
        { provide: CwlSelectionService, useValue: service },
        { provide: TablePdfExporter, useValue: exporter },
      ],
    });
    const fixture = TestBed.createComponent(CwlSelectionPage);
    await fixture.whenStable();
    // The names of the clans of the alliance arrive (`GET /clans`).
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    return { el: fixture.nativeElement as HTMLElement, service, fixture, exporter };
  }

  it('shows the line-up in a table, starters then reserves, and the players out in another', async () => {
    const { el } = await render();
    const [main, out, more] = [...el.querySelectorAll('.group')];
    expect(more).toBeUndefined();
    // The line-up in its clan's colours, every row in sight; the rank stays the common one.
    expect(main.classList).toContain('group--lineup');
    expect(main.classList).toContain('cn-look--black');
    expect(main.textContent).toContain('Crociata Nera · Titolari 15/15 · Riserve 3/3');
    expect(ranksIn(main)).toEqual(Array.from({ length: 18 }, (_, i) => String(i + 2)));
    expect(main.querySelectorAll('tr.row--reserve')).toHaveLength(3);
    expect([...main.querySelectorAll('tr.row--first-reserve')]).toEqual([rowOf(el, 17)]);
    // Out: excluded, bench and ineligible players, with why.
    expect(out.classList).not.toContain('group--lineup');
    expect(out.textContent).toContain('Fuori formazione (3)');
    expect(out.querySelector('th.mat-column-status')!.textContent).toContain('Motivo');
    expect(ranksIn(out)).toEqual(['1', '20', '21']);
    expect(rowOf(el, 1).classList).toContain('row--excluded');
    expect(rowOf(el, 20).textContent).toContain('Idoneo, posti esauriti');
    expect(rowOf(el, 21).classList).toContain('row--ineligible');
  });

  it('asks the backend for each table its group only', async () => {
    const { service } = await render();
    const groups = service.getPlayersTable.mock.calls.map((call) => call[2]);
    expect(groups.sort()).toEqual(['main', 'out']);
  });

  it('labels the status in words, shows the reason of an exclusion and the CWL medals', async () => {
    const { el } = await render();
    const rows = Array.from({ length: 21 }, (_, i) => rowOf(el, i + 1));
    expect(rows[0].querySelector('.mat-column-status crn-tag')!.textContent).toContain('Escluso');
    expect(rows[0].querySelector('.reason')!.textContent).toContain('Away all month');
    expect(rows[1].querySelector('.mat-column-status crn-tag')!.textContent).toContain('Titolare');
    expect(rows[16].querySelector('.mat-column-status crn-tag')!.textContent).toContain('Riserva');
    expect(rows[0].querySelectorAll('crn-commendation-medal')).toHaveLength(2);
    expect(rows[0].textContent).toContain('Co-capo');
  });

  it('shows the last CWL with its clan, attacks missed, penalties, new players and heroes', async () => {
    const { el } = await render();
    const rows = Array.from({ length: 21 }, (_, i) => rowOf(el, i + 1));
    expect(rows[1].querySelector('.cwl-clan')!.textContent).toContain('Crociata Rossa');
    expect(rows[1].querySelector('.missing')!.textContent).toContain('1 saltati');
    expect(rows[1].querySelector('.penalty')!.textContent).toContain('-3');
    // Not in the last CWL: its points move to the regular wars.
    expect(rows[2].textContent).toContain('Non schierato');
    expect(rows[2].querySelector('.war-bonus')!.textContent).toContain('Fino a 65 punti');
    expect(rows[1].querySelector('.war-bonus')).toBeNull();
    expect(rows[4].querySelector('.flags crn-tag')!.textContent).toContain('Nuovo');
    expect(rows[3].textContent).toContain('In attesa');
    expect(rows[0].textContent).toContain('92%');
    // The score explains its parts.
    const score = rows[1].querySelector('.score')!.getAttribute('aria-label');
    expect(score).toContain('Attacchi saltati ultima CWL: -3,0');
    expect(score).toContain('Lega: 4,0 / 5');
    expect(score).toContain('Eroi: 12,0 / 20');
    const segments = rows[1].querySelectorAll<HTMLElement>('.score__bar .meter__fill');
    expect([...segments].map((s) => s.style.background)).toContain('var(--cn-score-league)');
  });

  it('shows the clan of the alliance and the league of each player', async () => {
    const { el } = await render();
    const rows = Array.from({ length: 21 }, (_, i) => rowOf(el, i + 1));
    expect(rows[0].querySelector('.meta')!.textContent).toContain('Crociata Nera');
    expect(rows[5].querySelector('.meta')!.textContent).toContain("Crociata d'Oro");
    const icon = rows[0].querySelector<HTMLImageElement>('.league-icon')!;
    expect(icon.getAttribute('src')).toBe('https://x.io/l1.png');
    expect(icon.alt).toBe('League 1');
    expect(rows[6].querySelector('.league-icon')).toBeNull();
  });

  it('explains the eligible town halls and the data considered', async () => {
    const { el } = await render();
    const facts = el.querySelector('.facts')!.textContent!;
    expect(facts).toContain('TH 17–16');
    expect(facts).toContain('Ultimi 90 giorni, tutti i clan (20 guerre)');
    expect(facts).toContain('Ottobre 2026');
  });

  /** Opens the "Move" menu of the player at a rank and gives its entries. */
  async function moveMenu(el: HTMLElement, fixture: { whenStable(): Promise<unknown> }, rank: number) {
    rowOf(el, rank).querySelector<HTMLButtonElement>('td.actions button.move-action')!.click();
    await fixture.whenStable();
    return [...document.querySelectorAll<HTMLButtonElement>('.mat-mdc-menu-panel button[mat-menu-item]')];
  }

  it('lets only administrators move, exclude and take back players', async () => {
    const { el, service, fixture } = await render();
    // A starter: the reserves, or out.
    const entries = await moveMenu(el, fixture, 2);
    expect(entries.map((b) => b.textContent!.trim())).toEqual(['Riserva in Crociata Nera', 'Escludi']);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    // An excluded player: a place of the line-up, or back in.
    const back = (await moveMenu(el, fixture, 1)).find((b) => b.classList.contains('readmit'))!;
    expect(back.textContent).toContain('Riammetti');
    back.click();
    await fixture.whenStable();
    expect(service.readmit).toHaveBeenCalledWith('#P1');
    // Summary and tables (the line-up and the players out) asked again.
    expect(service.get).toHaveBeenCalledTimes(2);
    expect(service.getPlayersTable).toHaveBeenCalledTimes(4);
  });

  it('forces a player into a place with a reason, marks them and puts them back in the ranking', async () => {
    const { el, service, fixture } = await render();
    // An ineligible player can only be excluded.
    expect((await moveMenu(el, fixture, 21)).map((b) => b.textContent!.trim())).toEqual(['Escludi']);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    // The bench player starts.
    (await moveMenu(el, fixture, 20)).find((b) => b.textContent!.includes('Titolare in Crociata Nera'))!.click();
    await fixture.whenStable();
    const dialog = document.querySelector('crn-exclude-player-dialog')!;
    expect(dialog.textContent).toContain('Sposta Player 20');
    expect(dialog.textContent).toContain('Player 20 sarà titolare in Crociata Nera');
    const reason = dialog.querySelector<HTMLTextAreaElement>('textarea')!;
    reason.value = 'Serve per le basi difficili';
    reason.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    [...dialog.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.includes('Sposta'))!.click();
    await fixture.whenStable();
    expect(service.place).toHaveBeenCalledWith(
      '#P20',
      { squad: 'main', status: 'starter' },
      'Serve per le basi difficili',
      false,
    );

    // As the backend answers: forced, held by #P20 in place of the last starter.
    const forced = {
      squad: 'main' as const,
      status: 'starter' as const,
      reason: 'Serve per le basi difficili',
      untilRevoked: false,
      excludedBy: 'boss',
      excludedAt: '2026-12-01T00:00:00.000Z',
    };
    const players = SELECTION.players.map((p) =>
      p.rank === 20
        ? { ...p, status: 'starter' as const, squad: 'main' as const, forced }
        : p.rank === 16
          ? { ...p, status: 'reserve' as const }
          : p.rank === 19
            ? { ...p, status: 'bench' as const, squad: null }
            : p,
    );
    service.get.mockReturnValue(of({ ...SELECTION, players }));
    service.getPlayersTable.mockImplementation(groupPages(players));
    fixture.componentInstance['reload']();
    await fixture.whenStable();
    const marker = rowOf(el, 20).querySelector('.forced')!;
    expect(marker.textContent).toContain('Spostato a mano');
    expect(rowOf(el, 20).querySelector('.reason')!.textContent).toContain('Serve per le basi difficili');
    const back = (await moveMenu(el, fixture, 20)).find((b) => b.classList.contains('readmit'))!;
    expect(back.textContent).toContain('Rimetti in classifica');
    back.click();
    await fixture.whenStable();
    expect(service.unplace).toHaveBeenCalledWith('#P20');
    expect(service.readmit).not.toHaveBeenCalled();
  });

  it('counts down to the sign-ups of the open selection, which administrators can close', async () => {
    vi.useFakeTimers({ now: new Date('2026-11-22T10:30:00Z'), toFake: ['Date'] });
    const { el } = await render();
    const season = el.querySelector('.season')!;
    expect(season.querySelector('.season__title')!.textContent).toContain(
      'Selezioni aperte · CWL di Dicembre 2026',
    );
    expect(season.textContent).toContain('aprono il 1 dicembre: mancano 8 g 13 h 30 min');
    expect(season.querySelector('.season__action')!.textContent).toContain('Chiudi selezioni');
    // The exclusion until revoked says so.
    expect(rowOf(el, 1).querySelector('.until-revoked')!.textContent).toContain('Fino a revoca');
  });

  it('shows a closed selection frozen, without exclusions, and lets administrators reopen it', async () => {
    const { el, service, fixture } = await render();
    // The selector lists the seasons.
    el.querySelector<HTMLElement>(
      'crn-select .mat-mdc-select-trigger, crn-select mat-select',
    )!.click();
    await fixture.whenStable();
    const options = [...document.querySelectorAll<HTMLElement>('mat-option')];
    expect(options.map((o) => o.textContent!.trim())).toEqual([
      'Dicembre 2026 · aperta',
      'Novembre 2026 · chiusa',
    ]);
    options[1].click();
    await fixture.whenStable();
    expect(service.get).toHaveBeenLastCalledWith('2026-11');
    expect(service.getPlayersTable).toHaveBeenCalledWith(expect.anything(), '2026-11', 'main');
    const season = el.querySelector('.season')!;
    expect(season.classList).toContain('season--closed');
    expect(season.textContent).toContain('Chiuse il');
    expect(season.textContent).toContain('da boss');
    expect(season.querySelector('.season__action')!.textContent).toContain('Riapri');
    // The size of a closed line-up no longer changes.
    expect(el.querySelector('.size-switch')).toBeNull();
    expect(el.querySelector('td.actions')).toBeNull();
  });

  it('marks the players a closed selection moved by hand', async () => {
    const moved = { ...player(20, 'starter'), automaticStatus: 'bench' as const };
    const { el, service, fixture } = await render();
    service.get.mockReturnValue(of({ ...CLOSED, players: [moved] }));
    service.getPlayersTable.mockReturnValue(of({ ...PLAYERS_PAGE, items: [moved], total: 1 }));
    el.querySelector<HTMLElement>(
      'crn-select .mat-mdc-select-trigger, crn-select mat-select',
    )!.click();
    await fixture.whenStable();
    document.querySelectorAll<HTMLElement>('mat-option')[1].click();
    await fixture.whenStable();
    expect(el.querySelector('.season__moved')!.textContent).toContain('giocatori spostati: 1');
    expect(el.querySelector('td .moved')!.textContent).toContain('A mano');
  });

  it("opens the player's profile from the name, not from the row", async () => {
    const { el } = await render();
    const row = rowOf(el, 2);
    expect(row.classList).not.toContain('cn-row-link');
    const link = row.querySelector<HTMLAnchorElement>('crn-player-cell a')!;
    expect(link.getAttribute('href')).toBe('/players/%23P2');
  });

  it('says the size of the line-up and sends administrators to the settings to change it', async () => {
    const { el, service, fixture } = await render();
    expect(el.textContent).toContain('scegliere la formazione della Lega: 15 titolari e 3 riserve');
    expect(el.querySelector('a[href="/cwl-selection/settings"]')!.textContent).toContain(
      'Impostazioni',
    );
    expect(el.querySelector('.size-switch')).toBeNull();

    service.get.mockReturnValue(of({ ...SELECTION, starters: 30, reserves: 0 }));
    fixture.componentInstance['reload']();
    await fixture.whenStable();
    expect(el.textContent).toContain('30 titolari, nessuna riserva');
    expect(el.querySelector('.group')!.textContent).toContain('Titolari 15/30');
  });

  it("shows both line-ups, who must move, and lets the overflow clan's leader pick its own", async () => {
    const RED = '#2JU8RPR2G';
    const players = CLOSED.players.map((p) => ({ ...p, squads: p.squads.length ? ['main', 'overflow'] : [] }) as CwlSelectionPlayer);
    // #P17 (a main reserve) ranks above the last starter of the overflow clan, #P20, who is in Nera now.
    players[19] = { ...players[19]!, status: 'starter', squad: 'overflow' };
    const twoLineups: CwlSelectionView = {
      ...CLOSED,
      overflow: { clanTag: RED, starters: 15, reserves: 3 },
      rules: { ...CLOSED.rules, overflow: { ...CLOSED.rules.overflow, enabled: true } },
      players,
      editableLineups: ['main', 'overflow'],
      permissions: { manage: false, export: false, lineups: ['overflow'] },
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideCocApiTest(),
        {
          provide: CwlSelectionService,
          useValue: {
            get: () => of(twoLineups),
            getPlayersTable: groupPages(players),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(CwlSelectionPage);
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const row = (tag: string) =>
      [...el.querySelectorAll<HTMLTableRowElement>('tr.mat-mdc-row')].find((r) => r.textContent!.includes(`Player ${tag.slice(2)} `) || r.querySelector(`[href*="${encodeURIComponent(tag)}"]`))!;
    // A table per line-up in its clan's colours, then the players out.
    const [main, overflow, out] = [...el.querySelectorAll('.group')];
    expect(main.classList).toContain('cn-look--black');
    expect(overflow.classList).toContain('cn-look--red');
    expect(overflow.textContent).toContain('Crociata Rossa · Titolari 1/15 · Riserve 0/3');
    expect(ranksIn(overflow)).toEqual(['20']);
    expect(ranksIn(out)).toEqual(['1', '21']);
    // The table says the clan: the place only, starters filled, reserves dashed.
    const starter = row('#P20').querySelector('.mat-column-status crn-tag')!;
    expect(starter.classList).toContain('tag--solid');
    expect(row('#P20').querySelector('crn-clan-tag')).toBeNull();
    expect(row('#P17').querySelector('.mat-column-status crn-tag')!.classList).toContain('tag-reserve');
    expect(row('#P20').textContent).toContain('Da spostare in Crociata Rossa');
    expect(row('#P17').textContent).toContain('Sarebbe titolare in Crociata Rossa');
    // The overflow clan's leader picks its line-up only: no reopening.
    const actions = [...el.querySelectorAll<HTMLButtonElement>('.season__action')].map((b) => b.textContent!.trim());
    expect(actions).toEqual(['Formazione Crociata Rossa']);
  });

  /** The page as a member who may do no more than `permissions` (read from the backend). */
  async function renderWith(permissions: CwlSelectionPermissions) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideCocApiTest({ useMockApi: false }),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: CwlSelectionService,
          useValue: {
            get: () => of({ ...SELECTION, permissions }),
            getPlayersTable: groupPages(SELECTION.players),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(CwlSelectionPage);
    await fixture.whenStable();
    return { el: fixture.nativeElement as HTMLElement, fixture };
  }

  it('shows the ranking read-only to the members: no exclusions, closing, download nor share', async () => {
    const { el } = await renderWith({ manage: false, export: false, lineups: [] });
    expect(el.querySelector('tr.mat-mdc-row')).not.toBeNull();
    expect(el.querySelector('td.actions')).toBeNull();
    expect(el.querySelector('.season__action')).toBeNull();
    expect(el.querySelector('.size-switch')).toBeNull();
    expect(el.querySelector('crn-pdf-button')).toBeNull();
  });

  it('lets leaders and co-leaders download and share the line-up, not change it', async () => {
    const { el } = await renderWith({ manage: false, export: true, lineups: [] });
    expect(el.querySelector('crn-pdf-button')).not.toBeNull();
    expect(el.querySelector('td.actions')).toBeNull();
    expect(el.querySelector('.season__action')).toBeNull();
  });

  it("marks the signed-in user's own accounts with a tag, without highlighting their rows", async () => {
    const { el, fixture } = await renderWith({ manage: false, export: false, lineups: [] });
    TestBed.inject(AuthService).restoreSession();
    TestBed.inject(HttpTestingController)
      .expectOne('/api/v1/auth/refresh')
      .flush({
        result: {
          accessToken: 't',
          accessTokenExpiresAt: '',
          user: {
            username: 'b',
            players: [
              { tag: '#P3', verified: true },
              { tag: '#P20', verified: true },
              // Old unverified link: not the user's.
              { tag: '#P4', verified: false },
            ],
          },
        },
        messages: [],
        status: { code: 200, name: 'HTTP_STATUS.OK' },
      });
    await fixture.whenStable();
    const mine = [...el.querySelectorAll('tr.mat-mdc-row')]
      .filter((row) => row.querySelector('crn-player-cell crn-tag')?.textContent?.includes('Tu'))
      .map((row) => row.querySelector('td.rank')!.textContent!.trim());
    expect(mine).toEqual(['3', '20']);
    // The rows keep the colours of their table: no highlight of the user's own.
    expect(el.querySelector('tr.cn-row-me')).toBeNull();
  });

  it('downloads the 15 starters, the 3 reserves on page 2 and the rules on page 3 as a PDF', async () => {
    const { el, fixture, exporter } = await render();
    // "Download" opens its menu: the PDF.
    el.querySelector<HTMLButtonElement>('crn-pdf-button button.download')!.click();
    await fixture.whenStable();
    document.querySelector<HTMLButtonElement>('.download-pdf')!.click();
    await fixture.whenStable();
    const pdf = exporter.download.mock.calls[0][0] as TablePdf<CwlSelectionPlayer>;
    // Named after the month of the CWL of the selection.
    expect(pdf.fileName).toBe('selezioni-cwl-crociata-nera-dicembre');
    expect(pdf.title).toBe('Formazione CWL');
    const [starters, reserves] = pdf.groups;
    expect(starters).toMatchObject({
      title: 'Titolari: 15/15',
      accent: 'starter',
      pageTitle: 'Formazione CWL - Titolari',
    });
    expect(starters.pageBreakBefore).toBeFalsy();
    expect(starters.rows.map((p) => p.rank)).toEqual(Array.from({ length: 15 }, (_, i) => i + 2));
    expect(reserves).toMatchObject({
      title: 'Riserve: 3/3',
      accent: 'reserve',
      pageBreakBefore: true,
      pageTitle: 'Formazione CWL - Riserve',
    });
    expect(reserves.rows.map((p) => p.rank)).toEqual([17, 18, 19]);
    expect(pdf.notes).toMatchObject({
      title: 'Come si calcola la classifica',
      pageBreakBefore: true,
      pageTitle: 'Formazione CWL - Classifica',
    });
    // The rules of the selection: the original ones have no other commendations.
    // The rules of the selection, part by part: the original ones have no other commendations.
    expect(pdf.notes!.sections!.map((s) => s.title)).toEqual([
      'Chi è idoneo',
      'Ultima CWL (fino a 25 punti)',
      'Guerre normali (fino a 40 punti)',
      'Qualità di un attacco',
      'Eroi (fino a 20 punti)',
      'Municipio',
      'Lega (fino a 5 punti)',
      'Penalità',
      'Esclusioni',
      'A parità di punteggio',
      'Squadra',
    ]);
    expect(pdf.notes!.sections![0].items[0]).toBe('Municipio TH 17–16');
    // Position, league and town hall first; excluded, bench and ineligible players are left out.
    const [position, league, townHall, name, score, cwl] = pdf.columns;
    expect(townHall.cell(starters.rows[0])).toEqual({
      image: 'game/town-halls/th-17.webp',
      size: 20,
      fallback: '17',
    });
    expect(league.cell(starters.rows[0])).toMatchObject({
      image: 'game/league-tiers/105000028.webp',
    });
    expect(league.cell(starters.rows[5])).toMatchObject({ image: null, fallback: '—' });
    expect(position.cell(reserves.rows[0])).toBe(16);
    expect(name.cell(starters.rows[4])).toEqual({
      text: 'Player 6',
      emphasis: 'strong',
      note: "Crociata d'Oro · Recluta",
    });
    expect((score.cell(starters.rows[0]) as PdfCell).text).toBe('98,0');
    expect(cwl.cell(starters.rows[1])).toEqual({ text: 'Non schierato', emphasis: 'muted' });
    expect(pdf.facts!.map((f) => f.value)).toContain('Ottobre 2026');
  });
});

describe('cwlLineupPdf', () => {
  it('leaves out the page of the reserves of a line-up picked by hand without any', () => {
    const players = SELECTION.players.map((p) =>
      p.status === 'reserve'
        ? { ...p, status: 'bench' as const, automaticStatus: 'reserve' as const }
        : p,
    );
    const pdf = cwlLineupPdf(
      { ...CLOSED, players, reserves: 0 },
      {
        t: (key) => key,
        locale: 'it-IT',
        clanName: (tag) => tag,
        mainClan: 'Crociata Nera',
        roleKey: () => null,
        cwlSeason: null,
      },
    );
    expect(pdf.subtitle).toBe('cwlSelection.pdf.subtitleNoReserves');
    expect(pdf.groups.map((g) => g.accent)).toEqual(['starter']);
  });
});
