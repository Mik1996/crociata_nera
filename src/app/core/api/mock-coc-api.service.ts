import { inject, Injectable } from '@angular/core';
import { delay, Observable, of } from 'rxjs';
import {
  CWL_PLAYER_FILTERS,
  memberStatsFilters,
  memberStatsSortKey,
  participantFilters,
  participantSortKey,
  periodWarsFilters,
  periodWarsSortKey,
  playerWarsFilters,
  rankingFilters,
  rankingSortKey,
  RAID_MEMBER_FILTERS,
  WAR_HISTORY_FILTERS,
} from '../../shared/components/table/clan-tables';
import { TableQuery } from '../../shared/components/table/table-filters';
import { applyTableQuery, TablePage } from '../../shared/components/table/table-page';
import { APP_CONFIG } from '../config/app-config';
import { SiteClan } from '../clans/site-clan';
import { DEMO_ALLIED_CLANS as ALLIED_CLANS, DemoAlliedClan as AlliedClan, demoClanNames, demoClans, demoSite } from '../mock/demo-clans';
import { SiteInfo } from '../site/site-info';
import {
  generateMockCwlSeasons,
  generateMockDonationSeasons,
  generateMockRaidSeasons,
} from '../mock/mock-cwl';
import { generateMockData, MockDataset } from '../mock/mock-data';
import { mockPlayer } from '../mock/mock-player';
import {
  LatestLegendSeason,
  Clan,
  ClanRecords,
  CwlPlayerRow,
  CwlSeason,
  CwlSeasonSummary,
  DonationSeason,
  HistoryPeriod,
  HistoryWar,
  Membership,
  MemberStatsRow,
  MemberStatsSummary,
  PlayerStats,
  MonthSummary,
  ParticipantsSummary,
  PeriodWarRow,
  PlayerProfile,
  PublicClansData,
  RaidMemberRow,
  RaidMembersSummary,
  RaidSeason,
  RankingOptions,
  RankingRow,
  War,
  WarHistoryRow,
  WarHistorySummary,
  WarPerformance,
} from '../models';
import { buildCwlSeason, mapRaidSeason } from '../utils/cwl';
import {
  compareForRanking,
  historyPeriod,
  monthSummaries,
  toHistoryWar,
} from '../utils/monthly-history';
import { computePlayerStats, ParticipantRow, participantRows, warResult } from '../utils/war-stats';
import { CocApiService } from './coc-api';
import { mapPlayerProfile } from './coc-api.mappers';
import { CocCapitalRaidSeason, CocCwlSeasonRecord } from './coc-api.types';

/** Data of one clan of the alliance in the demo, generated at its first read. */
interface MockClanData {
  dataset: MockDataset;
  cwl?: CocCwlSeasonRecord[];
  raids?: CocCapitalRaidSeason[];
}

/**
 * Wars and members generated so far, by clan and minute: generating them is the slow part of the
 * demo (and of the tests, which create a new service each time). The data depends on the clock (the
 * wars are placed around "now"), hence the minute in the key; it is never changed once generated
 * (`respond` hands out copies).
 */
const GENERATED = new Map<string, MockDataset>();

function generatedData(options: Parameters<typeof generateMockData>[0]): MockDataset {
  const now = new Date();
  const key = `${options.clanTag}|${options.clanName}|${options.seed ?? ''}|${Math.floor(now.getTime() / 60_000)}`;
  let dataset = GENERATED.get(key);
  if (!dataset) {
    if (GENERATED.size > 12) GENERATED.clear();
    dataset = generateMockData({ ...options, now });
    GENERATED.set(key, dataset);
  }
  return dataset;
}

/** Seeds of the demo data of the allied clans (Crociata Nera keeps the generators' defaults). */
const ALLIED_SEEDS: Record<AlliedClan['look'], number> = { red: 7, gold: 13 };

/**
 * Mock implementation: locally generated data with simulated latency. Every clan of the alliance
 * has its own wars, CWL seasons and Raid Weekends (`clanTag` left out: the main clan).
 */
@Injectable()
export class MockCocApiService extends CocApiService {
  private readonly config = inject(APP_CONFIG);
  private readonly clans = new Map<string, MockClanData>();

