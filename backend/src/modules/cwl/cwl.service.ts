import { env } from '@/lib/config/env';
import { throwException } from '@/lib/http/api-error';
import { MessageKey } from '@/lib/http/message-key';
import { CwlSeasonModel } from './cwl.model';

/** A Clan War League as the API names it (e.g. `{ id: 48000015, name: 'Master League I' }`). */
export interface CwlLeague {
  id: number;
  name: string;
}

export interface CwlSeasonSummary {
  season: string;
  state: string;
  /** League the season was played in; `null` when not recorded. */
  league: CwlLeague | null;
  lastSyncedAt: string;
}

/** Group and wars of a season, in the formats of the Clash of Clans API. */
export interface CwlSeasonDetail extends CwlSeasonSummary {
  clanTag: string;
  clans: unknown[];
  rounds: { warTags: string[] }[];
  /** `GET /clanwarleagues/wars/{warTag}` responses, each with its `warTag`. */
  wars: Record<string, unknown>[];
}

/** Filter on a clan of the alliance (`?clan=`), the main one (`CLAN_TAG`) by default. */
const clanFilter = (clanTag: string | undefined) => (clanTag ? { clanTag } : {});

/** Saved seasons of a clan (the main one by default), most recent first. */
export async function listCwlSeasons(limit = 12, clanTag: string | undefined = env().CLAN_TAG): Promise<CwlSeasonSummary[]> {
  const seasons = await CwlSeasonModel.find(clanFilter(clanTag)).sort({ season: -1 }).limit(limit).select('season state league lastSyncedAt');
  return seasons.map((s) => ({ season: s.season, state: s.state, league: leagueOf(s.league), lastSyncedAt: s.lastSyncedAt.toISOString() }));
}

export async function getCwlSeason(season: string, clanTag: string | undefined = env().CLAN_TAG): Promise<CwlSeasonDetail> {
  const doc = await CwlSeasonModel.findOne({ ...clanFilter(clanTag), season });
  if (!doc) throwException(404, MessageKey.CWL_SEASON_NOT_FOUND);
  const plain = doc.toObject();
  return {
    season: plain.season,
    state: plain.state,
    league: leagueOf(plain.league),
    lastSyncedAt: plain.lastSyncedAt.toISOString(),
    clanTag: plain.clanTag,
    clans: plain.clans,
    rounds: plain.rounds.map((r) => ({ warTags: r.warTags })),
    wars: plain.wars.map((w) => ({ ...(w.war as Record<string, unknown>), warTag: w.warTag })),
  };
}

function leagueOf(league: { id: number; name: string } | null | undefined): CwlLeague | null {
  return league ? { id: league.id, name: league.name } : null;
}
