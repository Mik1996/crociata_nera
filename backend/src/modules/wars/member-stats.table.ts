import { allianceClanTags, clanRank, untaggedClanTag } from '@/lib/coc/alliance-clans';
import { liveClan } from '@/lib/coc/live-coc';
import { env } from '@/lib/config/env';
import { defineTable, queryTable, TablePage, TableQuery } from '@/lib/table/table-query';
import { PlayerModel } from '@/modules/commendations/player.model';
import { outcome, WAR_RESULTS, WarOutcome } from './war-history.table';
import { KNOWN_MEMBER_ATTACKS } from './history.service';
import { War, WarModel } from './war.model';

/**
 * War statistics of the members of the clans of the alliance (`GET /players`,
 * `GET /players/{tag}/stats`) and their wars (`GET /players/{tag}/wars`). A player's wars are the
 * ones they played in any of the three clans since the oldest of the last {@link STATS_WINDOW} wars
 * of the clan they are in now ({@link memberWindow}). Same rules as the frontend's player pages
 * (`computePlayerStats`).
 */

/** Wars the statistics look back on (the frontend's `statsWindow`). */
export const STATS_WINDOW = 20;

export type ClanRole = 'leader' | 'coLeader' | 'elder' | 'member';
export const CLAN_ROLES: readonly ClanRole[] = ['leader', 'coLeader', 'elder', 'member'];
/** In-game roles (`admin` is the elder). */
const ROLES: Record<string, ClanRole> = { leader: 'leader', coLeader: 'coLeader', admin: 'elder', member: 'member' };
const ROLE_ORDER: Record<ClanRole, number> = { leader: 0, coLeader: 1, elder: 2, member: 3 };

export interface MemberLeague {
  id: number;
  name: string;
  iconUrl: string | null;
}

interface ClanMember {
  tag: string;
  /** The clan of the alliance the player is in. */
  clanTag: string;
  name: string;
  role: ClanRole;
  townHall: number;
  trophies: number;
  league: MemberLeague | null;
}

export interface MemberStatsRow {
  tag: string;
  name: string;
  /** The clan of the alliance the player is in. */
  clanTag: string;
  role: ClanRole;
  townHall: number;
  league: MemberLeague | null;
  trophies: number;
  /** Wars in which the player was lined up. */
  warsPlayed: number;
  /** Wars looked at. */
  warsTotal: number;
  /** `warsPlayed / warsTotal` (%). */
  attendance: number;
  attacksAvailable: number;
  attacksUsed: number;
  totalStars: number;
  averageStars: number;
  /** 3-star attacks out of the attacks used (%). */
  threeStarRate: number;
  averageDestruction: number;
  /** Attacks received from the opponents. */
  defenses: number;
  /** Stars conceded per attack received, 2 decimals. */
  averageStarsConceded: number;
  /** Attacks received with 3 stars, out of the attacks received (%). */
  threeStarsConcededRate: number;
  /** Average destruction of the attacks received (%). */
  averageDestructionConceded: number;
}

export interface MemberStatsSummary {
  /** Members of the clans of the alliance (all, not only the matching ones). */
  members: number;
  /** Wars of the main clan looked at (`0`: no war with players saved yet). */
  warsTotal: number;
  /** Leagues of the members, highest first (the options of the league filter). */
  leagues: { id: number; name: string }[];
}

export type MemberStatsPage = TablePage<MemberStatsRow> & { summary: MemberStatsSummary };

/** A player's performance in one war. */
export interface PlayerWarRow {
  warId: string;
  /** The clan of the alliance the war was played in. */
  clanTag: string;
  date: string;
  opponent: string;
  result: WarOutcome;
  townHall: number;
  mapPosition: number;
  attacksUsed: number;
  attacksAvailable: number;
  stars: number;
  averageDestruction: number;
}

/** Higher leagues first, then trophies; players without a league last. */
const leagueKey = (m: MemberStatsRow) => (m.league?.id ?? 0) * 1_000_000 + m.trophies;

/** Clans in the order of the alliance (the main one first), then the role within each clan. */
const clanKey = (m: MemberStatsRow) => {
  return Math.min(clanRank(m.clanTag), 99) * 10_000 + ROLE_ORDER[m.role] * 100 - m.townHall;
};