  private donations?: DonationSeason[];

  /** Names of the clans of the alliance by tag (the clan filters). */
  private get clanNames(): Map<string, string> {
    return demoClanNames({ tag: this.config.clanTag, name: this.config.clanName });
  }

  /** The demo data of a clan of the alliance (the main one when `clanTag` is left out or unknown). */
  private clanData(clanTag?: string): MockClanData {
    const allied = ALLIED_CLANS.find((c) => c.tag === clanTag);
    const tag = allied?.tag ?? this.config.clanTag;
    let data = this.clans.get(tag);
    if (!data) {
      const dataset = generatedData({
        clanTag: tag,
        clanName: allied?.name ?? this.config.clanName,
        ...(allied ? { seed: ALLIED_SEEDS[allied.look], pastWars: allied.look === 'red' ? 40 : 30 } : {}),
      });
      data = { dataset: allied ? { ...dataset, clan: this.alliedClan(allied, dataset.clan) } : dataset };
      this.clans.set(tag, data);
    }
    return data;
  }

  /** The main clan's data (players, donations, legends: the demo keeps them in one clan). */
  private get data(): MockDataset {
    return this.clanData().dataset;
  }

  /** The wars of a clan of the alliance. */
  private warsOf(clanTag?: string): War[] {
    return this.clanData(clanTag).dataset.wars;
  }

  /** CWL seasons in the backend format, built from the members of the clan. */
  private cwlSeasons(clanTag?: string): CocCwlSeasonRecord[] {
    const data = this.clanData(clanTag);
    const { clan } = data.dataset;
    const allied = ALLIED_CLANS.find((c) => c.tag === clan.tag);
    data.cwl ??= generateMockCwlSeasons({
      clanTag: clan.tag,
      clanName: clan.name,
      members: clan.members,
      league: clan.warLeague,
      now: new Date(),
      ...(allied ? { seed: ALLIED_SEEDS[allied.look] } : {}),
    });
    return data.cwl;
  }

  /** Raid Weekends in the API format. */
  private raidSeasons(clanTag?: string): CocCapitalRaidSeason[] {
    const data = this.clanData(clanTag);
    const allied = ALLIED_CLANS.find((c) => c.tag === data.dataset.clan.tag);
    data.raids ??= generateMockRaidSeasons({
      members: data.dataset.clan.members,
      now: new Date(),
      ...(allied ? { seed: ALLIED_SEEDS[allied.look] } : {}),
    });
    return data.raids;
  }

  /** Game seasons with the donations, in the backend format. */
  private get donationSeasons(): DonationSeason[] {
    this.donations ??= generateMockDonationSeasons({
      members: this.data.clan.members,
      now: new Date(),
    });
    return this.donations;
  }

  private respond<T>(value: T): Observable<T> {
    // structuredClone prevents components from accidentally mutating the shared dataset.
    return of(structuredClone(value)).pipe(delay(this.config.mockLatencyMs));
  }

  getClans(): Observable<SiteClan[]> {
    return this.respond(demoClans({ tag: this.config.clanTag, name: this.config.clanName }));
  }

  getSite(): Observable<SiteInfo> {
    return this.respond(demoSite(this.config.clanName));
  }

  getClan(clanTag?: string): Observable<Clan> {
    return this.respond(this.clanData(clanTag).dataset.clan);
  }

  /** The clan, its allied clans (built from it: smaller, younger) and its rankings, as the welcome page sees them. */
  getWelcome(): Observable<PublicClansData> {
    const publicView = (clan: Clan): Clan => ({
      ...clan,
      // Members by name and role only, as the backend gives them.
      members: clan.members.map((m) => ({ name: m.name, role: m.role }) as Clan['members'][number]),
    });
    return this.respond({
      clan: publicView(this.data.clan),
      alliedClans: ALLIED_CLANS.map((allied) => publicView(this.clanData(allied.tag).dataset.clan)),
      // In the top 200 of its country, not worldwide.
      ranks: { local: 27, global: null },
    });
  }

  /** No signed-in user in the demo. */
  getMemberships(): Observable<Membership[]> {
    return this.respond([]);
  }

