import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { delay, map, Observable, of, switchMap, throwError } from 'rxjs';
import { selectionFilters } from '../../shared/components/table/clan-tables';
import { DEMO_ALLIED_CLANS, demoClanNames } from './demo-clans';
import { TableQuery } from '../../shared/components/table/table-filters';
import { applyTableQuery, TablePage } from '../../shared/components/table/table-page';
import { CocApiService } from '../api/coc-api';
import {
  CwlApiRole,
  CwlExclusion,
  CwlForcedPlace,
  CwlLineupPlace,
  CwlIneligibleReason,
  CwlLineup,
  CwlLineups,
  CwlRanking,
  CwlRulesChange,
  CwlRulesState,
  CwlScoreBreakdown,
  CwlSelection,
  CwlSelectionGroup,
  CwlSelectionPlayer,
  CwlSelectionRules,
  CwlSelectionStatus,
  CwlSelectionView,
  CwlSquad,
} from '../backend/backend-api.types';
import {
  applyLineups,
  assignLineups,
  incompleteLineups,
  inSelectionGroup,
  startersFirst,
  lineupOf,
  rankingPlan,
  townHallSquads,
} from '../utils/cwl-lineups';
import {
  DEFAULT_CWL_RULES,
  leagueBandOf,
  maxPointsByPart,
  townHallCounts,
} from '../utils/cwl-selection-rules';
import { CwlSelectionService } from '../backend/cwl-selection.service';
import { APP_CONFIG } from '../config/app-config';
import { ClanMember } from '../models';
import { Random } from './random';

const DAY = 86_400_000;
/** Order of the roles on equal score, town hall and league (same as the backend). */
const ROLE_ORDER: readonly ClanMember['role'][] = ['leader', 'coLeader', 'elder', 'member'];
const API_ROLES: Record<ClanMember['role'], string> = {
  leader: 'leader',
  coLeader: 'coLeader',
  elder: 'admin',
  member: 'member',
};

/** `2026-11` of a date (UTC) and the season after one. */
const seasonOf = (date: Date) => date.toISOString().slice(0, 7);
function nextSeason(season: string): string {
  const [year = 0, month = 1] = season.split('-').map(Number);
  return seasonOf(new Date(Date.UTC(year, month, 1)));
}

/**
 * Demo selections for the CWL line-up, made up from the mock clan members, spread over the clans of
 * the alliance (same ordering rules as the backend, random results). The open season is next month's
 * (this month's CWL has started); closing freezes it and opens the next one. Exclusions and closed
 * selections are kept in memory until the page is reloaded. Every action is allowed (demo).
 */
@Injectable()
export class MockCwlSelectionService extends CwlSelectionService {
  private readonly api = inject(CocApiService);
  private readonly config = inject(APP_CONFIG);
  private readonly exclusions = new Map<string, CwlExclusion>();
  /** Forced places; a player has one of them or an exclusion at most. */
  private readonly forced = new Map<string, CwlForcedPlace>();
  /** Closed selections by season, with their frozen ranking. */
  private readonly closed = new Map<string, { ranking: CwlRanking; closedAt: string }>();
  private openSeason = nextSeason(seasonOf(new Date()));
  /** Rules of the ranking, kept in memory until the page is reloaded. */
  private rules: CwlSelectionRules = DEFAULT_CWL_RULES;
  private rulesUpdatedAt: string | null = null;
  private readonly history: CwlRulesChange[] = [];

  get(season?: string): Observable<CwlSelectionView> {
    const wanted = season ?? this.openSeason;
    const frozen = this.closed.get(wanted);
    if (frozen) return of(this.view(wanted, frozen.ranking, frozen.closedAt));
    return this.api.getClan().pipe(
      map((clan) =>
        this.view(
          wanted,
          {
            ...mockSelection(clan.members, new Date(), this.exclusions, this.rules, this.forced),
            rulesUpdatedAt: this.rulesUpdatedAt,
          },
          null,
        ),
      ),
    );
  }