export const MEMBER_STATS_TABLE = defineTable<MemberStatsRow>(
  {
    league: { label: 'the name of the league', filter: 'select', value: (m) => m.league?.name, sort: leagueKey },
    townHall: { label: 'town hall level', filter: 'number', sort: true },
    name: { label: "the player's name or tag", filter: 'text', value: (m) => [m.name, m.tag], sort: (m) => m.name },
    role: { label: 'the clan role', filter: 'select', options: CLAN_ROLES, sort: (m) => ROLE_ORDER[m.role] * 100 - m.townHall },
    clan: { label: "the tag of the player's clan", filter: 'select', value: (m) => m.clanTag, sort: clanKey },
    warsPlayed: { label: 'wars played', filter: 'number', sort: true },
    attendance: { label: 'attendance (%)', filter: 'number', sort: true },
    attacksUsed: { label: 'attacks used', filter: 'number', sort: true },
    totalStars: { label: 'stars', filter: 'number', sort: true },
    averageStars: { label: 'average stars per attack', filter: 'number', sort: true },
    threeStarRate: { label: '3-star attacks (%)', filter: 'number', sort: true },
    averageDestruction: { label: 'average destruction (%)', filter: 'number', sort: true },
    defenses: { label: 'attacks received', filter: 'number', sort: true },
    averageStarsConceded: { label: 'average stars conceded per attack received', filter: 'number', sort: true },
    threeStarsConcededRate: { label: '3-star attacks received (%)', filter: 'number', sort: true },
    averageDestructionConceded: { label: 'average destruction (%) of the attacks received', filter: 'number', sort: true },
  },
  { sort: 'league', order: 'desc' },
);

export const PLAYER_WARS_TABLE = defineTable<PlayerWarRow>(
  {
    date: { label: 'the end of the war', filter: 'date', sort: true },
    clan: { label: 'the tag of the clan the war was played in', filter: 'select', value: (p) => p.clanTag, sort: (p) => clanRank(p.clanTag) },
    opponent: { label: "the opponent's name", filter: 'text', sort: true },
    result: { label: 'the result', filter: 'select', options: WAR_RESULTS, sort: true },
    mapPosition: { label: 'position in the line-up', sort: true },
    attacks: { label: 'attacks used', filter: 'number', value: (p) => p.attacksUsed, sort: (p) => p.attacksUsed },
    stars: { label: 'stars', filter: 'number', sort: true },
    averageDestruction: {
      label: 'average destruction (%) of the attacks',
      filter: 'number',
      value: (p) => (p.attacksUsed ? p.averageDestruction : null),
      sort: true,
    },
  },
  { sort: 'date', order: 'desc' },
);

const round = (value: number, decimals = 1) => Math.round(value * 10 ** decimals) / 10 ** decimals;
const percentage = (part: number, total: number) => (total > 0 ? round((part / total) * 100) : 0);
const average = (values: number[]) => (values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : 0);

interface CocMember {
  tag?: string;
  name?: string;
  role?: string;
  townHallLevel?: number;
  trophies?: number;
  leagueTier?: { id?: number; name?: string; iconUrls?: { small?: string; large?: string } };
}

/**
 * Current members of a clan of the alliance, from the Clash of Clans API (kept a minute); from the
 * saved players when the API cannot be read.
 */
async function clanMembers(clanTag: string): Promise<ClanMember[]> {
  try {
    const clan = (await liveClan(clanTag)) as { memberList?: CocMember[] } | null;
    const list = (clan?.memberList ?? []).filter((m) => m.tag && m.name);
    return list.map((m) => ({
      tag: m.tag!,
      clanTag,
      name: m.name!,
      role: ROLES[m.role ?? ''] ?? 'member',
      townHall: m.townHallLevel ?? 0,
      trophies: m.trophies ?? 0,
      league:
        m.leagueTier?.id && m.leagueTier.name
          ? { id: m.leagueTier.id, name: m.leagueTier.name, iconUrl: m.leagueTier.iconUrls?.large ?? m.leagueTier.iconUrls?.small ?? null }
          : null,
    }));
  } catch (error) {
    console.warn(`[players] member list of ${clanTag} read from the saved players: ${(error as Error).message}`);
    // Players saved before the other clans were tracked have no clan: they are of the main clan.
    const tags = clanTag === untaggedClanTag() ? [clanTag, null] : [clanTag];
    const saved = await PlayerModel.find({ inClan: true, clanTag: { $in: tags } }).lean();
    return saved.map((p) => ({
      tag: p.tag,
      clanTag,
      name: p.name,
      role: ROLES[p.role ?? ''] ?? 'member',
      townHall: p.townHallLevel ?? 0,
      trophies: p.trophies ?? 0,
      league: p.league?.id && p.league.name ? { id: p.league.id, name: p.league.name, iconUrl: p.league.iconUrl ?? null } : null,
    }));
  }
}