  /** An allied clan as the demo shows it: its generated clan, smaller and younger than the main one. */
  private alliedClan(allied: AlliedClan, clan: Clan): Clan {
    const tag = allied.tag;
    const red = allied.look === 'red';
    return {
      ...clan,
      tag,
      name: allied.name,
      level: red ? 14 : 11,
      description: red
        ? 'Il clan gemello di Crociata Nera: qui si gioca la seconda CWL e c’è un posto per tutti.'
        : 'Le guerre non si fermano mai: durante le CWL qui continuiamo con le guerre tra clan.',
      members: clan.members.slice(0, red ? 41 : 33),
      warWins: Math.round(clan.warWins * (red ? 0.6 : 0.4)),
      warLosses: Math.round(clan.warLosses * 0.7),
      warTies: Math.round(clan.warTies * 0.5),
      warWinStreak: red ? 7 : 3,
      clanPoints: Math.round(clan.clanPoints * (red ? 0.75 : 0.6)),
      warLeague: red
        ? { id: 48000012, name: 'Crystal League I' }
        : { id: 48000009, name: 'Gold League I' },
    };
  }

  getClanRecords(): Observable<ClanRecords> {
    return this.respond({
      perfectWars: { value: 137, achievedAt: null },
      warWinStreak: { value: 50, achievedAt: null },
      cwlLeague: { id: 48000015, name: 'Master League I', achievedAt: null },
      localRank: { value: 37, achievedAt: null },
      localCapitalRank: { value: 12, achievedAt: null },
      capitalPoints: { value: 5380, achievedAt: '2026-11-08T18:00:00.000Z' },
    });
  }

  getCurrentWar(clanTag?: string): Observable<War | null> {
    return this.respond(this.warsOf(clanTag).find((w) => w.state !== 'ended') ?? null);
  }

  getWarHistory(clanTag?: string): Observable<War[]> {
    return this.respond(this.warsOf(clanTag).filter((w) => w.state === 'ended'));
  }

  getWar(id: string, clanTag?: string): Observable<War | null> {
    return this.respond(this.warsOf(clanTag).find((w) => w.id === id) ?? null);
  }

  private allianceWarList?: War[];
  private historyList?: HistoryWar[];

  /** The wars of every clan of the alliance, most recent first (the Statistics page). */
  private get allianceWars(): War[] {
    this.allianceWarList ??= [this.config.clanTag, ...ALLIED_CLANS.map((c) => c.tag)]
      .flatMap((tag) => this.warsOf(tag))
      .sort((a, b) => b.endTime.localeCompare(a.endTime));
    return this.allianceWarList;
  }

  /** Like the backend: only ended wars with details enter the monthly history. */
  private get history(): HistoryWar[] {
    this.historyList ??= this.allianceWars
      .map(toHistoryWar)
      .filter((w): w is HistoryWar => w !== null);
    return this.historyList;
  }

  private readonly periods = new Map<string, HistoryPeriod | null>();

  /** A period of the history, computed once (the page asks it for its KPIs and both tables). */
  private period(period: string): HistoryPeriod | null {
    if (!this.periods.has(period)) {
      this.periods.set(period, historyPeriod(period, this.history, this.updatedAt));
    }
    return this.periods.get(period)!;
  }

  private get updatedAt(): string {
    return this.allianceWars.find((w) => w.state === 'ended')?.endTime ?? new Date().toISOString();
  }

  getHistoryMonths(): Observable<MonthSummary[]> {
    return this.respond(monthSummaries(this.history, this.updatedAt));
  }

  getHistoryPeriod(period: string): Observable<HistoryPeriod | null> {
    return this.respond(this.period(period));
  }

  getCwlSeasons(clanTag?: string): Observable<CwlSeasonSummary[]> {
    return this.respond(
      this.cwlSeasons(clanTag).map((s) => ({
        season: s.season,
        state: s.state === 'ended' ? ('ended' as const) : ('inWar' as const),
        league: s.league ?? null,
      })),
    );
  }

  getCwlSeason(season: string, clanTag?: string): Observable<CwlSeason | null> {
    const record = this.cwlSeasons(clanTag).find((s) => s.season === season);
    return this.respond(record ? buildCwlSeason(record, record.clanTag) : null);
  }

