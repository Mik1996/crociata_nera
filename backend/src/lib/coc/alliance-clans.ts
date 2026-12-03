import { z } from 'zod';
import { env } from '@/lib/config/env';
import { MessageKey } from '@/lib/http/message-key';
import { parseQuery } from '@/lib/validation/parse';

/**
 * Clans of the alliance: Crociata Nera (the main clan, `CLAN_TAG`), Crociata Rossa and Crociata
 * d'Oro. The backend saves the wars, CWL, Raid Weekends, members and donations of all of them, and
 * awards the commendations to their players. The clan pages show the main clan unless `?clan=` asks
 * for another one; the Statistics page and the Players page show all of them.
 */
export const ALLIANCE_CLAN_TAGS: readonly string[] = ['#2J8JVVCLC', '#2JU8RPR2G', '#2RRYUGQYJ'];

/** Names of the clans of the alliance (searched by the text filters of the CWL line-up). */
export const ALLIANCE_CLAN_NAMES: Readonly<Record<string, string>> = {
  '#2J8JVVCLC': 'Crociata Nera',
  '#2JU8RPR2G': 'Crociata Rossa',
  '#2RRYUGQYJ': "Crociata d'Oro",
};

/**
 * `?clan=` of the site's clan pages for the allied clans (their colour). Same values as
 * `ALLIED_CLANS` in the frontend (`src/app/core/config/alliance-clans.ts`).
 */
export const ALLIED_CLAN_PAGE_PARAMS: Readonly<Record<string, 'red' | 'gold'>> = {
  '#2JU8RPR2G': 'red',
  '#2RRYUGQYJ': 'gold',
};

/**
 * `?clan=` of the site's clan pages for a clan of the alliance: `black` for the main clan, the colour
 * of an allied clan. Always given in links: a page without it shows the visitor's own clan.
 */
export function clanPageParam(clanTag: string): 'black' | 'red' | 'gold' {
  return clanTag === primaryClanTag() ? 'black' : (ALLIED_CLAN_PAGE_PARAMS[clanTag] ?? 'black');
}

/** The main clan (`CLAN_TAG`), whose data the pages show; `null` when not configured. */
export function primaryClanTag(): string | null {
  return env().CLAN_TAG ?? null;
}

/** The clans of the alliance, the main one (`CLAN_TAG`) first. */
export function allianceClanTags(): string[] {
  const primary = primaryClanTag();
  return [...new Set([...(primary ? [primary] : []), ...ALLIANCE_CLAN_TAGS])];
}

/**
 * Suffix of the commendation periods of a clan: none for the main clan (keys saved before the
 * other clans were tracked stay valid), `@<tag>` for the others (`month:2026-11@#2JU8RPR2G`).
 */
export function periodSuffix(clanTag: string): string {
  return clanTag === primaryClanTag() ? '' : `@${clanTag}`;
}

/**
 * `?clan=<tag>` of the clan pages (current war, history, CWL, Raid Weekends): one of the clans of
 * the alliance (`#` encoded as `%23`, case-insensitive), the main one when left out.
 */
export const clanQuerySchema = z.object({
  clan: z
    .string()
    .transform((tag) => tag.trim().toUpperCase())
    .refine((tag) => allianceClanTags().includes(tag), MessageKey.INVALID_FIELD)
    .optional(),
});

/** Description of `?clan=` in the OpenAPI document. */
export const CLAN_QUERY_DOC = {
  description: "Tag of a clan of the alliance (`%23` for `#`): Crociata Nera (default), Rossa or d'Oro.",
  example: '%232JU8RPR2G',
} as const;

/** The clan asked by `?clan=` (400 when not of the alliance); the main clan (`CLAN_TAG`) when left out. */
export function requestedClan(request: Request): string | undefined {
  return parseQuery(request, clanQuerySchema).clan ?? primaryClanTag() ?? undefined;
}
