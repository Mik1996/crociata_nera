import { HydratedDocument, InferSchemaType, model, models, Model, Schema } from 'mongoose';

/**
 * A commendation earned by the player, with how many times. The frontend translates it from
 * `type` and `tier` (`null` for a one-off commendation).
 */
const earnedSchema = new Schema(
  {
    /** Unique id of the commendation (catalogue `COMMENDATION_IDS`, `SINGLE_COMMENDATIONS`). */
    id: { type: String, required: true },
    /** `<type>-<tier>` (e.g. `champion-gold`), the type alone for a one-off commendation (also the name of the medal image). */
    name: { type: String, required: true },
    type: { type: String, required: true },
    tier: { type: String, default: null },
    quantity: { type: Number, required: true },
  },
  { _id: false },
);

/** Level of a hero or of a piece of hero equipment, with the highest level of the game. */
const levelSchema = new Schema(
  { name: { type: String, required: true }, level: { type: Number, required: true }, maxLevel: { type: Number, required: true } },
  { _id: false },
);

/**
 * A player of the clan (current or former) with the data read from Clash of Clans and the
 * commendations earned. The commendations come from {@link CommendationAwardModel}: they are
 * frozen when awarded, so later changes to the rules do not alter them.
 */
const playerSchema = new Schema(
  {
    tag: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    role: { type: String, default: null },
    townHallLevel: { type: Number, default: null },
    expLevel: { type: Number, default: null },
    trophies: { type: Number, default: null },
    league: {
      type: new Schema({ id: Number, name: String, iconUrl: String }, { _id: false }),
      default: null,
    },
    /** Clan of the alliance the player is (or was last seen) in; `null` for players saved before it was tracked. */
    clanTag: { type: String, default: null },
    /** `false` once the player has left the clans of the alliance. */
    inClan: { type: Boolean, default: false },
    /** Last time the player was seen in the clan member list. */
    lastSeenAt: { type: Date, default: null },
    /** When the player joined the clan (again); `null` for players already in it before this was tracked. */
    joinedAt: { type: Date, default: null },
    /** Home village heroes, from the player's profile (`GET /players/{tag}`); `null` until read. */
    heroes: { type: [levelSchema], default: null },
    /** Hero equipment worn by the heroes, from the player's profile; `null` until read. */
    equipment: { type: [levelSchema], default: null },
    /** War preference of the profile (`in` / `out`); `null` until read. */
    warPreference: { type: String, enum: ['in', 'out', null], default: null },
    /** Last read of the player's profile. */
    profileSyncedAt: { type: Date, default: null },
    /** Last attempt to read the profile, successful or not: a failed one is retried after a while. */
    profileAttemptedAt: { type: Date, default: null },
    commendations: { type: [earnedSchema], default: [] },
  },
  { collection: 'Players', timestamps: true, versionKey: false },
);

export type Player = InferSchemaType<typeof playerSchema>;
export type PlayerDocument = HydratedDocument<Player>;

export const PlayerModel: Model<Player> = (models.Player as Model<Player>) ?? model<Player>('Player', playerSchema);

/** Crociata Rossa and Crociata d'Oro, tracked since 14 November 2026. */
const SECONDARY_CLANS_FIRST_READ = { clanTags: ['#2JU8RPR2G', '#2RRYUGQYJ'], until: new Date('2026-11-16T00:00:00Z') };

/**
 * Members of Crociata Rossa and Crociata d'Oro got their first read (14 November 2026, read again on
 * the 15th) as join date, so they showed up as newcomers: the date is unknown, cleared.
 */
export async function migrateSecondaryClanJoins(): Promise<void> {
  const { clanTags, until } = SECONDARY_CLANS_FIRST_READ;
  const { modifiedCount } = await PlayerModel.collection.updateMany(
    { clanTag: { $in: clanTags }, joinedAt: { $ne: null, $lt: until } },
    { $set: { joinedAt: null } },
  );
  if (modifiedCount) console.log(`[migrations] ${modifiedCount} join dates of the secondary clans cleared`);
}
