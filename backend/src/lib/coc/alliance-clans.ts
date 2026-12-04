import { z } from 'zod';
import { env } from '@/lib/config/env';
import { connectToDatabase } from '@/lib/db/mongoose';
import { MessageKey } from '@/lib/http/message-key';
import { parseQuery } from '@/lib/validation/parse';
import { type ClanLook, ClanModel, type ClanRole, ClanStatus, migrateAllianceClans } from '@/modules/clans/clan.model';

/**
 * Clans of the alliance: the main clan (`CLAN_TAG`) and the clans the administrators added
 * (`Clans`). The backend saves the wars, CWL, Raid Weekends, members and donations of the active
 * ones and awards the commendations to their players; an archived clan keeps its data (history,
 * statistics of its periods) but is no longer read. The clan pages show the main clan unless
 * `?clan=` asks for another one; the Statistics page and the Players page show all of them.
 *
 * The registry is read once per process ({@link ensureClanRegistry}: route handlers, scheduler,
 * Telegram) and kept on `globalThis`, so every part of the server sees the same clans; a change of
 * the clans reloads it ({@link reloadClanRegistry}). Its readers are synchronous.
 */

/** A clan of the registry, as the server uses it. */
export interface AllianceClan {
  tag: string;
  name: string;
  slug: string;
  look: ClanLook;
  status: ClanStatus;
  roles: ClanRole[];
  trackedSince: Date;
  legacy: boolean;
  /** The main clan (`CLAN_TAG`). */
  main: boolean;
}

interface RegistryState {
  /** Every clan, active and archived: the main one first, then by `order`. */
  clans: AllianceClan[] | null;
  loading: Promise<void> | null;
  warned: boolean;
}

const globalState = globalThis as typeof globalThis & { __clanRegistry?: RegistryState };
const state: RegistryState = (globalState.__clanRegistry ??= { clans: null, loading: null, warned: false });

/**
 * Reads the registry if it has not been read yet (first call: registers the clans followed before
 * it, `migrateAllianceClans`). Never throws: while the database cannot be read, the readers know the
 * main clan only, and the next call tries again.
 */
export async function ensureClanRegistry(): Promise<void> {
  if (state.clans) return;
  state.loading ??= (async () => {
    await connectToDatabase();
    await migrateAllianceClans();
    await load();
  })()
    .catch((error: unknown) => console.error('[clans] registry not read:', (error as Error).message))
    .finally(() => (state.loading = null));
  await state.loading;
}

/** Reads the registry again (after a change of the clans). */
export async function reloadClanRegistry(): Promise<void> {
  await connectToDatabase();
  await load();
}

async function load(): Promise<void> {
  const mainTag = primaryClanTag();
  const docs = await ClanModel.find().sort({ order: 1, createdAt: 1 }).lean();
  const clans = docs.map(
    (d): AllianceClan => ({
      tag: d.tag,
      name: d.name,
      slug: d.slug,
      look: d.look as ClanLook,
      // The main clan is always followed.
      status: d.tag === mainTag ? ClanStatus.ACTIVE : (d.status as ClanStatus),
      roles: (d.roles ?? []) as ClanRole[],
      trackedSince: d.trackedSince,
      legacy: !!d.legacy,
      main: d.tag === mainTag,
    }),
  );
  if (mainTag && !clans.some((c) => c.main)) clans.push(fallbackMain(mainTag));
  state.clans = clans.sort((a, b) => Number(b.main) - Number(a.main));
  state.warned = false;
}

/** The main clan while it is missing from the registry (not read yet, or not saved). */
function fallbackMain(tag: string): AllianceClan {
  return {
    tag,
    name: tag,
    slug: 'main',
    look: 'black',
    status: ClanStatus.ACTIVE,
    roles: [],
    trackedSince: new Date(0),
    legacy: false,
    main: true,
  };
}

/** Every clan of the registry, active and archived, the main one first. */
export function knownClans(): AllianceClan[] {
  if (state.clans) return state.clans;
  if (!state.warned) {
    state.warned = true;
    console.warn('[clans] registry not read yet: only the main clan is known');
  }
  const main = primaryClanTag();
  return main ? [fallbackMain(main)] : [];
}

