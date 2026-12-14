import {
  CwlLineup,
  CwlLineups,
  CwlOverflowPriority,
  CwlRanking,
  CwlSelectionPlayer,
  CwlSelectionGroup,
  CwlSelectionRules,
  CwlSquad,
} from '../backend/backend-api.types';

/**
 * The line-ups of a CWL selection on the browser side: the demo ranking (`MockCwlSelectionService`)
 * and the preview of the closing dialog fill them as the backend does (`assignLineups` of
 * `cwl-selection.rules.ts`): main starters, then main reserves and overflow starters in the order of
 * the rules' priority, then overflow reserves, each from the best players not picked yet among those
 * eligible for that line-up. A player is in one line-up at most.
 */

/** How many slots each line-up has, and which is filled first after the main clan's starters. */
export interface CwlLineupPlan {
  main: { starters: number; reserves: number };
  /** `null`: no overflow line-up. */
  overflow: { starters: number; reserves: number } | null;
  priority: CwlOverflowPriority;
}

/** The line-ups of a ranking as they are (closed: maybe picked by hand). */
export function rankingPlan(ranking: Pick<CwlRanking, 'starters' | 'reserves' | 'overflow' | 'rules'>): CwlLineupPlan {
  return {
    main: { starters: ranking.starters, reserves: ranking.reserves },
    overflow: ranking.overflow
      ? { starters: ranking.overflow.starters, reserves: ranking.overflow.reserves }
      : null,
    priority: ranking.rules.overflow.priority,
  };
}

/** Line-ups whose town halls include a player's (the other conditions aside). */
export function townHallSquads(
  townHallLevel: number | null,
  rules: CwlSelectionRules,
  overflow: boolean,
): CwlSquad[] {
  if (townHallLevel === null) return [];
  const squads: CwlSquad[] = [];
  if (rules.eligibility.townHalls.includes(townHallLevel)) squads.push('main');
  if (overflow && rules.overflow.townHalls.includes(townHallLevel)) squads.push('overflow');
  return squads;
}

const SLOT_STATUSES: readonly string[] = ['starter', 'reserve', 'bench'];

/** A player that takes or may take a slot (not excluded, not ineligible). */
export function takesSlot(player: Pick<CwlSelectionPlayer, 'status'>): boolean {
  return SLOT_STATUSES.includes(player.status);
}

/**
 * Fills the line-ups of ranked players (best first); the line-ups in `manual` take their players
 * (as many starters as the plan says), the others first their forced players (`forced`, as many as
 * the place has), then the best of the ranking. `null` when a line-up picked by hand is not valid
 * (same checks as the backend).
 */
