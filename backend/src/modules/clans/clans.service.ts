import { primaryClanTag, reloadClanRegistry } from '@/lib/coc/alliance-clans';
import { CocApiError } from '@/lib/coc/coc-client';
import { fromCocApi, liveClan } from '@/lib/coc/live-coc';
import { throwException } from '@/lib/http/api-error';
import { MessageKey } from '@/lib/http/message-key';
import { resetClanAccessCache } from '@/modules/access/clan-access.service';
import { ClanRecordsModel } from '@/modules/records/clan-records.model';
import { newClanImageKey, processClanImage, readClanImage, removeClanImage, saveClanImage } from './clan-image';
import {
  CLAN_IMAGE_SLOTS,
  type ClanImageRef,
  type ClanImageSlot,
  type ClanLook,
  ClanModel,
  type ClanRole,
  ClanStatus,
  MAX_ACTIVE_CLANS,
} from './clan.model';
import type { CreateClanInput, UpdateClanInput } from './clans.schemas';

/** A clan of the registry as the administrators manage it. */
export interface ClanView {
  tag: string;
  name: string;
  slug: string;
  look: ClanLook;
  colors: { base: string; accent: string } | null;
  order: number;
  status: ClanStatus;
  roles: ClanRole[];
  trackedSince: string;
  archivedAt: string | null;
  legacy: boolean;
  main: boolean;
  /** Badge of the game, as last read with the records; `null` until then. */
  badgeUrl: string | null;
  images: Record<ClanImageSlot, ClanImageRef | null>;
}

/** A clan of the registry as every visitor sees it (`GET /clans`): what the pages draw it with. */
export type PublicClan = Pick<ClanView, 'tag' | 'name' | 'slug' | 'look' | 'colors' | 'status' | 'main' | 'badgeUrl' | 'images'>;

/**
 * `GET /clans`: every clan of the registry, archived ones too (their pages stay), the main one
 * first, then in their order, with what the site draws them with: colours, pictures, badge.
 */
export async function listPublicClans(): Promise<PublicClan[]> {
  return (await listClans()).map(({ tag, name, slug, look, colors, status, main, badgeUrl, images }) => ({
    tag,
    name,
    slug,
    look,
    colors,
    status,
    main,
    badgeUrl,
    images,
  }));
}

/** A clan of the game, before it is added. */
export interface ClanLookup {
  tag: string;
  name: string;
  clanLevel: number;
  members: number;
  badgeUrl: string | null;
  /** Its state when it is already in the registry; `null` otherwise. */
  registered: ClanStatus | null;
}

type ClanDoc = Awaited<ReturnType<typeof findClans>>[number];

function findClans(filter: object = {}) {
  return ClanModel.find(filter).sort({ order: 1, createdAt: 1 }).lean();
}

function toView(doc: ClanDoc, badges: Map<string, string | null>): ClanView {
  const main = doc.tag === primaryClanTag();
  return {
    tag: doc.tag,
    name: doc.name,
    slug: doc.slug,
    look: doc.look as ClanLook,
    colors: doc.colors ? { base: doc.colors.base, accent: doc.colors.accent } : null,
    order: doc.order,
    status: main ? ClanStatus.ACTIVE : (doc.status as ClanStatus),
    roles: (doc.roles ?? []) as ClanRole[],
    trackedSince: doc.trackedSince.toISOString(),
    archivedAt: doc.archivedAt?.toISOString() ?? null,
    legacy: !!doc.legacy,
    main,
    badgeUrl: badges.get(doc.tag) ?? null,
    images: Object.fromEntries(
      CLAN_IMAGE_SLOTS.map((slot) => {
        const image = doc.images?.[slot];
        return [slot, image ? { key: image.key, width: image.width, height: image.height } : null];
      }),
    ) as ClanView['images'],
  };
}

async function badgesOf(tags: string[]): Promise<Map<string, string | null>> {
  const records = await ClanRecordsModel.find({ clanTag: { $in: tags } }).select('clanTag badgeUrl').lean();
  return new Map(records.map((r) => [r.clanTag, r.badgeUrl ?? null]));
}

/** `GET /admin/clans`: every clan of the registry, the main one first, then in their order. */
export async function listClans(): Promise<ClanView[]> {
  const docs = await findClans();
  const badges = await badgesOf(docs.map((d) => d.tag));
  return docs.map((d) => toView(d, badges)).sort((a, b) => Number(b.main) - Number(a.main));
}