  getRaidSeasons(limit = 10, clanTag?: string): Observable<RaidSeason[]> {
    return this.respond(this.raidSeasons(clanTag).slice(0, limit).map(mapRaidSeason));
  }

  getDonationSeasons(limit = 12): Observable<DonationSeason[]> {
    return this.respond(this.donationSeasons.slice(0, limit));
  }

  /** The leader and an elder ended the last season (the Monday before today) in the world top 10,000. */
  getLatestLegendSeason(): Observable<LatestLegendSeason | null> {
    const end = new Date();
    end.setUTCHours(5, 0, 0, 0);
    end.setUTCDate(end.getUTCDate() - ((end.getUTCDay() + 6) % 7 || 7));
    const [leader, , , , elder] = this.data.clan.members;
    const results = [
      { member: leader, rank: 812 },
      { member: elder, rank: 7_342 },
    ].flatMap(({ member, rank }) =>
      member ? [{ tag: member.tag, name: member.name, clanTag: this.data.clan.tag, rank }] : [],
    );
    const seasonId = `v2-${end.toISOString().replace('.000', '')}`;
    return this.respond({ seasonId, endTime: end.toISOString(), results });
  }

  getPlayer(tag: string): Observable<PlayerProfile | null> {
    const { clan } = this.data;
    const member = clan.members.find((m) => m.tag === tag);
    return this.respond(member ? mapPlayerProfile(mockPlayer(member, clan)) : null);
  }

  // --- Tables: filtered, sorted and paged here, as the backend would ---------------------------

  getWarHistoryTable(
    query: TableQuery,
    clanTag?: string,
  ): Observable<TablePage<WarHistoryRow, WarHistorySummary>> {
    const rows: WarHistoryRow[] = this.warsOf(clanTag)
      .filter((w) => w.state === 'ended')
      .map((w) => ({
        id: w.id,
        date: w.endTime,
        opponent: w.opponent.name,
        opponentTag: w.opponent.tag,
        teamSize: w.teamSize,
        result: warResult(w) as WarHistoryRow['result'],
        stars: w.clan.stars,
        starsConceded: w.opponent.stars,
        destruction: w.clan.destructionPercentage,
        destructionConceded: w.opponent.destructionPercentage,
        hasDetails: w.hasDetails,
      }));
    const count = (result: string) => rows.filter((r) => r.result === result).length;
    const summary = {
      wars: rows.length,
      victories: count('victory'),
      defeats: count('defeat'),
      draws: count('draw'),
    };
    return this.respond(
      applyTableQuery(rows, WAR_HISTORY_FILTERS, query, { summary: () => summary }),
    );
  }

  getWarParticipantsTable(
    warId: string,
    query: TableQuery,
    clanTag?: string,
  ): Observable<TablePage<ParticipantRow, ParticipantsSummary>> {
    const war = this.warsOf(clanTag).find((w) => w.id === warId);
    const rows = war ? participantRows(war) : [];
    const summary = { townHalls: [...new Set(rows.map((r) => r.townHall))].sort((a, b) => b - a) };
    return this.respond(
      applyTableQuery(rows, participantFilters(summary), query, {
        sortKey: participantSortKey,
        summary: () => summary,
      }),
    );
  }

  /** The last wars with players, as the statistics look at them. */
  private get statsWindow(): War[] {
    return this.data.wars
      .filter((w) => w.state === 'ended' && w.hasDetails)
      .slice(0, this.config.statsWindow);
  }

  getMemberStatsTable(
    query: TableQuery,
  ): Observable<TablePage<MemberStatsRow, MemberStatsSummary>> {
    const wars = this.statsWindow;
    // Demo data: one member in five in Crociata Rossa, one in seven in Crociata d'Oro.
    const clanOf = (index: number) =>
      index % 5 === 4
        ? ALLIED_CLANS[0].tag
        : index % 7 === 6
          ? ALLIED_CLANS[1].tag
          : this.config.clanTag;
    const rows: MemberStatsRow[] = this.data.clan.members.map((member, index) => {
      const { history: _history, ...stats } = computePlayerStats(member, wars);
      return { ...stats, clanTag: clanOf(index), league: stats.league ?? null };
    });
    const clans = demoClanNames({ tag: this.config.clanTag, name: this.config.clanName });
    const leagues = new Map<number, string>();
    for (const m of rows) if (m.league) leagues.set(m.league.id, m.league.name);
    const list = [...leagues].sort((a, b) => b[0] - a[0]).map(([id, name]) => ({ id, name }));
    return this.respond(
      applyTableQuery(rows, memberStatsFilters(list, clans), query, {
        sortKey: memberStatsSortKey,
        summary: () => ({
          members: rows.length,
          warsTotal: wars.length,
          leagues: list,
        }),
      }),
    );
  }

