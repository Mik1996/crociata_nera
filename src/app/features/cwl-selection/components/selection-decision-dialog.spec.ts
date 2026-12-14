import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';
import { CwlSelectionPlayer } from '../../../core/backend/backend-api.types';
import { CwlSelectionService } from '../../../core/backend/cwl-selection.service';
import { provideCocApiTest } from '../../../testing/fixtures';
import { Place, SelectionDecisionData, SelectionDecisionDialog } from './selection-decision-dialog';

/** A ranked player, as far as the dialog reads it. */
function player(rank: number, status: CwlSelectionPlayer['status']): CwlSelectionPlayer {
  return {
    rank,
    tag: `#P${rank}`,
    name: `Player ${rank}`,
    clanTag: '#TEST',
    townHallLevel: 17,
    status,
    squad: status === 'starter' || status === 'reserve' ? 'main' : null,
    squads: status === 'ineligible' ? [] : ['main'],
    score: 100 - rank,
  } as CwlSelectionPlayer;
}

/** 15 starters, 3 reserves, 2 out, an excluded and an ineligible player (not shown). */
const PLAYERS = [
  player(1, 'excluded'),
  ...Array.from({ length: 15 }, (_, i) => player(i + 2, 'starter')),
  ...[17, 18, 19].map((rank) => player(rank, 'reserve')),
  player(20, 'bench'),
  player(21, 'bench'),
  player(22, 'ineligible'),
];

/** The dialog on screen, with its board read and driven as the user would. */
function harness(fixture: { nativeElement: HTMLElement; componentInstance: SelectionDecisionDialog }) {
  const el = fixture.nativeElement;
  const lane = (id: string) => el.querySelector<HTMLElement>(`#lane-${id}`)!;
  return {
    el,
    /** Names of the players in a column (`main-starter`, `overflow-reserve`, `bench`…), in order. */
    names: (id: string) =>
      [...lane(id).querySelectorAll('.card__name')].map((n) => n.textContent!.trim()),
    lane,
    /** Moves a player as a drop on a column (or its "⋮" menu) does. */
    move: (tag: string, place: Place) => fixture.componentInstance['pick'](tag, place),
    confirm: () => el.querySelector<HTMLButtonElement>('button[type="submit"]')!,
    reason: () => el.querySelector('.disabled-reason'),
  };
}