async function viewOf(tag: string): Promise<ClanView> {
  const doc = await ClanModel.findOne({ tag }).lean();
  if (!doc) throwException(404, MessageKey.CLAN_NOT_FOUND);
  return toView(doc, await badgesOf([tag]));
}

/** After a change: every part of the server sees the clans as they are now. */
async function changed(): Promise<void> {
  await reloadClanRegistry();
  resetClanAccessCache();
}

/** Reads a clan of the game; 404 `CLAN_NOT_IN_GAME` when it does not exist, 502 when the API cannot answer. */
async function gameClan(tag: string): Promise<Record<string, unknown>> {
  try {
    return await liveClan(tag);
  } catch (error) {
    if (error instanceof CocApiError && error.status === 404) throwException(404, MessageKey.CLAN_NOT_IN_GAME);
    return fromCocApi(() => Promise.reject(error));
  }
}

/** `GET /admin/clans/lookup?tag=`: a clan of the game, to check the tag before adding it. */
export async function lookupClan(tag: string): Promise<ClanLookup> {
  const clan = await gameClan(tag);
  const registered = await ClanModel.findOne({ tag }).select('status').lean();
  const badge = clan['badgeUrls'] as { large?: string; medium?: string } | undefined;
  return {
    tag,
    name: String(clan['name'] ?? tag),
    clanLevel: Number(clan['clanLevel'] ?? 0),
    members: Number(clan['members'] ?? 0),
    badgeUrl: badge?.large ?? badge?.medium ?? null,
    registered: registered ? (registered.status as ClanStatus) : null,
  };
}

async function checkSlugFree(slug: string, tag: string | null): Promise<void> {
  if (await ClanModel.exists({ slug, ...(tag ? { tag: { $ne: tag } } : {}) })) throwException(409, MessageKey.CLAN_SLUG_TAKEN);
}

async function checkRoomForOneMore(): Promise<void> {
  const others = await ClanModel.countDocuments({ status: ClanStatus.ACTIVE, tag: { $ne: primaryClanTag() } });
  // The main clan is always followed, registered or not.
  if (others + 1 >= MAX_ACTIVE_CLANS) throwException(409, [{ key: MessageKey.CLAN_LIMIT_REACHED, params: { max: MAX_ACTIVE_CLANS } }]);
}

/**
 * `POST /admin/clans`: starts following a clan of the game, read from the API now (its name). What
 * closed before today is never announced nor awarded (`trackedSince`); its members already in it are
 * not newcomers.
 */
export async function createClan(input: CreateClanInput, now = new Date()): Promise<ClanView> {
  const existing = await ClanModel.findOne({ tag: input.tag }).select('status').lean();
  if (existing || input.tag === primaryClanTag()) throwException(409, MessageKey.CLAN_ALREADY_REGISTERED);
  await checkSlugFree(input.slug, null);
  await checkRoomForOneMore();
  const clan = await gameClan(input.tag);
  const last = await ClanModel.findOne().sort({ order: -1 }).select('order').lean();
  try {
    await ClanModel.create({
      tag: input.tag,
      name: String(clan['name'] ?? input.tag),
      slug: input.slug,
      look: input.look,
      colors: input.look === 'custom' ? input.colors : null,
      order: (last?.order ?? 0) + 1,
      status: ClanStatus.ACTIVE,
      roles: [...new Set(input.roles)],
      trackedSince: now,
      archivedAt: null,
      legacy: false,
    });
  } catch (error) {
    // Two administrators adding at once: the unique indexes decide.
    if ((error as { code?: number }).code === 11000) throwException(409, MessageKey.CLAN_ALREADY_REGISTERED);
    throw error;
  }
  await changed();
  return viewOf(input.tag);
}

/** `PATCH /admin/clans/{tag}`: slug, look, colours or roles of a clan (the main one too). */
export async function updateClan(tag: string, input: UpdateClanInput): Promise<ClanView> {
  const doc = await ClanModel.findOne({ tag }).lean();
  if (!doc) throwException(404, MessageKey.CLAN_NOT_FOUND);
  if (input.slug) await checkSlugFree(input.slug, tag);
  const look = input.look ?? (doc.look as ClanLook);
  const colors = look === 'custom' ? (input.colors ?? doc.colors ?? null) : null;
  if (look === 'custom' && !colors) throwException(400, [{ key: MessageKey.INVALID_FIELD, field: 'colors' }]);
  await ClanModel.updateOne(
    { tag },
    {
      $set: {
        ...(input.slug ? { slug: input.slug } : {}),
        look,
        colors,
        ...(input.roles ? { roles: [...new Set(input.roles)] } : {}),
      },
    },
  );
  await changed();
  return viewOf(tag);
}