  getPlayerStats(tag: string): Observable<PlayerStats | null> {
    const member = this.data.clan.members.find((m) => m.tag === tag);
    return this.respond(member ? computePlayerStats(member, this.statsWindow) : null);
  }

  getPlayerWarsTable(tag: string, query: TableQuery): Observable<TablePage<WarPerformance>> {
    const member = this.data.clan.members.find((m) => m.tag === tag);
    const rows = member ? [...computePlayerStats(member, this.statsWindow).history].reverse() : [];
    return this.respond(
      applyTableQuery(
        rows,
        playerWarsFilters(demoClanNames({ tag: this.config.clanTag, name: this.config.clanName })),
        query,
        {
          sortKey: (p, column) =>
            column === 'attacks'
              ? p.attacksUsed
              : column === 'clan'
                ? p.clanTag
                : (p as unknown as Record<string, number>)[column],
        },
      ),
    );
  }

  getRankingTable(
    period: string,
    options: RankingOptions,
    query: TableQuery,
  ): Observable<TablePage<RankingRow>> {
    const members = new Set(
      [this.config.clanTag, ...ALLIED_CLANS.map((c) => c.tag)].flatMap((tag) =>
        this.clanData(tag).dataset.clan.members.map((m) => m.tag),
      ),
    );
    const rows: RankingRow[] = [
      ...(this.period(period)?.players ?? []),
    ]
      .filter((p) => p.wars >= options.minWars)
      .filter((p) => !options.currentMembersOnly || members.has(p.tag))
      .sort(compareForRanking)
      .map((p, i) => ({ ...p, rank: i + 1, isCurrentMember: members.has(p.tag) }));
    return this.respond(
      applyTableQuery(rows, rankingFilters(this.clanNames), query, { sortKey: rankingSortKey }),
    );
  }

  getPeriodWarsTable(period: string, query: TableQuery): Observable<TablePage<PeriodWarRow>> {
    const rows = (this.period(period)?.wars ?? []).map(
      ({ players: _players, ...war }) => war,
    );
    return this.respond(
      applyTableQuery(rows, periodWarsFilters(this.clanNames), query, {
        sortKey: periodWarsSortKey,
      }),
    );
  }

  getCwlPlayersTable(
    season: string,
    query: TableQuery,
    clanTag?: string,
  ): Observable<TablePage<CwlPlayerRow>> {
    const record = this.cwlSeasons(clanTag).find((s) => s.season === season);
    const rows = (record ? buildCwlSeason(record, record.clanTag).players : []).map((p, i) => ({
      ...p,
      index: i + 1,
    }));
    return this.respond(applyTableQuery(rows, CWL_PLAYER_FILTERS, query));
  }

  getRaidMembersTable(
    weekend: string,
    query: TableQuery,
    clanTag?: string,
  ): Observable<TablePage<RaidMemberRow, RaidMembersSummary>> {
    const season = this.raidSeasons(clanTag)
      .map(mapRaidSeason)
      .find((s) => s.id === weekend);
    const rows = (season?.members ?? []).map((m, i) => ({ ...m, rank: i + 1 }));
    return this.respond(
      applyTableQuery(rows, RAID_MEMBER_FILTERS, query, {
        summary: (matching) => ({
          attacks: matching.reduce((sum, m) => sum + m.attacks, 0),
          attackLimit: matching.reduce((sum, m) => sum + m.attackLimit, 0),
          looted: matching.reduce((sum, m) => sum + m.looted, 0),
        }),
      }),
    );
  }
}