  getPlayersTable(
    query: TableQuery,
    season?: string,
    group?: CwlSelectionGroup,
  ): Observable<TablePage<CwlSelectionPlayer>> {
    const names = demoClanNames({ tag: this.config.clanTag, name: this.config.clanName });
    const filters = selectionFilters((tag) => names.get(tag) ?? tag);
    return this.get(season).pipe(
      map((selection) => {
        const players = group
          ? selection.players.filter((p) => inSelectionGroup(p, group))
          : selection.players;
        const page = applyTableQuery(players, filters, query);
        return group && group !== 'out' ? { ...page, items: startersFirst(page.items) } : page;
      }),
    );
  }

  exclude(tag: string, reason: string | null, untilRevoked: boolean): Observable<CwlExclusion> {
    const exclusion = {
      reason,
      untilRevoked,
      excludedBy: 'demo',
      excludedAt: new Date().toISOString(),
    };
    this.exclusions.set(tag, exclusion);
    this.forced.delete(tag);
    return of(exclusion).pipe(delay(200));
  }

  readmit(tag: string): Observable<void> {
    this.exclusions.delete(tag);
    this.forced.delete(tag);
    return of(undefined).pipe(delay(200));
  }

  place(
    tag: string,
    place: CwlLineupPlace,
    reason: string | null,
    untilRevoked: boolean,
  ): Observable<CwlForcedPlace> {
    return this.get().pipe(
      switchMap((selection) => {
        // As the backend: a place of the rules, an eligible player, room among the forced ones.
        const slots = rankingPlan(selection)[place.squad];
        const most = !slots ? 0 : place.status === 'starter' ? slots.starters : slots.reserves;
        const player = selection.players.find((p) => p.tag === tag);
        const others = [...this.forced].filter(
          ([other, f]) => other !== tag && f.squad === place.squad && f.status === place.status,
        ).length;
        const refused = !most || !player || player.ineligibleReason ? 400 : others >= most ? 409 : 0;
        if (refused) {
          const key = refused === 400 ? 'ERROR.CWL_PLACE_NOT_VALID' : 'ERROR.CWL_PLACE_FULL';
          return throwError(
            () =>
              new HttpErrorResponse({
                status: refused,
                error: { result: null, messages: [{ key }] },
              }),
          );
        }
        const forced: CwlForcedPlace = {
          ...place,
          reason,
          untilRevoked,
          excludedBy: 'demo',
          excludedAt: new Date().toISOString(),
        };
        this.forced.set(tag, forced);
        this.exclusions.delete(tag);
        return of(forced).pipe(delay(200));
      }),
    );
  }

  unplace(tag: string): Observable<void> {
    return this.readmit(tag);
  }

  close(season: string, lineups: CwlLineups = {}): Observable<CwlSelection> {
    return this.get(season).pipe(
      switchMap((selection) => {
        const players =
          (lineups.main || lineups.overflow
            ? applyLineups(selection.players, rankingPlan(selection), lineups)
            : null) ?? selection.players;
        // As the backend: closed by hand only with every line-up complete.
        if (incompleteLineups(players, rankingPlan(selection)).length) {
          return throwError(
            () =>
              new HttpErrorResponse({
                status: 400,
                error: { result: null, messages: [{ key: 'ERROR.CWL_LINEUP_INCOMPLETE' }] },
              }),
          );
        }
        return of({ selection, players });
      }),
      map(({ selection, players }) => {
        const { generatedAt, rules, rulesUpdatedAt } = selection;
        // A line-up picked by hand has its own number of reserves.
        const reserves = lineups.main ? lineups.main.reserves.length : selection.reserves;
        const overflow =
          selection.overflow && lineups.overflow
            ? { ...selection.overflow, reserves: lineups.overflow.reserves.length }
            : selection.overflow;
        const { cwlSeason, warWindow, starters } = selection;
        const ranking: CwlRanking = {
          players,
          generatedAt,
          starters,
          reserves,
          overflow,
          rules,
          rulesUpdatedAt,
          cwlSeason,
          warWindow,
        };
        this.closed.set(season, { ranking, closedAt: new Date().toISOString() });
        // Exclusions for this season only end with it.
        for (const decisions of [this.exclusions, this.forced]) {
          for (const [tag, decision] of decisions) {
            if (!decision.untilRevoked) decisions.delete(tag);
          }
        }
        this.openSeason = nextSeason(season);
        return this.view(season, ranking, this.closed.get(season)!.closedAt);
      }),
      delay(300),
    );
  }