export function assignLineups(
  players: CwlSelectionPlayer[],
  plan: CwlLineupPlan,
  manual: CwlLineups = {},
): CwlSelectionPlayer[] | null {
  const byTag = new Map(players.map((p) => [p.tag, p]));
  const taken = new Map<string, { squad: CwlSquad; status: 'starter' | 'reserve' }>();
  for (const [squad, lineup] of Object.entries(manual) as [CwlSquad, CwlLineup][]) {
    const slots = plan[squad];
    if (!slots || lineup.starters.length !== slots.starters) return null;
    for (const [tags, status] of [
      [lineup.starters, 'starter'],
      [lineup.reserves, 'reserve'],
    ] as const) {
      for (const tag of tags) {
        const player = byTag.get(tag);
        // By hand any line-up, whatever the player's town halls (as the backend).
        if (taken.has(tag) || !player || !takesSlot(player)) {
          return null;
        }
        taken.set(tag, { squad, status });
      }
    }
  }
  // Forced places, before the ranking's own filling (a line-up picked by hand ignores them).
  const used = new Map<string, number>();
  const room = (squad: CwlSquad, status: 'starter' | 'reserve') => {
    const slots = plan[squad];
    const most = !slots ? 0 : status === 'starter' ? slots.starters : slots.reserves;
    return most - (used.get(`${squad}:${status}`) ?? 0);
  };
  for (const player of players) {
    const forced = player.forced;
    if (!forced || taken.has(player.tag) || manual[forced.squad] || !takesSlot(player)) continue;
    if (room(forced.squad, forced.status) <= 0) continue;
    const key = `${forced.squad}:${forced.status}`;
    used.set(key, (used.get(key) ?? 0) + 1);
    taken.set(player.tag, { squad: forced.squad, status: forced.status });
  }
  type Phase = [CwlSquad, 'starter' | 'reserve'];
  const middle: Phase[] = [
    ['main', 'reserve'],
    ['overflow', 'starter'],
  ];
  if (plan.priority === 'overflowStarters') middle.reverse();
  for (const [squad, status] of [['main', 'starter'], ...middle, ['overflow', 'reserve']] as Phase[]) {
    const slots = plan[squad];
    if (!slots || manual[squad]) continue;
    let left = room(squad, status);
    for (const player of players) {
      if (left <= 0) break;
      if (taken.has(player.tag) || !takesSlot(player) || !player.squads.includes(squad)) continue;
      taken.set(player.tag, { squad, status });
      left -= 1;
    }
  }
  return players.map((p) => {
    if (!takesSlot(p)) return p;
    const place = taken.get(p.tag);
    return { ...p, status: place?.status ?? 'bench', squad: place?.squad ?? null };
  });
}

/**
 * The line-ups of the plan with fewer starters than it says (too few eligible players): a selection
 * is closed by hand only when every line-up is complete (same rule as the backend).
 */
export function incompleteLineups(players: CwlSelectionPlayer[], plan: CwlLineupPlan): CwlSquad[] {
  return (['main', 'overflow'] as const).filter((squad) => {
    const slots = plan[squad];
    return (
      !!slots && players.filter((p) => p.squad === squad && p.status === 'starter').length < slots.starters
    );
  });
}

/** The starters and reserves of a line-up, in the order of the ranking. */
export function lineupOf(players: CwlSelectionPlayer[], squad: CwlSquad): CwlLineup {
  const tags = (status: string) =>
    players.filter((p) => p.squad === squad && p.status === status).map((p) => p.tag);
  return { starters: tags('starter'), reserves: tags('reserve') };
}

/**
 * The ranking with line-ups picked by hand: every player whose place changed keeps the ranking's in
 * `automaticStatus` / `automaticSquad`. `null` when a line-up is not valid.
 */
export function applyLineups(
  players: CwlSelectionPlayer[],
  plan: CwlLineupPlan,
  manual: CwlLineups,
): CwlSelectionPlayer[] | null {
  const assigned = assignLineups(players, plan, manual);
  if (!assigned) return null;
  return assigned.map((p, index) => {
    const before = players[index]!;
    const autoStatus = before.automaticStatus ?? before.status;
    const autoSquad = before.automaticStatus ? before.automaticSquad : before.squad;
    if (!takesSlot(p) || (p.status === autoStatus && p.squad === autoSquad)) {
      return { ...p, automaticStatus: null, automaticSquad: null };
    }
    return {
      ...p,
      automaticStatus: autoStatus as CwlSelectionPlayer['automaticStatus'],
      automaticSquad: autoSquad,
    };
  });
}

/**
 * Whether a player belongs to a group of the ranking: a line-up's starters and reserves, or the others
 * (twin of `inSelectionGroup` of `cwl-selection.table.ts`).
 */
export function inSelectionGroup(player: CwlSelectionPlayer, group: CwlSelectionGroup): boolean {
  const placed = player.status === 'starter' || player.status === 'reserve';
  return group === 'out' ? !placed : placed && player.squad === group;
}

/** Starters, then the others (a line-up's reserves), each in the order given. */
export function startersFirst<T extends { status: string }>(rows: readonly T[]): T[] {
  return [...rows.filter((p) => p.status === 'starter'), ...rows.filter((p) => p.status !== 'starter')];
}