describe('SelectionDecisionDialog', () => {
  function render(
    action: SelectionDecisionData['action'],
    service: Partial<CwlSelectionService>,
    players?: CwlSelectionPlayer[],
    starters = 15,
  ) {
    const close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideCocApiTest(),
        {
          provide: MAT_DIALOG_DATA,
          useValue: { season: '2026-12', label: 'Dicembre 2026', action, players, starters },
        },
        { provide: MatDialogRef, useValue: { close } },
        { provide: CwlSelectionService, useValue: service },
      ],
    });
    const fixture = TestBed.createComponent(SelectionDecisionDialog);
    fixture.detectChanges();
    return { fixture, close, ...harness(fixture) };
  }

  it('closes the selection and returns it', () => {
    const selection = { season: '2026-12', state: 'closed' };
    const closeSelection = vi.fn(() => of(selection));
    const { close, el, confirm } = render('close', { close: closeSelection } as never);
    expect(el.textContent).toContain('Dicembre 2026');
    confirm().click();
    expect(closeSelection).toHaveBeenCalledWith('2026-12', {});
    expect(close).toHaveBeenCalledWith(selection);
  });

  it('shows the line-up as columns to drag the players between before closing', async () => {
    const selection = { season: '2026-12', state: 'closed' };
    const closeSelection = vi.fn(() => of(selection));
    const { fixture, close, el, names, lane, move, confirm, reason } = render(
      'close',
      { close: closeSelection } as never,
      PLAYERS,
    );
    // Starters, reserves and the players left out; neither the excluded nor the ineligible player.
    expect(names('main-starter')).toHaveLength(15);
    expect(names('main-starter')[0]).toBe('Player 2');
    expect(names('main-reserve')).toEqual(['Player 17', 'Player 18', 'Player 19']);
    expect(names('bench')).toEqual(['Player 20', 'Player 21']);
    expect(lane('main-starter').closest('.lane')!.querySelector('.lane__count')!.textContent).toContain(
      '15/15',
    );
    const reset = el.querySelector<HTMLButtonElement>('.editor__reset')!;
    expect(reset.disabled).toBe(true);

    // Two players out become starters: 17 starters, closing waits and says why.
    move('#P20', 'main:starter');
    move('#P21', 'main:starter');
    await fixture.whenStable();
    expect(names('main-starter')).toContain('Player 20');
    expect(lane('main-starter').textContent).toContain('era: Fuori');
    expect(el.textContent).toContain('2 di troppo');
    expect(confirm().disabled).toBe(true);
    expect(reason()!.textContent).toContain(': 17 titolari su 15.');

    // Two starters become reserves and a reserve goes out: 15 starters, it can be closed.
    move('#P15', 'main:reserve');
    move('#P16', 'main:reserve');
    move('#P17', 'bench');
    await fixture.whenStable();
    expect(reason()).toBeNull();
    expect(confirm().disabled).toBe(false);
    expect(reset.disabled).toBe(false);
    confirm().click();
    expect(closeSelection).toHaveBeenCalledWith('2026-12', {
      main: {
        starters: [...PLAYERS.slice(1, 14).map((p) => p.tag), '#P20', '#P21'],
        reserves: ['#P15', '#P16', '#P18', '#P19'],
      },
    });
    expect(close).toHaveBeenCalledWith(selection);
  });

  it('never closes a line-up without all its starters, and says when too few are eligible', async () => {
    const closeSelection = vi.fn(() => of({}));
    // A line-up of 30: 20 eligible players only.
    const { fixture, el, confirm, reason } = render(
      'close',
      { close: closeSelection } as never,
      PLAYERS,
      30,
    );
    await fixture.whenStable();
    expect(confirm().disabled).toBe(true);
    expect(reason()!.textContent).toContain(': 15 titolari su 30.');
    expect(el.textContent).toContain('mancano 15');
    expect(el.querySelector('.editor__short')!.textContent).toContain('servono 30 titolari, ce ne sono 20');
    confirm().click();
    expect(closeSelection).not.toHaveBeenCalled();
  });

  it('closes without reserves too', async () => {
    const closeSelection = vi.fn(() => of({}));
    const { fixture, names, move, confirm } = render(
      'close',
      { close: closeSelection } as never,
      PLAYERS,
    );
    for (const tag of ['#P17', '#P18', '#P19']) move(tag, 'bench');
    await fixture.whenStable();
    expect(names('main-reserve')).toEqual([]);
    confirm().click();
    expect(closeSelection).toHaveBeenCalledWith('2026-12', {
      main: { starters: PLAYERS.slice(1, 16).map((p) => p.tag), reserves: [] },
    });
  });

  it('goes back to the ranking line-up', async () => {
    const closeSelection = vi.fn(() => of({}));
    const { fixture, el, move, confirm, reason } = render(
      'close',
      { close: closeSelection } as never,
      PLAYERS,
    );
    move('#P4', 'bench');
    await fixture.whenStable();
    expect(reason()).not.toBeNull();
    el.querySelector<HTMLButtonElement>('.editor__reset')!.click();
    await fixture.whenStable();
    expect(reason()).toBeNull();
    confirm().click();
    expect(closeSelection).toHaveBeenCalledWith('2026-12', {});
  });

  describe('with the overflow clan', () => {
    const RED = '#2JU8RPR2G';
    const both = ['main', 'overflow'] as const;
    function ranked(
      tag: string,
      status: CwlSelectionPlayer['status'],
      squad: 'main' | 'overflow' | null,
      squads: readonly ('main' | 'overflow')[],
    ) {
      return { ...player(0, status), tag, name: tag, squad, squads: [...squads] } as CwlSelectionPlayer;
    }
    const TWO = [
      ranked('#M1', 'starter', 'main', both),
      ranked('#M2', 'starter', 'main', both),
      ranked('#M3', 'reserve', 'main', both),
      ranked('#O1', 'starter', 'overflow', both),
      ranked('#O2', 'starter', 'overflow', ['overflow']),
      ranked('#O3', 'bench', null, ['overflow']),
    ];

    function renderTwo(data: Partial<SelectionDecisionData>, service: Partial<CwlSelectionService>) {
      const close = vi.fn();
      TestBed.configureTestingModule({
        providers: [
          provideCocApiTest(),
          {
            provide: MAT_DIALOG_DATA,
            useValue: {
              season: '2026-12',
              label: 'Dicembre 2026',
              players: TWO,
              starters: 2,
              overflow: { clanTag: RED, starters: 2 },
              ...data,
            },
          },
          { provide: MatDialogRef, useValue: { close } },
          { provide: CwlSelectionService, useValue: service },
        ],
      });
      const fixture = TestBed.createComponent(SelectionDecisionDialog);
      fixture.detectChanges();
      return { fixture, close, component: fixture.componentInstance, ...harness(fixture) };
    }

    it('moves any player to either line-up, as a starter or a reserve, whatever its town halls', async () => {
      const closeSelection = vi.fn(() => of({}));
      const { fixture, component, el, names, move, confirm, reason } = renderTwo(
        { action: 'close' },
        { close: closeSelection } as never,
      );
      // A column of starters and one of reserves for each clan, in its colours, then the players out.
      expect([...el.querySelectorAll('.lane__list')].map((l) => l.id)).toEqual([
        'lane-main-starter',
        'lane-main-reserve',
        'lane-overflow-starter',
        'lane-overflow-reserve',
        'lane-bench',
      ]);
      // The clans of the alliance arrive after the first render.
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
      expect(el.querySelectorAll('.squad')[1]!.classList).toContain('cn-look--red');
      expect(names('overflow-starter')).toEqual(['#O1', '#O2']);
      // #O2 (of the overflow clan's town halls only) may go anywhere: its menu lists every other column.
      expect(component['movesOf'](TWO[4]!)).toEqual([
        'main:starter',
        'main:reserve',
        'overflow:reserve',
        'bench',
      ]);
      // #O2 starts for the main clan: 3 starters there, 1 in the overflow clan.
      move('#O2', 'main:starter');
      await fixture.whenStable();
      expect(reason()!.textContent).toMatch(/: 3 titolari su 2\..*: 1 titolari su 2\./);
      // A main reserve starts for the overflow clan, a main starter goes to its reserves: both complete.
      move('#M3', 'overflow:starter');
      move('#M2', 'overflow:reserve');
      await fixture.whenStable();
      expect(reason()).toBeNull();
      confirm().click();
      expect(closeSelection).toHaveBeenCalledWith('2026-12', {
        main: { starters: ['#M1', '#O2'], reserves: [] },
        overflow: { starters: ['#M3', '#O1'], reserves: ['#M2'] },
      });
    });

    it('sends only the line-up changed, the other filled by the backend', async () => {
      const closeSelection = vi.fn(() => of({}));
      const { fixture, move, confirm } = renderTwo(
        { action: 'close' },
        { close: closeSelection } as never,
      );
      // The main reserve goes out: only the main line-up changed.
      move('#M3', 'bench');
      await fixture.whenStable();
      confirm().click();
      expect(closeSelection).toHaveBeenCalledWith('2026-12', {
        main: { starters: ['#M1', '#M2'], reserves: [] },
      });
    });

    it("picks again the overflow clan's line-up only, with the players free to join it", async () => {
      const selection = { season: '2026-12', state: 'closed' };
      const updateLineup = vi.fn(() => of(selection));
      const { fixture, el, close, names, move, confirm } = renderTwo(
        { action: 'lineup', squad: 'overflow' },
        { updateLineup } as never,
      );
      expect([...el.querySelectorAll('.card__name')].map((n) => n.textContent!.trim())).toEqual([
        '#O1',
        '#O2',
        '#O3',
      ]);
      expect(names('bench')).toEqual(['#O3']);
      // Nothing changed yet.
      expect(confirm().disabled).toBe(true);
      move('#O3', 'overflow:starter');
      move('#O2', 'bench');
      await fixture.whenStable();
      expect(confirm().disabled).toBe(false);
      confirm().click();
      expect(updateLineup).toHaveBeenCalledWith('2026-12', 'overflow', {
        starters: ['#O1', '#O3'],
        reserves: [],
      });
      expect(close).toHaveBeenCalledWith(selection);
    });
  });

  it('opens it again, and shows the errors of the backend', async () => {
    const error = new HttpErrorResponse({
      status: 409,
      error: { result: null, messages: [{ key: 'ERROR.CWL_SELECTION_CANNOT_REOPEN' }] },
    });
    const reopen = vi.fn(() => throwError(() => error));
    const { fixture, close, el, confirm } = render('reopen', { reopen } as never);
    confirm().click();
    await fixture.whenStable();
    expect(reopen).toHaveBeenCalledWith('2026-12');
    expect(el.querySelector('[role="alert"]')).not.toBeNull();
    expect(close).not.toHaveBeenCalled();
  });
});