/** `PUT /admin/clans/order`: the order of every clan but the main one (always first). */
export async function reorderClans(tags: string[]): Promise<ClanView[]> {
  const others = (await ClanModel.find({ tag: { $ne: primaryClanTag() } }).select('tag').lean()).map((c) => c.tag);
  const same = tags.length === others.length && new Set(tags).size === tags.length && tags.every((t) => others.includes(t));
  if (!same) throwException(400, [{ key: MessageKey.CLAN_ORDER_NOT_VALID, field: 'tags' }]);
  await ClanModel.bulkWrite(tags.map((tag, i) => ({ updateOne: { filter: { tag }, update: { $set: { order: i + 1 } } } })));
  await changed();
  return listClans();
}

/**
 * `POST /admin/clans/{tag}/archive`: stops following a clan. Its data stay (history, statistics, its
 * pages); it is no longer read, gives no access to the site and gets no announcements.
 */
export async function archiveClan(tag: string, now = new Date()): Promise<ClanView> {
  if (tag === primaryClanTag()) throwException(409, MessageKey.MAIN_CLAN_NOT_ARCHIVABLE);
  const write = await ClanModel.updateOne({ tag, status: ClanStatus.ACTIVE }, { $set: { status: ClanStatus.ARCHIVED, archivedAt: now } });
  if (!write.matchedCount && !(await ClanModel.exists({ tag }))) throwException(404, MessageKey.CLAN_NOT_FOUND);
  await changed();
  return viewOf(tag);
}

/**
 * `POST /admin/clans/{tag}/restore`: follows an archived clan again, from now on (`trackedSince`):
 * what closed while it was archived is neither awarded nor announced.
 */
export async function restoreClan(tag: string, now = new Date()): Promise<ClanView> {
  const doc = await ClanModel.findOne({ tag }).select('status').lean();
  if (!doc) throwException(404, MessageKey.CLAN_NOT_FOUND);
  if (doc.status === ClanStatus.ARCHIVED) {
    await checkRoomForOneMore();
    await ClanModel.updateOne({ tag, status: ClanStatus.ARCHIVED }, { $set: { status: ClanStatus.ACTIVE, archivedAt: null, trackedSince: now } });
    await changed();
  }
  return viewOf(tag);
}

/** `PUT /admin/clans/{tag}/images/{slot}`: a new picture of a clan (checked and re-encoded). */
export async function setClanImage(tag: string, slot: ClanImageSlot, upload: Buffer): Promise<ClanView> {
  const doc = await ClanModel.findOne({ tag }).select('images').lean();
  if (!doc) throwException(404, MessageKey.CLAN_NOT_FOUND);
  const image = await processClanImage(slot, upload);
  const key = newClanImageKey();
  await saveClanImage(key, image);
  await ClanModel.updateOne({ tag }, { $set: { [`images.${slot}`]: { key, width: image.width, height: image.height } } });
  const old = doc.images?.[slot]?.key;
  if (old) await removeClanImage(old);
  await changed();
  return viewOf(tag);
}

/** `DELETE /admin/clans/{tag}/images/{slot}`: removes a picture (the site falls back on its defaults). */
export async function deleteClanImage(tag: string, slot: ClanImageSlot): Promise<ClanView> {
  const doc = await ClanModel.findOne({ tag }).select('images').lean();
  if (!doc) throwException(404, MessageKey.CLAN_NOT_FOUND);
  const old = doc.images?.[slot]?.key;
  if (old) {
    await ClanModel.updateOne({ tag }, { $set: { [`images.${slot}`]: null } });
    await removeClanImage(old);
    await changed();
  }
  return viewOf(tag);
}

/** `GET /clan-images/{key}/{variant}`: a variant of a picture, or `null`. */
export function readClanPicture(key: string, variant: string) {
  return readClanImage(key, variant);
}

/**
 * Keeps the name of a clan as the game gives it (read by the scheduler with its member list): the
 * registry shows it where the game cannot be read and in the texts.
 */
export async function refreshClanName(tag: string, name: string | undefined): Promise<void> {
  if (!name) return;
  const write = await ClanModel.updateOne({ tag, name: { $ne: name } }, { $set: { name } });
  if (write.modifiedCount) await reloadClanRegistry();
}