  updateLineup(season: string, squad: CwlSquad, lineup: CwlLineup): Observable<CwlSelection> {
    const frozen = this.closed.get(season);
    if (!frozen) return this.get(season).pipe(delay(300));
    const { ranking } = frozen;
    const other: CwlSquad = squad === 'main' ? 'overflow' : 'main';
    const pinned = other === 'main' || ranking.overflow ? { [other]: lineupOf(ranking.players, other) } : {};
    // The other line-up stays as it is: picked again with its own players.
    const plan = rankingPlan(ranking);
    const keep = pinned[other];
    if (keep) plan[other] = { starters: keep.starters.length, reserves: keep.reserves.length };
    const players = applyLineups(ranking.players, plan, { ...pinned, [squad]: lineup });
    if (players) {
      const counted = lineupOf(players, squad).reserves.length;
      frozen.ranking = {
        ...ranking,
        players,
        reserves: squad === 'main' ? counted : ranking.reserves,
        overflow:
          squad === 'overflow' && ranking.overflow
            ? { ...ranking.overflow, reserves: counted }
            : ranking.overflow,
      };
    }
    return of(this.view(season, frozen.ranking, frozen.closedAt)).pipe(delay(300));
  }

  reopen(season: string): Observable<CwlSelection> {
    this.closed.delete(season);
    this.openSeason = season;
    return this.get(season).pipe(delay(300));
  }

  getRules(): Observable<CwlRulesState> {
    return of(this.rulesState()).pipe(delay(200));
  }

  saveRules(rules: CwlSelectionRules, restoredDefaults: boolean): Observable<CwlRulesState> {
    const changes = diffRules(this.rules, rules);
    if (changes.length) {
      this.rules = structuredClone(rules);
      this.rulesUpdatedAt = new Date().toISOString();
      this.history.unshift({
        changedBy: 'demo',
        changedAt: this.rulesUpdatedAt,
        restoredDefaults,
        changes,
      });
    }
    return of(this.rulesState()).pipe(delay(300));
  }

  previewRules(rules: CwlSelectionRules): Observable<CwlRanking> {
    return this.api.getClan().pipe(
      map((clan) => mockSelection(clan.members, new Date(), this.exclusions, rules, this.forced)),
      delay(250),
    );
  }

  private rulesState(): CwlRulesState {
    return {
      rules: structuredClone(this.rules),
      defaults: structuredClone(DEFAULT_CWL_RULES),
      updatedAt: this.rulesUpdatedAt,
      updatedBy: this.rulesUpdatedAt ? 'demo' : null,
      history: this.history.slice(0, 30),
      overflowClanTag: DEMO_ALLIED_CLANS[0]?.tag ?? null,
    };
  }

  private view(season: string, ranking: CwlRanking, closedAt: string | null): CwlSelectionView {
    const [year = 0, month = 1] = season.split('-').map(Number);
    const seasons = [
      { season: this.openSeason, state: 'open' as const },
      ...[...this.closed.keys()].map((s) => ({ season: s, state: 'closed' as const })),
    ].sort((a, b) => b.season.localeCompare(a.season));
    return {
      ...ranking,
      season,
      state: closedAt ? 'closed' : 'open',
      signupStart: new Date(Date.UTC(year, month - 1, 1)).toISOString(),
      closedAt,
      closedBy: closedAt ? 'demo' : null,
      closedAutomatically: false,
      canReopen: !!closedAt && season === [...this.closed.keys()].sort().at(-1),
      editableLineups: closedAt ? (ranking.overflow ? ['main', 'overflow'] : ['main']) : [],
      seasons,
      permissions: { manage: true, export: true, lineups: ['main', 'overflow'] },
    };
  }
}

/** Every leaf value of the rules by path (`war.points`); lists are one value. */
function flatten(
  value: unknown,
  prefix = '',
  into = new Map<string, unknown>(),
): Map<string, unknown> {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) {
      flatten(child, prefix ? `${prefix}.${key}` : key, into);
    }
  } else {
    into.set(prefix, value);
  }
  return into;
}

/** The values that differ between two sets of rules (same as the backend's `diffRules`). */
function diffRules(before: CwlSelectionRules, after: CwlSelectionRules): CwlRulesChange['changes'] {
  const from = flatten(before);
  return [...flatten(after)]
    .filter(([path, to]) => JSON.stringify(from.get(path)) !== JSON.stringify(to))
    .map(([path, to]) => ({ path, from: from.get(path) ?? null, to }));
}