/** The clans followed now (read by the scheduler, giving access to the site), the main one first. */
export function activeClans(): AllianceClan[] {
  return knownClans().filter((c) => c.status === ClanStatus.ACTIVE);
}

/** Tags of the clans followed now, the main one (`CLAN_TAG`) first. */
export function allianceClanTags(): string[] {
  return activeClans().map((c) => c.tag);
}

/** Tags of every clan of the registry, archived ones included (their saved data stay readable). */
export function knownClanTags(): string[] {
  return knownClans().map((c) => c.tag);
}

/** A clan of the registry by tag, archived ones included. */
export function clanOf(clanTag: string): AllianceClan | undefined {
  return knownClans().find((c) => c.tag === clanTag);
}

/** Name of a clan of the registry (as last read from the game); its tag when unknown. */
export function clanName(clanTag: string): string {
  return clanOf(clanTag)?.name ?? clanTag;
}

/** Place of a clan in the order of the registry (sorting columns); unknown clans last. */
export function clanRank(clanTag: string): number {
  const index = knownClanTags().indexOf(clanTag);
  return index < 0 ? Number.MAX_SAFE_INTEGER : index;
}

/** The active clan with a role (the first one), if any. */
export function clanWithRole(role: ClanRole): string | null {
  return activeClans().find((c) => c.roles.includes(role))?.tag ?? null;
}

/**
 * `?clan=` of the site's clan pages for a clan of the alliance: its slug (`black`, `red`, `gold`
 * for the clans of Crociata Nera's site). Always given in links: a page without it shows the
 * visitor's own clan.
 */
export function clanPageParam(clanTag: string): string {
  return clanOf(clanTag)?.slug ?? clanOf(primaryClanTag() ?? '')?.slug ?? 'main';
}

/** The main clan (`CLAN_TAG`), whose data the pages show; `null` when not configured. */
export function primaryClanTag(): string | null {
  return env().CLAN_TAG ?? null;
}

/**
 * The clan whose data were saved before the site followed more than one clan (`legacy`): players
 * and donations without a clan are its own, and its commendation periods have no suffix.
 */
export function legacyClanTag(): string | null {
  return knownClans().find((c) => c.legacy)?.tag ?? null;
}

/**
 * The clan of the documents saved without one (players, donations, profiles saved before the site
 * followed more than one clan): the {@link legacyClanTag}, the main clan without it.
 */
export function untaggedClanTag(): string | null {
  return legacyClanTag() ?? primaryClanTag();
}

/**
 * Suffix of the commendation periods of a clan: none for the {@link legacyClanTag} (keys saved
 * before the other clans were tracked stay valid), `@<tag>` for the others (`month:2026-11@#2JU8RPR2G`).
 */
export function periodSuffix(clanTag: string): string {
  return clanTag === legacyClanTag() ? '' : `@${clanTag}`;
}

/**
 * `?clan=<tag>` of the clan pages (current war, history, CWL, Raid Weekends): a clan of the
 * registry, archived ones included (`#` encoded as `%23`, case-insensitive), the main one when left
 * out.
 */
export const clanQuerySchema = z.object({
  clan: z
    .string()
    .transform((tag) => tag.trim().toUpperCase())
    .refine((tag) => knownClanTags().includes(tag), MessageKey.INVALID_FIELD)
    .optional(),
});

/** Description of `?clan=` in the OpenAPI document. */
export const CLAN_QUERY_DOC = {
  description: 'Tag of a clan of the alliance (`%23` for `#`), archived ones included; the main clan (`CLAN_TAG`) when left out.',
  example: '%232JU8RPR2G',
} as const;

/** The clan asked by `?clan=` (400 when not of the alliance); the main clan (`CLAN_TAG`) when left out. */
export function requestedClan(request: Request): string | undefined {
  return parseQuery(request, clanQuerySchema).clan ?? primaryClanTag() ?? undefined;
}
