import { InferSchemaType, model, models, Model, Schema } from 'mongoose';

/** Key of the only document of {@link CwlSelectionRulesModel}. */
export const RULES_KEY = 'current';

/**
 * The rules of the CWL line-up ranking (`SelectionRules`), one document: missing until an
 * administrator or the leader of the main clan saves them (then the original rules apply).
 */
const cwlSelectionRulesSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: RULES_KEY },
    rules: { type: Schema.Types.Mixed, required: true },
    /** Username of who saved them last. */
    updatedBy: { type: String, required: true },
  },
  { collection: 'CwlSelectionRules', timestamps: true, versionKey: false },
);

/** One value changed by a save of the rules (`path` as `war.points`, `league.legend1`…). */
const ruleChangeSchema = new Schema(
  { path: { type: String, required: true }, from: { type: Schema.Types.Mixed }, to: { type: Schema.Types.Mixed } },
  { _id: false },
);

/** History of the saves of the rules, newest last: who, when, what changed. */
const cwlSelectionRulesChangeSchema = new Schema(
  {
    changedBy: { type: String, required: true },
    changedAt: { type: Date, required: true },
    /** Saved with "Restore the originals": every value back to the original rules. */
    restoredDefaults: { type: Boolean, default: false },
    changes: { type: [ruleChangeSchema], default: [] },
  },
  { collection: 'CwlSelectionRulesChanges', versionKey: false },
);
cwlSelectionRulesChangeSchema.index({ changedAt: -1 });

export type CwlSelectionRulesDoc = InferSchemaType<typeof cwlSelectionRulesSchema>;
export type CwlSelectionRulesChangeDoc = InferSchemaType<typeof cwlSelectionRulesChangeSchema>;

export const CwlSelectionRulesModel: Model<CwlSelectionRulesDoc> =
  (models.CwlSelectionRules as Model<CwlSelectionRulesDoc>) ??
  model<CwlSelectionRulesDoc>('CwlSelectionRules', cwlSelectionRulesSchema);

export const CwlSelectionRulesChangeModel: Model<CwlSelectionRulesChangeDoc> =
  (models.CwlSelectionRulesChange as Model<CwlSelectionRulesChangeDoc>) ??
  model<CwlSelectionRulesChangeDoc>('CwlSelectionRulesChange', cwlSelectionRulesChangeSchema);
