import { cocDate } from '@/lib/coc/coc-date';
import { allianceClanTags, periodSuffix } from '@/lib/coc/alliance-clans';
import { CwlSeasonModel } from '@/modules/cwl/cwl.model';
import { ongoingSeason } from '@/modules/donations/donation.service';
import { latestLegendSeason } from '@/modules/legends/legend-season.service';
import { RaidSeasonModel } from '@/modules/raids/raid.model';
import { monthOf } from '@/modules/wars/history.service';
import { WarModel } from '@/modules/wars/war.model';
import { CommendationAwardModel } from './commendation-award.model';
import { CommendationTier, WAR_COMMENDATION_TYPES } from './commendation-rules';
import { previousMonth } from './commendation-sync.service';

/** A start and an end (ISO 8601). */
export interface TimeRange {
  startTime: string;
  endTime: string;
}

/** The commendations a player holds now, with the end of the war each one-off war medal was last earned in. */
export interface CurrentPlayerCommendations {
  tag: string;
  items: { type: string; tier: CommendationTier | null }[];
  warEnds: Record<string, string>;
}

/**
 * The commendations held now by the players of the clans of the alliance (`GET /commendations/current`),
 * with the period of each kind. Read from the saved awards (frozen when each period closed), so the
 * players of Crociata Rossa and d'Oro get theirs as the ones of Crociata Nera.
 */
export interface CurrentCommendations {
  /** Last completed month (`YYYY-MM`, Italian time zone): the month commendations. */
  month: string;
  /** Last ended Raid Weekend with its members (`capitalRaider`). */
  raidWeekend: TimeRange | null;
  /** Last ended Clan War League season, `YYYY-MM`. */
  cwlSeason: string | null;
  /** First battle day and end of the last war of that season. */
  cwlDates: TimeRange | null;
  /** Game season in progress, `YYYY-MM` (`donor`). */
  donationSeason: string | null;
  donationDates: TimeRange | null;
  /** Last processed Legend League season (`legendTop`). */
  legendSeason: { seasonId: string; endTime: string } | null;
  /** Players holding at least one commendation. */
  players: CurrentPlayerCommendations[];
}

const TIER_RANK: Record<CommendationTier, number> = { bronze: 1, silver: 2, gold: 3 };
const WAR_TYPES = new Set<string>(WAR_COMMENDATION_TYPES);

/** First battle day and end of the last war of a saved CWL season (`null` without wars). */
function cwlRange(wars: { war: unknown }[]): TimeRange | null {
  const times = wars.flatMap(({ war }) => {
    const { startTime, endTime } = (war ?? {}) as { startTime?: string; endTime?: string };
    const start = cocDate.safeParse(startTime);
    const end = cocDate.safeParse(endTime);
    return start.success && end.success ? [{ start: start.data, end: end.data }] : [];
  });
  if (!times.length) return null;
  const start = Math.min(...times.map((t) => t.start.getTime()));
  const end = Math.max(...times.map((t) => t.end.getTime()));
  return { startTime: new Date(start).toISOString(), endTime: new Date(end).toISOString() };
}

/**
 * The commendations of the current periods of every clan of the alliance: the last completed month,
 * the one-off war medals of the wars ended in it and in the month in progress, the last ended Raid
 * Weekend and CWL season of each clan, the game season in progress and the last Legend League season.
 * The periods shown are the main clan's (the first clan having one when it has none).
 */
export async function currentCommendations(now = new Date()): Promise<CurrentCommendations> {
  const month = previousMonth(now);
  const months = new Set([month, monthOf(now)]);
  const keys: string[] = [];
  /** End of the war of each `war:` period. */
  const warEnds = new Map<string, Date>();
  let raidWeekend: TimeRange | null = null;
  let cwl: { season: string; dates: TimeRange | null } | null = null;
  // Wars of the two months: they ended at most two months ago.
  const since = new Date(now.getTime() - 63 * 86_400_000);

  for (const clanTag of allianceClanTags()) {
    const suffix = periodSuffix(clanTag);
    keys.push(`month:${month}${suffix}`);

    const wars = await WarModel.find({ clanTag, state: 'warEnded', endTime: { $gte: since } }).select('warKey endTime').lean();
    for (const war of wars) {
      if (!months.has(monthOf(war.endTime))) continue;
      const key = `war:${war.warKey}${suffix}`;
      keys.push(key);
      warEnds.set(key, war.endTime);
    }

    const raid = await RaidSeasonModel.findOne({ clanTag, state: 'ended', hasMembers: true }).sort({ startTime: -1 }).select('startTime endTime').lean();
    if (raid) {
      keys.push(`raid:${raid.startTime.toISOString()}${suffix}`);
      raidWeekend ??= { startTime: raid.startTime.toISOString(), endTime: raid.endTime.toISOString() };
    }

    const season = await CwlSeasonModel.findOne({ clanTag, state: 'ended' }).sort({ season: -1 }).select('season wars').lean();
    if (season) {
      keys.push(`cwl:${season.season}${suffix}`);
      cwl ??= { season: season.season, dates: cwlRange(season.wars) };
    }
  }

  const donations = await ongoingSeason(now);
  if (donations) keys.push(`donations:${donations.season}`);
  const legends = await latestLegendSeason();
  if (legends) keys.push(`legends:${legends.seasonId}`);

  const players = new Map<string, CurrentPlayerCommendations>();
  for (const award of await CommendationAwardModel.find({ periodKey: { $in: keys } }).lean()) {
    const player = players.get(award.playerTag) ?? { tag: award.playerTag, items: [], warEnds: {} };
    players.set(award.playerTag, player);
    const tier = (award.tier ?? null) as CommendationTier | null;
    // One medal per kind: the highest tier (a one-off war medal earned in several wars counts once).
    const known = player.items.find((c) => c.type === award.type);
    if (!known) player.items.push({ type: award.type, tier });
    else if (known.tier && tier && TIER_RANK[tier] > TIER_RANK[known.tier]) known.tier = tier;
    const end = warEnds.get(award.periodKey);
    if (end && WAR_TYPES.has(award.type)) {
      const iso = end.toISOString();
      if (!player.warEnds[award.type] || player.warEnds[award.type]! < iso) player.warEnds[award.type] = iso;
    }
  }

  return {
    month,
    raidWeekend,
    cwlSeason: cwl?.season ?? null,
    cwlDates: cwl?.dates ?? null,
    donationSeason: donations?.season ?? null,
    donationDates: donations ? { startTime: donations.startTime, endTime: donations.endTime } : null,
    legendSeason: legends ? { seasonId: legends.seasonId, endTime: legends.endTime } : null,
    players: [...players.values()],
  };
}