/** The last {@link STATS_WINDOW} ended wars of a clan (the main one by default) with players, most recent first. */
export async function statsWindowWars(now = new Date(), clanTag = env().CLAN_TAG): Promise<War[]> {
  return WarModel.find({
    ...(clanTag ? { clanTag } : {}),
    $or: [{ state: 'warEnded' }, { endTime: { $lt: now } }],
    'clan.members.0': { $exists: true },
    // A war whose members' attacks were never read is left out, not counted as all missed.
    ...KNOWN_MEMBER_ATTACKS,
  })
    .sort({ endTime: -1 })
    .limit(STATS_WINDOW)
    .lean();
}

function warOutcome(war: War): WarOutcome {
  return outcome(
    { stars: war.clan.stars, destruction: war.clan.destructionPercentage },
    { stars: war.opponent.stars, destruction: war.opponent.destructionPercentage },
  );
}

/** The wars of a player among `wars` (most recent first). */
export function playerWars(tag: string, wars: War[]): PlayerWarRow[] {
  const rows: PlayerWarRow[] = [];
  for (const war of wars) {
    const p = war.clan.members.find((m) => m.tag === tag);
    if (!p) continue;
    rows.push({
      warId: war.warKey,
      clanTag: war.clanTag,
      date: war.endTime.toISOString(),
      opponent: war.opponent.name,
      result: warOutcome(war),
      townHall: p.townhallLevel,
      mapPosition: p.mapPosition,
      attacksUsed: p.attacks.length,
      attacksAvailable: war.attacksPerMember,
      stars: p.attacks.reduce((sum, a) => sum + a.stars, 0),
      averageDestruction: round(average(p.attacks.map((a) => a.destructionPercentage))),
    });
  }
  return rows;
}

/** Wars of the alliance the statistics look at. */
interface AllianceWars {
  /** The last {@link STATS_WINDOW} wars with players of each clan, most recent first. */
  windows: Map<string, War[]>;
  /** Every war with players of the clans ended since the oldest of the windows, most recent first. */
  all: War[];
}

async function allianceWars(now: Date): Promise<AllianceWars> {
  const tags = allianceClanTags();
  const windows = new Map(await Promise.all(tags.map(async (tag) => [tag, await statsWindowWars(now, tag)] as const)));
  const oldest = [...windows.values()].flatMap((wars) => wars.at(-1)?.endTime ?? []);
  if (!oldest.length) return { windows, all: [] };
  const all = await WarModel.find({
    clanTag: { $in: tags },
    endTime: { $gte: new Date(Math.min(...oldest.map((d) => d.getTime()))) },
    $or: [{ state: 'warEnded' }, { endTime: { $lt: now } }],
    'clan.members.0': { $exists: true },
    ...KNOWN_MEMBER_ATTACKS,
  })
    .sort({ endTime: -1 })
    .lean();
  return { windows, all };
}

/**
 * The wars a member's statistics look at: every war of the three clans ended since the oldest of
 * the last {@link STATS_WINDOW} wars of the clan they are in now (all of them when that clan has
 * none yet), so wars played in any clan of the alliance count. `total`: the wars of
 * their clan in that time, the reference of the attendance.
 */
function memberWindow(clanTag: string, wars: AllianceWars): { wars: War[]; total: number } {
  const own = wars.windows.get(clanTag) ?? [];
  const since = own.at(-1)?.endTime;
  return { wars: since ? wars.all.filter((w) => w.endTime >= since) : wars.all, total: own.length };
}

