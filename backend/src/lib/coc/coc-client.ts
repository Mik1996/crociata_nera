import { env } from '../config/env';

/** Error of the Clash of Clans API, with Supercell's `reason` (e.g. `accessDenied.invalidIp`). */
export class CocApiError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
    message: string,
  ) {
    super(message);
    this.name = 'CocApiError';
  }

  /** The clan war log is private: current war and war log are not readable. */
  get isPrivateWarLog(): boolean {
    return this.status === 403 && this.reason === 'accessDenied';
  }
}

const TIMEOUT_MS = 10_000;

/**
 * Minimal server-side client of the official API. The token is read from the environment
 * and never leaves the backend. Responses are returned as `unknown`: callers validate them.
 */
export function cocGet(path: string): Promise<unknown> {
  return cocRequest(path);
}

/** `POST` with a JSON body (only `verifytoken` needs it). */
export function cocPost(path: string, body: unknown): Promise<unknown> {
  return cocRequest(path, body);
}

async function cocRequest(path: string, body?: unknown): Promise<unknown> {
  const { COC_API_TOKEN, COC_API_BASE_URL } = env();
  if (!COC_API_TOKEN) throw new CocApiError(0, 'config.missingToken', 'COC_API_TOKEN is not set');

  let response: Response;
  try {
    response = await fetch(`${COC_API_BASE_URL}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        Authorization: `Bearer ${COC_API_TOKEN}`,
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    });
  } catch (error) {
    throw new CocApiError(0, 'network', `Clash of Clans API unreachable: ${(error as Error).message}`);
  }

  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const { reason = 'unknown', message = response.statusText } = (result ?? {}) as { reason?: string; message?: string };
    throw new CocApiError(response.status, reason, message);
  }
  return result;
}

const clanPath = (clanTag: string) => `/clans/${encodeURIComponent(clanTag)}`;

/** `GET /clans/{tag}`: clan details and member list. */
export function fetchClan(clanTag: string): Promise<unknown> {
  return cocGet(clanPath(clanTag));
}

/** `GET /clans/{tag}/currentwar`. */
export function fetchCurrentWar(clanTag: string): Promise<unknown> {
  return cocGet(`${clanPath(clanTag)}/currentwar`);
}

/** `GET /clans/{tag}/warlog`: summaries of the latest wars (final result, stars, XP); `null`: every war. */
export function fetchWarLog(clanTag: string, limit: number | null = 10): Promise<unknown> {
  return cocGet(`${clanPath(clanTag)}/warlog${limit === null ? '' : `?limit=${limit}`}`);
}

/** `GET /clans/{tag}/currentwar/leaguegroup`: the Clan War League group of the season (404 outside CWL). */
export function fetchLeagueGroup(clanTag: string): Promise<unknown> {
  return cocGet(`${clanPath(clanTag)}/currentwar/leaguegroup`);
}

/** `GET /clanwarleagues/wars/{warTag}`: one war of the Clan War League. */
export function fetchLeagueWar(warTag: string): Promise<unknown> {
  return cocGet(`/clanwarleagues/wars/${encodeURIComponent(warTag)}`);
}

/**
 * `GET /clans/{tag}/capitalraidseasons`: Raid Weekends, most recent first. The API includes the
 * members (attacks, Capital Gold) only for the weekend in progress: the backend saves them.
 */
export function fetchRaidSeasons(clanTag: string, limit = 5): Promise<unknown> {
  return cocGet(`${clanPath(clanTag)}/capitalraidseasons?limit=${limit}`);
}

/** Location id of the worldwide ("International") rankings. */
export const GLOBAL_LOCATION_ID = 32000006;

/** `GET /locations/{id}/rankings/clans`: clan trophy rankings of a location (top 200). */
export function fetchClanRankings(locationId: number, limit = 200): Promise<unknown> {
  return cocGet(`/locations/${locationId}/rankings/clans?limit=${limit}`);
}

/** `GET /locations/{id}/rankings/capitals`: Clan Capital rankings of a location (top 200). */
export function fetchCapitalRankings(locationId: number, limit = 200): Promise<unknown> {
  return cocGet(`/locations/${locationId}/rankings/capitals?limit=${limit}`);
}

/** `GET /locations/{id}/rankings/players`: player trophy rankings of a location (top 200, season in progress). */
export function fetchPlayerRankings(locationId: number, limit = 200): Promise<unknown> {
  return cocGet(`/locations/${locationId}/rankings/players?limit=${limit}`);
}

/** Legend League (`/leagues`), whose seasons have final rankings. */
export const LEGEND_LEAGUE_ID = 29000022;

/**
 * `GET /leagues/29000022/seasons`: the ended Legend League seasons, oldest first, paged
 * (`v2-2026-10-26T05:00:00Z`: ids on a grid of four weeks that a week of break does not move, so an id
 * may come before the real end of its tournament).
 */
export function fetchLegendSeasons(after?: string): Promise<unknown> {
  return cocGet(`/leagues/${LEGEND_LEAGUE_ID}/seasons?limit=200${after ? `&after=${encodeURIComponent(after)}` : ''}`);
}

/** `GET /leagues/29000022/seasons/{id}`: final rankings of an ended Legend League season (limit 100–25000). */
export function fetchLegendSeasonRankings(seasonId: string, limit = 10000): Promise<unknown> {
  return cocGet(`/leagues/${LEGEND_LEAGUE_ID}/seasons/${encodeURIComponent(seasonId)}?limit=${limit}`);
}

/**
 * `GET /goldpass/seasons/current`: start and end of the game season in progress. Donations of
 * the clan members count over the season.
 */
export function fetchGoldPassSeason(): Promise<unknown> {
  return cocGet('/goldpass/seasons/current');
}

/** `GET /players/{tag}`: a player's profile. Throws {@link CocApiError} (404: unknown player). */
export function fetchPlayer(playerTag: string): Promise<unknown> {
  return cocGet(`/players/${encodeURIComponent(playerTag)}`);
}

/**
 * `POST /players/{tag}/verifytoken`: checks the player's API token, shown in the game under
 * Settings → More Settings. Only the owner of the account can read it, and it changes
 * regularly, so a match proves ownership. Throws {@link CocApiError} (404: unknown player).
 */
export async function verifyPlayerToken(playerTag: string, token: string): Promise<boolean> {
  const result = (await cocPost(`/players/${encodeURIComponent(playerTag)}/verifytoken`, { token })) as {
    status?: string;
  } | null;
  return result?.status === 'ok';
}
