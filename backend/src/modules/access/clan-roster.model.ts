import { InferSchemaType, model, models, Model, Schema } from 'mongoose';

/**
 * Last member list read of a clan of the alliance. Kept so that access to the site survives a
 * backend restart while the Clash of Clans API is unreachable.
 */
const clanRosterSchema = new Schema(
  {
    clanTag: { type: String, required: true, unique: true },
    memberTags: { type: [String], default: [] },
    /** Members with the role `leader` or `coLeader` (subset of `memberTags`). */
    leaderTags: { type: [String], default: [] },
    /**
     * Members with the role `leader` (the head of the clan, one in the game; subset of `leaderTags`).
     * Missing in rosters saved before it was added: such a roster is read again from the API.
     */
    chiefTags: { type: [String], default: undefined },
    syncedAt: { type: Date, required: true },
  },
  { collection: 'ClanRosters', versionKey: false },
);

export type ClanRoster = InferSchemaType<typeof clanRosterSchema>;

export const ClanRosterModel: Model<ClanRoster> =
  (models.ClanRoster as Model<ClanRoster>) ?? model('ClanRoster', clanRosterSchema);