function memberStats(member: ClanMember, alliance: AllianceWars): MemberStatsRow {
  const { wars, total } = memberWindow(member.clanTag, alliance);
  const played = playerWars(member.tag, wars);
  const attacks = wars.flatMap((w) => w.clan.members.filter((m) => m.tag === member.tag)).flatMap((m) => m.attacks);
  // Defenses: the opponents' attacks against the player's base.
  const received = wars.flatMap((w) => w.opponent.members.flatMap((m) => m.attacks)).filter((a) => a.defenderTag === member.tag);
  return {
    ...member,
    warsPlayed: played.length,
    warsTotal: total,
    // Wars played in any clan, out of the wars of their clan (a player who moved may have played more).
    attendance: Math.min(100, percentage(played.length, total)),
    attacksAvailable: played.reduce((sum, w) => sum + w.attacksAvailable, 0),
    attacksUsed: attacks.length,
    totalStars: attacks.reduce((sum, a) => sum + a.stars, 0),
    averageStars: round(average(attacks.map((a) => a.stars)), 2),
    threeStarRate: percentage(attacks.filter((a) => a.stars === 3).length, attacks.length),
    averageDestruction: round(average(attacks.map((a) => a.destructionPercentage))),
    defenses: received.length,
    averageStarsConceded: round(average(received.map((a) => a.stars)), 2),
    threeStarsConcededRate: percentage(received.filter((a) => a.stars === 3).length, received.length),
    averageDestructionConceded: round(average(received.map((a) => a.destructionPercentage))),
  };
}

/**
 * `GET /players`: a page of the members of the clans of the alliance with their war statistics over
 * the wars they played in any of the three clans ({@link memberWindow}).
 */
export async function listMemberStats(query: TableQuery, now = new Date()): Promise<MemberStatsPage> {
  const [rosters, alliance] = await Promise.all([Promise.all(allianceClanTags().map(clanMembers)), allianceWars(now)]);
  // A player who moved between two reads of the clans is listed once, in the first clan.
  const seen = new Set<string>();
  const rows = rosters.flatMap((members) =>
    members.filter((m) => !seen.has(m.tag) && seen.add(m.tag)).map((m) => memberStats(m, alliance)),
  );
  const wars = alliance.windows.get(allianceClanTags()[0] ?? '') ?? [];
  const leagues = new Map<number, string>();
  for (const m of rows) if (m.league) leagues.set(m.league.id, m.league.name);
  return {
    ...queryTable(rows, MEMBER_STATS_TABLE, query),
    summary: {
      members: rows.length,
      warsTotal: wars.length,
      leagues: [...leagues].sort((a, b) => b[0] - a[0]).map(([id, name]) => ({ id, name })),
    },
  };
}

/** A member with their war statistics and their wars, most recent first (`GET /players/{tag}/stats`). */
export type MemberStatsDetail = MemberStatsRow & { history: PlayerWarRow[] };

/** The clan of the alliance a player is in now, with their data; `null` when in none of them. */
async function findMember(tag: string): Promise<ClanMember | null> {
  for (const clanTag of allianceClanTags()) {
    const member = (await clanMembers(clanTag)).find((m) => m.tag === tag);
    if (member) return member;
  }
  return null;
}

/**
 * `GET /players/{tag}/stats`: the war statistics of a member of the alliance over the wars they played
 * in any of the three clans ({@link memberWindow}), with those wars; `null` when the player is in
 * none of the clans.
 */
export async function getMemberStats(tag: string, now = new Date()): Promise<MemberStatsDetail | null> {
  const [member, alliance] = await Promise.all([findMember(tag), allianceWars(now)]);
  if (!member) return null;
  return { ...memberStats(member, alliance), history: playerWars(tag, memberWindow(member.clanTag, alliance).wars) };
}

/**
 * `GET /players/{tag}/wars`: a page of the wars a player played in any clan of the alliance
 * ({@link memberWindow} of their clan; of the main clan for a player in none of them).
 */
export async function listPlayerWars(tag: string, query: TableQuery, now = new Date()): Promise<TablePage<PlayerWarRow>> {
  const [member, alliance] = await Promise.all([findMember(tag), allianceWars(now)]);
  const clanTag = member?.clanTag ?? untaggedClanTag() ?? '';
  return queryTable(playerWars(tag, memberWindow(clanTag, alliance).wars), PLAYER_WARS_TABLE, query);
}
