import { InferSchemaType, model, models, Model, Schema } from 'mongoose';

/**
 * A decision of an administrator on a player of the CWL line-up, with an optional reason: excluded
 * (`place: null`: announced absence, choice of the leaders…; the player stays in the ranking, marked
 * as excluded, and takes no slot) or forced into a place of a line-up (`place`: starter or reserve of
 * the main or the overflow clan, before the ranking fills the others). One decision per player: for the
 * selection of one season (`season`), or until an administrator takes it back (`season: null`, also the
 * exclusions saved before selections had seasons).
 */
const cwlExclusionSchema = new Schema(
  {
    playerTag: { type: String, required: true },
    /** Season of the selection (`YYYY-MM`); `null`: every season, until revoked. */
    season: { type: String, default: null },
    reason: { type: String, default: null },
    /** Place the player is forced into; `null`: excluded. */
    place: {
      type: new Schema(
        {
          squad: { type: String, enum: ['main', 'overflow'], required: true },
          status: { type: String, enum: ['starter', 'reserve'], required: true },
        },
        { _id: false },
      ),
      default: null,
    },
    /** Username of the administrator. */
    excludedBy: { type: String, required: true },
    excludedAt: { type: Date, required: true },
  },
  { collection: 'CwlExclusions', versionKey: false },
);
cwlExclusionSchema.index({ playerTag: 1, season: 1 }, { unique: true });

export type CwlExclusion = InferSchemaType<typeof cwlExclusionSchema>;

export const CwlExclusionModel: Model<CwlExclusion> =
  (models.CwlExclusion as Model<CwlExclusion>) ?? model<CwlExclusion>('CwlExclusion', cwlExclusionSchema);

/**
 * One-time migration: exclusions were unique by player while they had no season; now by player and
 * season. Drops the old index (no-op once done); the old exclusions, without `season`, last until revoked.
 */
export async function migrateCwlExclusionIndex(): Promise<void> {
  try {
    await CwlExclusionModel.collection.dropIndex('playerTag_1');
  } catch {
    // Already dropped (or never created).
  }
  await CwlExclusionModel.syncIndexes();
}
