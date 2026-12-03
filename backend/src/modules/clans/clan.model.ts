import { type HydratedDocument, type InferSchemaType, type Model, model, models, Schema } from 'mongoose';
import { env } from '@/lib/config/env';
import { ClanRosterModel } from '@/modules/access/clan-roster.model';
import { CommendationPeriodModel } from '@/modules/commendations/commendation-award.model';
import { PlayerModel } from '@/modules/commendations/player.model';
import { WarModel } from '@/modules/wars/war.model';

/** Looks a clan can wear: colours, crest and mascot of the site (presets for now). */
export const CLAN_LOOKS = ['black', 'red', 'gold'] as const;
export type ClanLook = (typeof CLAN_LOOKS)[number];

/** A clan followed by the site, or archived (its data stay, nothing new is read). */
export const ClanStatus = { ACTIVE: 'active', ARCHIVED: 'archived' } as const;
export type ClanStatus = (typeof ClanStatus)[keyof typeof ClanStatus];

/** Duties of a clan beyond being followed. */
export const ClanRole = {
  /** Where the players left out of the CWL line-up play the league. */
  CWL_OVERFLOW: 'cwlOverflow',
} as const;
export type ClanRole = (typeof ClanRole)[keyof typeof ClanRole];

/** `?clan=` of the site's clan pages: lower case letters, digits and dashes. */
export const CLAN_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * A clan of the alliance. The main clan is `CLAN_TAG` (it has a document too, for its slug and
 * look); the others are added and archived by the administrators.
 */
const clanSchema = new Schema(
  {
    /** Clash of Clans tag with its `#`, upper case. */
    tag: { type: String, required: true, unique: true },
    /** Name in the game, as last read (shown while the game cannot be read, searched by filters). */
    name: { type: String, required: true },
    /** `?clan=` of the clan pages; never changes the links already given (published posts). */
    slug: { type: String, required: true, unique: true, match: CLAN_SLUG },
    look: { type: String, enum: CLAN_LOOKS, required: true },
    /** Place among the other clans (the main clan is always first). */
    order: { type: Number, required: true, default: 0 },
    status: { type: String, enum: Object.values(ClanStatus), required: true, default: ClanStatus.ACTIVE },
    roles: { type: [String], enum: Object.values(ClanRole), default: [] },
    /** First read by the site: what closed before is never announced nor awarded. */
    trackedSince: { type: Date, required: true },
    archivedAt: { type: Date, default: null },
    /**
     * The clan whose data were saved before the site followed more than one clan: commendation
     * periods without the `@<tag>` suffix, players and donations without a clan, initial records.
     * One clan at most.
     */
    legacy: { type: Boolean, default: false },
  },
  { collection: 'Clans', timestamps: true, versionKey: false },
);
clanSchema.index({ legacy: 1 }, { unique: true, partialFilterExpression: { legacy: true } });

export type Clan = InferSchemaType<typeof clanSchema>;
export type ClanDocument = HydratedDocument<Clan>;

export const ClanModel: Model<Clan> = (models.Clan as Model<Clan>) ?? model<Clan>('Clan', clanSchema);

/** The clans followed by the site before the registry, when only their tags were in the code. */
const CLANS_BEFORE_REGISTRY = {
  main: { tag: '#2J8JVVCLC', name: 'Crociata Nera', slug: 'black', look: 'black' },
  allied: [
    { tag: '#2JU8RPR2G', name: 'Crociata Rossa', slug: 'red', look: 'red', order: 1, roles: [ClanRole.CWL_OVERFLOW] },
    { tag: '#2RRYUGQYJ', name: "Crociata d'Oro", slug: 'gold', look: 'gold', order: 2, roles: [] },
  ],
  /** Rossa and d'Oro were first read on 14 November 2026. */
  alliedSince: new Date('2026-11-14T00:00:00Z'),
} as const;

/**
 * Puts the main clan (`CLAN_TAG`) in the registry, and the clans the site followed before it:
 *
 * - the main clan with its old `?clan=` (`black` for Crociata Nera, `main` otherwise), followed since
 *   its first saved war; it is the `legacy` clan when commendation periods without a clan suffix
 *   exist (they were all of the main clan);
 * - Crociata Rossa and Crociata d'Oro, only where the site saved something of them (member list,
 *   players or wars: this site's database; a clan may have no war saved yet).
 *
 * Idempotent: clans already in the registry are left as they are.
 */
export async function migrateAllianceClans(now = new Date()): Promise<void> {
  const mainTag = env().CLAN_TAG;
  if (!mainTag) return;
  const before = CLANS_BEFORE_REGISTRY;
  const inserted: string[] = [];

  const firstWar = await WarModel.findOne({ clanTag: mainTag }).sort({ preparationStartTime: 1 }).select('preparationStartTime').lean();
  const unsuffixed = await CommendationPeriodModel.exists({ periodKey: /^(month|war|raid|cwl):[^@]*$/ });
  const legacyTaken = await ClanModel.exists({ legacy: true });
  const known = mainTag === before.main.tag ? before.main : { name: mainTag, slug: 'main', look: 'black' as const };
  const main = await ClanModel.updateOne(
    { tag: mainTag },
    {
      $setOnInsert: {
        tag: mainTag,
        name: known.name,
        slug: (await ClanModel.exists({ slug: known.slug })) ? `main-${mainTag.slice(1).toLowerCase()}` : known.slug,
        look: known.look,
        order: 0,
        status: ClanStatus.ACTIVE,
        roles: [],
        trackedSince: firstWar?.preparationStartTime ?? now,
        archivedAt: null,
        legacy: !!unsuffixed && !legacyTaken,
      },
    },
    { upsert: true },
  );
  if (main.upsertedCount) inserted.push(mainTag);

  for (const clan of before.allied) {
    if (clan.tag === mainTag || !(await followedBefore(clan.tag))) continue;
    const write = await ClanModel.updateOne(
      { tag: clan.tag },
      {
        $setOnInsert: {
          ...clan,
          roles: [...clan.roles],
          status: ClanStatus.ACTIVE,
          trackedSince: before.alliedSince,
          archivedAt: null,
          legacy: false,
        },
      },
      { upsert: true },
    );
    if (write.upsertedCount) inserted.push(clan.tag);
  }
  if (inserted.length) console.info(`[migrations] clans of the alliance registered: ${inserted.join(', ')}`);
}

/** Whether the site saved something of a clan: its member list, its players or its wars. */
async function followedBefore(clanTag: string): Promise<boolean> {
  const found = await Promise.all([
    ClanRosterModel.exists({ clanTag }),
    PlayerModel.exists({ clanTag }),
    WarModel.exists({ clanTag }),
  ]);
  return found.some(Boolean);
}
