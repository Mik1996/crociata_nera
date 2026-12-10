import { HydratedDocument, InferSchemaType, model, models, Model, Schema } from 'mongoose';

const roundSchema = new Schema({ warTags: { type: [String], default: [] } }, { _id: false });

/** A Clan War League as the API names it (`warLeague` of the clan profile). */
const leagueSchema = new Schema({ id: { type: Number, required: true }, name: { type: String, required: true } }, { _id: false });

/** A war of the group, kept as returned by `GET /clanwarleagues/wars/{warTag}`. */
const leagueWarSchema = new Schema(
  {
    warTag: { type: String, required: true },
    /** `preparation`, `inWar` or `warEnded`: ended wars are not read again. */
    state: { type: String, required: true },
    war: { type: Schema.Types.Mixed, required: true },
  },
  { _id: false },
);

/**
 * One Clan War League season of the clan: the group (8 clans, 7 rounds) and every war of the
 * group, so standings and player statistics stay available after the API forgets the season.
 */
const cwlSeasonSchema = new Schema(
  {
    /** Season, `YYYY-MM`: one document per clan of the alliance and season. */
    season: { type: String, required: true },
    clanTag: { type: String, required: true },
    /** `preparation`, `inWar` or `ended`. */
    state: { type: String, required: true },
    /** Clans of the group as returned by the API (tag, name, level, badge, members). */
    clans: { type: [Schema.Types.Mixed], default: [] },
    rounds: { type: [roundSchema], default: [] },
    wars: { type: [leagueWarSchema], default: [] },
    /**
     * League the season is played in. The group and its wars do not say it: it is the clan's
     * `warLeague` read while the season is in progress (promotions apply when it ends), then kept.
     * `null` for seasons saved before it was recorded, or first seen already ended.
     */
    league: { type: leagueSchema, default: null },
    lastSyncedAt: { type: Date, required: true },
  },
  { collection: 'CwlSeasons', timestamps: true, versionKey: false },
);

cwlSeasonSchema.index({ clanTag: 1, season: 1 }, { unique: true });

export type CwlSeason = InferSchemaType<typeof cwlSeasonSchema>;
export type CwlSeasonDocument = HydratedDocument<CwlSeason>;

export const CwlSeasonModel: Model<CwlSeason> =
  (models.CwlSeason as Model<CwlSeason>) ?? model<CwlSeason>('CwlSeason', cwlSeasonSchema);

/**
 * One-time migration: seasons were unique by `season` while only the main clan was tracked; now
 * by clan and season. Drops the old index (no-op once done).
 */
export async function migrateCwlSeasonIndex(): Promise<void> {
  try {
    await CwlSeasonModel.collection.dropIndex('season_1');
  } catch {
    // Already dropped (or never created).
  }
  await CwlSeasonModel.syncIndexes();
}

/**
 * Leagues of seasons saved before the league was recorded, as the clans' leaders gave them (the API
 * cannot tell them anymore). Applied only to seasons still without a league.
 */
export const KNOWN_SEASON_LEAGUES: readonly { clanTag: string; season: string; league: { id: number; name: string } }[] = [
  { clanTag: '#2J8JVVCLC', season: '2026-11', league: { id: 48000015, name: 'Master League I' } },
  { clanTag: '#2J8JVVCLC', season: '2026-12', league: { id: 48000016, name: 'Champion League III' } },
  { clanTag: '#2JU8RPR2G', season: '2026-12', league: { id: 48000013, name: 'Master League III' } },
];

/** One-time migration: writes {@link KNOWN_SEASON_LEAGUES} (no-op once done, or without those seasons). */
export async function migrateKnownSeasonLeagues(): Promise<void> {
  for (const { clanTag, season, league } of KNOWN_SEASON_LEAGUES) {
    await CwlSeasonModel.updateOne({ clanTag, season, league: null }, { $set: { league } });
  }
}
