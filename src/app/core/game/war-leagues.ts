import { ClanLeague } from '../models';

/**
 * Clan War Leagues, lowest first, as the API names them. Their ids follow the same order
 * (`48000001` Bronze League III … `48000022` Legend League), so promotions are read from the ids.
 */
export const WAR_LEAGUES: readonly ClanLeague[] = [
  ...['Bronze', 'Silver', 'Gold', 'Crystal', 'Master', 'Champion', 'Titan'].flatMap((family) =>
    ['III', 'II', 'I'].map((division) => `${family} League ${division}`),
  ),
  'Legend League',
].map((name, i) => ({ id: 48_000_001 + i, name }));

/** How a season ended for the clan, from its league and the league of the season after it. */
export type CwlOutcome = 'promoted' | 'demoted' | 'stayed';

/** `null` when one of the two leagues is unknown. */
export function cwlOutcome(league: ClanLeague | null | undefined, next: ClanLeague | null | undefined): CwlOutcome | null {
  if (!league || !next) return null;
  return next.id > league.id ? 'promoted' : next.id < league.id ? 'demoted' : 'stayed';
}

/** The league `steps` places above (negative: below) another one, within the known leagues. */
export function warLeagueStep(league: ClanLeague, steps: number): ClanLeague {
  const index = WAR_LEAGUES.findIndex((l) => l.id === league.id);
  if (index < 0) return league;
  return WAR_LEAGUES[Math.min(WAR_LEAGUES.length - 1, Math.max(0, index + steps))];
}

const FAMILY_KEYS: Readonly<Record<string, string>> = {
  Bronze: 'bronze',
  Silver: 'silver',
  Gold: 'gold',
  Crystal: 'crystal',
  Master: 'master',
  Champion: 'champion',
  Titan: 'titan',
  Legend: 'legend',
};

/** Translation of a league name: key `cwl.league.tier.<family>` with its `division` (`I`, `II`, `III`). */
export interface WarLeagueLabel {
  key: string;
  division: string;
}

/**
 * The API writes league names in English only (`Master League I`): key and division to translate
 * it; `null` for a name it does not know (shown as it is).
 */
export function warLeagueLabel(name: string | undefined): WarLeagueLabel | null {
  const match = /^(\S+) League(?: (I{1,3}))?$/.exec(name?.trim() ?? '');
  const family = match?.[1] ? FAMILY_KEYS[match[1]] : undefined;
  return family ? { key: `cwl.league.tier.${family}`, division: match![2] ?? '' } : null;
}
