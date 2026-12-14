import { CwlSelectionPlayer, CwlSquad } from '../backend/backend-api.types';
import {
  applyLineups,
  assignLineups,
  CwlLineupPlan,
  incompleteLineups,
  lineupOf,
} from './cwl-lineups';

/** A ranked player eligible for the given line-ups (none: ineligible). */
function player(tag: string, squads: CwlSquad[]): CwlSelectionPlayer {
  return {
    tag,
    status: squads.length ? 'bench' : 'ineligible',
    squad: null,
    squads,
    forced: null,
    automaticStatus: null,
    automaticSquad: null,
  } as unknown as CwlSelectionPlayer;
}

/** 4 eligible for both (#A…), 4 for the overflow one only (#B…), one ineligible: best first. */
const PLAYERS = [
  ...['#A1', '#A2', '#A3', '#A4'].map((tag) => player(tag, ['main', 'overflow'])),
  ...['#B1', '#B2', '#B3', '#B4'].map((tag) => player(tag, ['overflow'])),
  player('#LOW', []),
];
const PLAN: CwlLineupPlan = {
  main: { starters: 2, reserves: 1 },
  overflow: { starters: 3, reserves: 1 },
  priority: 'mainReserves',
};

describe('CWL line-ups', () => {
  it('fills the main line-up first, then the overflow one with the players left', () => {
    const rows = assignLineups(PLAYERS, PLAN)!;
    expect(lineupOf(rows, 'main')).toEqual({ starters: ['#A1', '#A2'], reserves: ['#A3'] });
    expect(lineupOf(rows, 'overflow')).toEqual({ starters: ['#A4', '#B1', '#B2'], reserves: ['#B3'] });
    expect(rows.find((p) => p.tag === '#B4')).toMatchObject({ status: 'bench', squad: null });
    expect(rows.find((p) => p.tag === '#LOW')).toMatchObject({ status: 'ineligible' });
  });

  it('puts the overflow starters before the main reserves when the plan says so', () => {
    const rows = assignLineups(PLAYERS, { ...PLAN, priority: 'overflowStarters' })!;
    expect(lineupOf(rows, 'overflow').starters).toEqual(['#A3', '#A4', '#B1']);
    expect(lineupOf(rows, 'main').reserves).toEqual([]);
  });

  it('gives forced players their place first, as many as it has, as the backend', () => {
    const force = (squad: CwlSquad, status: 'starter' | 'reserve') => ({ squad, status }) as CwlSelectionPlayer['forced'];
    const forced = PLAYERS.map((p) =>
      p.tag === '#B4'
        ? { ...p, forced: force('main', 'starter') }
        : p.tag === '#A1'
          ? { ...p, forced: force('overflow', 'reserve') }
          : // The only overflow reserve is taken: the ranking places #B3 as it would.
            p.tag === '#B3'
            ? { ...p, forced: force('overflow', 'reserve') }
            : p,
    );
    const rows = assignLineups(forced, PLAN)!;
    expect(lineupOf(rows, 'main')).toEqual({ starters: ['#A2', '#B4'], reserves: ['#A3'] });
    expect(lineupOf(rows, 'overflow')).toEqual({ starters: ['#A4', '#B1', '#B2'], reserves: ['#A1'] });
    expect(rows.find((p) => p.tag === '#B3')).toMatchObject({ status: 'bench' });
    // A line-up picked by hand ignores them.
    const manual = assignLineups(forced, PLAN, { main: { starters: ['#A1', '#A2'], reserves: [] } })!;
    expect(lineupOf(manual, 'main')).toEqual({ starters: ['#A1', '#A2'], reserves: [] });
  });

  it('keeps a line-up picked by hand and fills the other, remembering the ranking places', () => {
    const ranked = assignLineups(PLAYERS, PLAN)!;
    const moved = applyLineups(ranked, PLAN, { main: { starters: ['#A1', '#A4'], reserves: [] } })!;
    expect(moved.find((p) => p.tag === '#A4')).toMatchObject({
      status: 'starter',
      squad: 'main',
      automaticStatus: 'starter',
      automaticSquad: 'overflow',
    });
    expect(lineupOf(moved, 'overflow').starters).toEqual(['#A2', '#A3', '#B1']);
    // By hand a player of the overflow town halls may start for the main clan too.
    expect(
      lineupOf(assignLineups(ranked, PLAN, { main: { starters: ['#A1', '#B1'], reserves: [] } })!, 'main'),
    ).toEqual({ starters: ['#A1', '#B1'], reserves: [] });
    // Not valid: too few starters while others are left out.
    const mainOnly = { ...PLAN, overflow: null };
    expect(assignLineups(ranked, mainOnly, { main: { starters: ['#A1'], reserves: [] } })).toBeNull();
    expect(assignLineups(ranked, { ...PLAN, overflow: null }, { overflow: lineupOf(ranked, 'overflow') })).toBeNull();
  });

  it('never takes fewer starters by hand, and tells which line-ups the ranking leaves short', () => {
    // 6 overflow starters wanted, 5 left once the main line-up is filled from the ranking.
    const plan = { ...PLAN, overflow: { starters: 6, reserves: 1 } };
    const rows = assignLineups(PLAYERS, plan)!;
    expect(incompleteLineups(rows, plan)).toEqual(['overflow']);
    expect(incompleteLineups(assignLineups(PLAYERS, PLAN)!, PLAN)).toEqual([]);
    const all = ['#A4', '#B1', '#B2', '#B3', '#B4'];
    expect(assignLineups(PLAYERS, plan, { overflow: { starters: all, reserves: [] } })).toBeNull();
  });
});