/** Clans of the alliance: where the mock players are and fought the last CWL. */
const CWL_CLANS = ['#2J8JVVCLC', '#2JU8RPR2G', '#2RRYUGQYJ'];

/** Made-up results of a member, scored afterwards with the rules. */
interface MockResults {
  member: ClanMember;
  clanTag: string;
  warPreference: 'in' | 'out';
  war: {
    wars: number;
    attacksUsed: number;
    attacksAvailable: number;
    stars: number;
    destruction: number;
    fewestAttacks: number;
  };
  cwl:
    | (Omit<
        NonNullable<CwlSelectionPlayer['cwl']>,
        'averageStarsPerAttack' | 'averageDestruction'
      > & { stars: number; destruction: number })
    | null;
  /** One-off and graded medals earned in the window (one per period). */
  medals: { type: string; tier: 'bronze' | 'silver' | 'gold' | null }[];
  heroes: { levels: number; equipment: number } | null;
  joinedAt: Date | null;
}

/** Results of the mock members, the same at every call (seeded). */
function mockResults(members: ClanMember[], now: Date): MockResults[] {
  const random = new Random(2026);
  const tiers = ['bronze', 'silver', 'gold'] as const;
  return members.map((m) => {
    const strength = random.range(0.2, 1);
    // About two players out of three were in the last CWL, mostly with Crociata Nera.
    const inCwl = random.chance(m.townHall >= 17 ? 0.7 : 0.3);
    const wars = random.int(0, 12);
    const attacksAvailable = wars * 2;
    const attacksUsed = Math.round(attacksAvailable * random.range(0.6, 1));
    const perAttack = attacksUsed ? Math.min(3, round(1 + strength * 2, 2)) : 0;
    const heroes = random.chance(0.9)
      ? { levels: round(55 + strength * 45), equipment: round(40 + strength * 60) }
      : null;
    // Mostly in Crociata Nera, some in Crociata Rossa and d'Oro.
    const clanTag = random.chance(0.6) ? CWL_CLANS[0] : random.pick(CWL_CLANS.slice(1));
    const joinedAt = random.chance(0.1) ? new Date(now.getTime() - random.int(1, 13) * DAY) : null;
    let cwl: MockResults['cwl'] = null;
    if (inCwl) {
      const cwlWars = random.int(3, 7);
      const attacks = Math.max(0, cwlWars - (random.chance(0.2) ? random.int(1, 2) : 0));
      const stars = round(Math.min(3, 1.2 + strength * 1.8), 2);
      const roll = random.next() * strength;
      cwl = {
        clanTag: random.chance(0.75) ? CWL_CLANS[0] : random.pick(CWL_CLANS.slice(1)),
        allAttacks: attacks === cwlWars,
        striker:
          attacks >= 3
            ? roll > 0.6
              ? 'gold'
              : roll > 0.45
                ? 'silver'
                : roll > 0.3
                  ? 'bronze'
                  : null
            : null,
        wars: cwlWars,
        attacks,
        missed: cwlWars - attacks,
        stars: attacks * stars,
        destruction: attacks * (60 + (stars / 3) * 40),
      };
    }
    const medals: MockResults['medals'] = [];
    for (let i = random.int(0, 3); i > 0; i--)
      medals.push({ type: random.pick(['perfectWar', 'chiefHunter', 'fortress']), tier: null });
    if (random.chance(0.4))
      medals.push({
        type: random.pick(['tireless', 'present', 'donor', 'perfect']),
        tier: random.pick([...tiers]),
      });
    return {
      member: m,
      clanTag,
      warPreference: random.chance(0.85) ? 'in' : 'out',
      war: {
        wars,
        attacksUsed,
        attacksAvailable,
        stars: attacksUsed * perAttack,
        destruction: attacksUsed ? attacksUsed * (50 + (perAttack / 3) * 50) : 0,
        // The attacks missed spread one per war while they can.
        fewestAttacks: !wars
          ? 0
          : attacksUsed === attacksAvailable
            ? 2
            : attacksAvailable - attacksUsed <= wars
              ? 1
              : 0,
      },
      cwl,
      medals,
      heroes,
      joinedAt,
    };
  });
}

