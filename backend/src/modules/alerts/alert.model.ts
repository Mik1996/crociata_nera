import { InferSchemaType, model, models, Model, Schema } from 'mongoose';

/**
 * Kinds of live alert sent to the alerts chat while a war, a CWL or a Raid Weekend is played. The
 * `…Battle` and `raidWeekend` kinds are a scoreboard: one message, edited at every read (edits do not
 * notify), to which the reminders and the results of the same event reply.
 */
export const AlertKind = {
  WAR_PREPARATION: 'warPreparation',
  WAR_BATTLE: 'warBattle',
  WAR_REMINDER: 'warReminder',
  WAR_END: 'warEnd',
  CWL_GROUP: 'cwlGroup',
  CWL_BATTLE: 'cwlBattle',
  CWL_REMINDER: 'cwlReminder',
  CWL_DAY_END: 'cwlDayEnd',
  CWL_SEASON_END: 'cwlSeasonEnd',
  RAID_WEEKEND: 'raidWeekend',
  RAID_REMINDER: 'raidReminder',
  RAID_END: 'raidEnd',
} as const;
export type AlertKind = (typeof AlertKind)[keyof typeof AlertKind];
/** Every kind, in the order of the settings (war, CWL, Raid Weekend). */
export const ALERT_KINDS = Object.values(AlertKind);

/** Kinds sent without a sound (`disable_notification`): the others are the moments that matter. */
export const SILENT_ALERT_KINDS: ReadonlySet<AlertKind> = new Set([
  AlertKind.WAR_PREPARATION,
  AlertKind.CWL_GROUP,
  AlertKind.RAID_WEEKEND,
]);

/**
 * Settings of the live alerts, set by the administrators (one document, `key: 'alerts'`): the pairs
 * kind/clan turned off (every pair is on until turned off), the language of the messages and when the
 * reminders go out.
 */
const alertSettingsSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    /** `<kind>@<clanTag>` of the alerts turned off. */
    disabled: { type: [String], default: [] },
    language: { type: String, default: null },
    /** Hours before the end of a war (and of a CWL battle day) when the reminder goes out. */
    warReminderHours: { type: Number, default: null },
    /** Hours before the end of a Raid Weekend when its reminder goes out. */
    raidReminderHours: { type: Number, default: null },
  },
  { collection: 'AlertSettings', versionKey: false },
);

export const AlertSettingsModel: Model<InferSchemaType<typeof alertSettingsSchema>> =
  (models.AlertSettings as Model<InferSchemaType<typeof alertSettingsSchema>>) ?? model('AlertSettings', alertSettingsSchema);

/** How long the record of an alert is kept (long after its event is over). */
const KEPT_FOR_S = 60 * 24 * 3600;

/**
 * An alert sent (or being sent) to Telegram. The unique `key` (`warBattle:#TAG:<start>`) makes every
 * alert go out once, across reads and restarts; scoreboards keep their message and last text, so they
 * are edited only when something changed. `skipped`: due, but with nothing to say (a reminder when
 * everybody attacked), never sent later.
 */
const alertMessageSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    kind: { type: String, required: true },
    clanTag: { type: String, required: true },
    state: { type: String, enum: ['sending', 'sent', 'skipped'], required: true },
    chatId: { type: Number, default: null },
    messageId: { type: Number, default: null },
    /** Text last sent (scoreboards: compared with the new one before an edit). */
    text: { type: String, default: null },
    expiresAt: { type: Date, required: true },
  },
  { collection: 'AlertMessages', timestamps: true, versionKey: false },
);
alertMessageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type AlertMessage = InferSchemaType<typeof alertMessageSchema>;

export const AlertMessageModel: Model<AlertMessage> =
  (models.AlertMessage as Model<AlertMessage>) ?? model('AlertMessage', alertMessageSchema);

/** Expiry of an alert record created now. */
export function alertExpiry(now: Date): Date {
  return new Date(now.getTime() + KEPT_FOR_S * 1000);
}