/** Share of a part counted with `done` of the `needed` attacks (all of it with `needed` 0). */
const confidence = (done: number, needed: number) => (needed > 0 ? Math.min(1, done / needed) : 1);

/**
 * Demo ranking of the mock members with the rules (same formulas as the backend's
 * `cwl-selection.rules.ts`, made-up results).
 */
export function mockSelection(
  members: ClanMember[],
  now: Date,
  exclusions: ReadonlyMap<string, CwlExclusion> = new Map(),
  rules: CwlSelectionRules = DEFAULT_CWL_RULES,
  forced: ReadonlyMap<string, CwlForcedPlace> = new Map(),
): CwlRanking {
  const { starters, reserves } = rules.lineup;
  // Crociata Rossa is the overflow clan of the demo.
  const overflowClan = rules.overflow.enabled ? (DEMO_ALLIED_CLANS[0]?.tag ?? null) : null;
  const top = Math.max(...rules.eligibility.townHalls);
  const quality = (stars: number, destruction: number, attacks: number) => {
    if (!attacks) return 0;
    const share = rules.attackQuality.starsShare / 100;
    return share * (stars / attacks / 3) + (1 - share) * (destruction / attacks / 100);
  };
  const cwlMax = maxPointsByPart(rules).cwl;
  const scored = mockResults(members, now).map((r) => {
    const { member: m, war, cwl } = r;
    const newcomer =
      r.joinedAt !== null &&
      rules.penalties.newcomerRoles.includes(API_ROLES[m.role] as CwlApiRole) &&
      now.getTime() - r.joinedAt.getTime() < rules.penalties.newcomerDays * DAY;
    const maxPoints = cwl ? rules.war.points : rules.war.points + cwlMax;
    const qualityShare = rules.war.qualityShare / 100;
    const levelsShare = rules.heroes.levelsShare / 100;
    // One medal per period: the mock has one period per medal.
    const medalPoints = new Map<string, number[]>();
    for (const medal of r.medals) {
      const bonus = rules.commendations[medal.type as keyof CwlSelectionRules['commendations']];
      if (!bonus) continue;
      const points = 'points' in bonus ? bonus.points : medal.tier ? bonus[medal.tier] : 0;
      medalPoints.set(medal.type, [...(medalPoints.get(medal.type) ?? []), points]);
    }
    let commendations = 0;
    for (const [type, points] of medalPoints) {
      const bonus = rules.commendations[type as keyof CwlSelectionRules['commendations']];
      commendations += points
        .sort((a, b) => b - a)
        .slice(0, bonus.maxCount)
        .reduce((sum, p) => sum + p, 0);
    }
    const breakdown: CwlScoreBreakdown = {
      cwlCommendations: cwl
        ? (cwl.allAttacks ? rules.cwl.allAttacks : 0) +
          (cwl.striker ? rules.cwl.striker[cwl.striker] : 0)
        : 0,
      cwlPerformance: cwl?.attacks
        ? rules.cwl.performance *
          quality(cwl.stars, cwl.destruction, cwl.attacks) *
          confidence(cwl.attacks, rules.cwl.fullConfidenceAttacks)
        : 0,
      commendations,
      war:
        war.attacksAvailable && war.attacksUsed
          ? maxPoints *
            (qualityShare * quality(war.stars, war.destruction, war.attacksUsed) +
              (1 - qualityShare) * Math.min(1, war.attacksUsed / war.attacksAvailable)) *
            confidence(war.attacksUsed, rules.war.fullConfidenceAttacks)
          : 0,
      heroes: r.heroes
        ? rules.heroes.points *
          (levelsShare * (r.heroes.levels / 100) + (1 - levelsShare) * (r.heroes.equipment / 100))
        : 0,
      townHall: townHallCounts(rules) && m.townHall === top ? rules.townHall.points : 0,
      league: rules.league[leagueBandOf(m.league?.id)],
      missedAttacks: cwl
        ? -Math.min(rules.penalties.missedAttacksMax, cwl.missed * rules.penalties.missedAttack)
        : 0,
      activity: newcomer ? -rules.penalties.newcomer : 0,
    };
    const total = Object.values(breakdown).reduce((sum, part) => sum + part, 0);
    const { minWarAttacks, warPreferenceIn, maxCwlMissedAttacks } = rules.eligibility;
    const squads = townHallSquads(m.townHall, rules, !!overflowClan);
    const ineligibleReason: CwlIneligibleReason | null = !squads.length
      ? 'townHall'
      : minWarAttacks > 0 && (!war.wars || war.fewestAttacks < minWarAttacks)
        ? 'warAttacks'
        : warPreferenceIn && r.warPreference === 'out'
          ? 'warPreference'
          : maxCwlMissedAttacks !== null && (cwl?.missed ?? 0) > maxCwlMissedAttacks
            ? 'cwlMissed'
            : null;
    return {
      results: r,
      ineligibleReason,
      squads: ineligibleReason ? [] : squads,
      score: Math.max(0, Math.min(100, total)),
      breakdown: Object.fromEntries(
        Object.entries(breakdown).map(([part, value]) => [part, round(value)]),
      ) as unknown as CwlScoreBreakdown,
      maxPoints,
      newcomer,
    };
  });
  scored.sort(
    (a, b) =>
      Number(!b.ineligibleReason) - Number(!a.ineligibleReason) ||
      b.score - a.score ||
      b.results.member.townHall - a.results.member.townHall ||
      (b.results.member.league?.id ?? 0) - (a.results.member.league?.id ?? 0) ||
      ROLE_ORDER.indexOf(a.results.member.role) - ROLE_ORDER.indexOf(b.results.member.role) ||
      a.results.member.name.localeCompare(b.results.member.name),
  );
  const ranked = scored.map((s, index): CwlSelectionPlayer => {
    const { member, war, cwl } = s.results;
    const exclusion = exclusions.get(member.tag) ?? null;
    const status: CwlSelectionStatus = exclusion
      ? 'excluded'
      : s.ineligibleReason
        ? 'ineligible'
        : 'bench';
    return {
      rank: index + 1,
      tag: member.tag,
      name: member.name,
      clanTag: s.results.clanTag,
      role: API_ROLES[member.role],
      league: member.league
        ? { id: member.league.id, name: member.league.name, iconUrl: member.league.iconUrl ?? null }
        : null,
      townHallLevel: member.townHall,
      eligible: !s.ineligibleReason && !exclusion,
      status,
      squad: null,
      squads: s.squads,
      ineligibleReason: s.ineligibleReason,
      score: round(s.score),
      breakdown: s.breakdown,
      war: {
        wars: war.wars,
        attacksUsed: war.attacksUsed,
        attacksAvailable: war.attacksAvailable,
        averageStarsPerAttack: war.attacksUsed ? round(war.stars / war.attacksUsed, 2) : 0,
        averageDestruction: war.attacksUsed ? round(war.destruction / war.attacksUsed) : 0,
        maxPoints: s.maxPoints,
      },
      cwl: cwl
        ? {
            clanTag: cwl.clanTag,
            allAttacks: cwl.allAttacks,
            striker: cwl.striker,
            wars: cwl.wars,
            attacks: cwl.attacks,
            missed: cwl.missed,
            averageStarsPerAttack: cwl.attacks ? round(cwl.stars / cwl.attacks, 2) : 0,
            averageDestruction: cwl.attacks ? round(cwl.destruction / cwl.attacks) : 0,
          }
        : null,
      heroes: s.results.heroes,
      activity: { joinedAt: s.results.joinedAt?.toISOString() ?? null, newcomer: s.newcomer },
      exclusion,
      forced: exclusion ? null : (forced.get(member.tag) ?? null),
      automaticStatus: null,
      automaticSquad: null,
    };
  });
  const overflow = overflowClan
    ? { clanTag: overflowClan, starters: rules.overflow.starters, reserves: rules.overflow.reserves }
    : null;
  const players =
    assignLineups(ranked, { main: { starters, reserves }, overflow, priority: rules.overflow.priority }) ??
    ranked;
  const lastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const days = rules.war.windowDays;
  return {
    generatedAt: now.toISOString(),
    starters,
    reserves,
    overflow,
    rules,
    rulesUpdatedAt: null,
    cwlSeason: lastMonth.toISOString().slice(0, 7),
    warWindow: {
      from: new Date(now.getTime() - days * DAY).toISOString(),
      days,
      wars: Math.round((days / 90) * 24),
    },
    players,
  };
}

function round(value: number, decimals = 1): number {
  return Math.round(value * 10 ** decimals) / 10 ** decimals;
}
