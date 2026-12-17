import { HydratedDocument, InferSchemaType, model, models, Model, Schema } from 'mongoose';

/**
 * What an announcement tells: the month of a clan (wars, Raid Weekends and the commendations of the
 * month), a Clan War League season, the donations of a game season, a new record of the clan, or a
 * player promoted to a league never reached before (Electro League 31 and up), or a player who ended
 * a Legend League season in Legend League I (among the first 10,000 of the world), the result of a
 * war, a Raid Weekend, the Clan War League line-up of a season (when its selection is closed), a clan
 * of the alliance reaching a new level (`clanLevel`), or a call to a war written by an administrator (`warCall`: clan, day and time, words of their own).
 */
export const AnnouncementKind = {
  MONTH: 'month',
  CWL: 'cwl',
  DONATIONS: 'donations',
  RECORD: 'record',
  PROMOTION: 'promotion',
  LEGEND_SEASON: 'legendSeason',
  WAR: 'war',
  RAID: 'raid',
  LINEUP: 'lineup',
  CLAN_LEVEL: 'clanLevel',
  WAR_CALL: 'warCall',
} as const;
export type AnnouncementKind = (typeof AnnouncementKind)[keyof typeof AnnouncementKind];
export const ANNOUNCEMENT_KINDS = Object.values(AnnouncementKind);

/** Kinds written by the administrators: never prepared by the backend, so no switch in the settings. */
export const MANUAL_KINDS: readonly AnnouncementKind[] = [AnnouncementKind.WAR_CALL];
/** Kinds whose drafts the backend prepares (the switches of the settings). */
export const AUTOMATIC_KINDS = ANNOUNCEMENT_KINDS.filter((kind) => !MANUAL_KINDS.includes(kind));

/** Answer of a member to the "I'm in / I'm out" buttons of a war call. */
export const RsvpAnswer = { YES: 'yes', NO: 'no' } as const;
export type RsvpAnswer = (typeof RsvpAnswer)[keyof typeof RsvpAnswer];
export const RSVP_ANSWERS = Object.values(RsvpAnswer);

/**
 * Automatic publication of a draft: when, in which language, asked by whom (user id). `automatic`: set
 * by the backend because its kind publishes by itself for the clan, not by an administrator on this draft.
 */
const scheduleSchema = new Schema(
  {
    at: { type: Date, required: true },
    language: { type: String, required: true },
    by: { type: String, required: true },
    automatic: { type: Boolean, default: false },
  },
  { _id: false },
);

/** One answer to the buttons of a war call: the Telegram user, the last answer given. */
const rsvpSchema = new Schema(
  {
    userId: { type: Number, required: true },
    /** First and last name on Telegram. */
    name: { type: String, required: true },
    username: { type: String, default: null },
    answer: { type: String, enum: RSVP_ANSWERS, required: true },
    answeredAt: { type: Date, required: true },
  },
  { _id: false },
);

/**
 * `draft`: prepared by the backend, waiting for an administrator (its figures are brought up to date
 * at every sync); `publishing`: being sent to Telegram; `published`: in the announcements channel,
 * frozen; `discarded`: dropped by an administrator.
 */
export const AnnouncementState = {
  DRAFT: 'draft',
  PUBLISHING: 'publishing',
  PUBLISHED: 'published',
  DISCARDED: 'discarded',
} as const;
export type AnnouncementState = (typeof AnnouncementState)[keyof typeof AnnouncementState];
export const ANNOUNCEMENT_STATES = Object.values(AnnouncementState);

/**
 * An announcement for the Telegram announcements channel: prepared by the backend when something
 * happens (a period closes, a record falls), published or discarded by an administrator from the site.
 */
const announcementSchema = new Schema(
  {
    /**
     * Unique: `month:2026-11@#TAG`, `cwl:2026-11@#TAG`, `donations:2026-11@#TAG`; records carry their
     * value (`record:warWinStreak:57@#TAG`), which changes while the draft follows the record;
     * promotions the player and the league (`promotion:#PLAYER:105000032`), same; wars their key
     * (`war:20261119T213344-JPLL8YGG@#TAG`), Raid Weekends their start (`raid:2026-11-13T07:00:00.000Z@#TAG`),
     * line-ups their season and closing (`lineup:2026-12:1764547200000@#TAG`: closed again after a reopening, a new one),
     * clan levels the level reached (`clanLevel:17@#TAG`, which changes while the draft follows the clan),
     * war calls their own id (`warCall:<id>`).
     */
    key: { type: String, required: true, unique: true },
    kind: { type: String, enum: ANNOUNCEMENT_KINDS, required: true },
    clanTag: { type: String, required: true },
    /**
     * Period (`2026-11`, also the season of a line-up), record name (`warWinStreak`), player tag
     * (promotions), war key (wars), start of the weekend (Raid Weekends, ISO), `clanLevel` (clan levels) or start of
     * the war (war calls, ISO).
     */
    subject: { type: String, required: true },
    state: { type: String, enum: ANNOUNCEMENT_STATES, required: true, default: AnnouncementState.DRAFT },
    /** Figures of the announcement (`AnnouncementData`), drawn in the pictures and the caption. */
    data: { type: Schema.Types.Mixed, required: true },
    /** Caption written by an administrator; `null`: the generated one. */
    caption: { type: String, default: null },
    /**
     * A publication was interrupted (still `publishing` after 10 minutes): the post may have reached
     * Telegram anyway, so the draft is back with this flag for an administrator to check the channel.
     */
    interrupted: { type: Boolean, default: false },
    /** Last failure of a publication (Telegram's words). */
    error: { type: String, default: null },
    publishedAt: { type: Date, default: null },
    /** Language it was published in (`it-IT`, `en-US`, `es-ES`); `null` while not published. */
    language: { type: String, default: null },
    chatId: { type: Number, default: null },
    messageIds: { type: [Number], default: [] },
    /** Who published or discarded it (user id). */
    decidedBy: { type: String, default: null },
    /** A draft to publish by itself at `schedule.at`; `null`: published by hand only. */
    schedule: { type: scheduleSchema, default: null },
    /** War calls: the post carries the "I'm in / I'm out" buttons (can change after publication too). */
    rsvpButtons: { type: Boolean, default: false },
    /** War calls: the answers given with the buttons, one per Telegram user. */
    rsvps: { type: [rsvpSchema], default: [] },
  },
  { collection: 'Announcements', timestamps: true, versionKey: false },
);
announcementSchema.index({ state: 1, createdAt: -1 });
// The drafts due for their automatic publication.
announcementSchema.index({ 'schedule.at': 1 }, { partialFilterExpression: { state: AnnouncementState.DRAFT, schedule: { $type: 'object' } } });
// One open draft per record of a clan: it follows the record until it is published or discarded.
announcementSchema.index(
  { kind: 1, clanTag: 1, subject: 1 },
  { unique: true, partialFilterExpression: { kind: AnnouncementKind.RECORD, state: AnnouncementState.DRAFT } },
);

// One open draft per player: a player promoted again before it is published gets it updated.
announcementSchema.index(
  { kind: 1, subject: 1 },
  { unique: true, partialFilterExpression: { kind: AnnouncementKind.PROMOTION, state: AnnouncementState.DRAFT } },
);

// One open draft per clan for its level: a clan rising again before it is published gets it updated.
announcementSchema.index(
  { kind: 1, clanTag: 1 },
  { unique: true, partialFilterExpression: { kind: AnnouncementKind.CLAN_LEVEL, state: AnnouncementState.DRAFT } },
);

export type Announcement = InferSchemaType<typeof announcementSchema>;
export type AnnouncementDocument = HydratedDocument<Announcement>;

export const AnnouncementModel: Model<Announcement> =
  (models.Announcement as Model<Announcement>) ?? model<Announcement>('Announcement', announcementSchema);

/**
 * Where the announcements of a clan start: periods closed before `since` get none, and a record
 * is announced only when it beats the value here (the value when the clan was first seen, then the
 * value of the last record announcement published or discarded).
 */
const announcementBaselineSchema = new Schema(
  {
    clanTag: { type: String, required: true, unique: true },
    since: { type: Date, required: true },
    /**
     * Start of the kinds added later (`war`, `raid`), set the first time they are looked for: the
     * wars and Raid Weekends ended before get no draft (`since` would bring back the whole past).
     */
    kindsSince: { type: Schema.Types.Mixed, default: null },
    /** Record name -> value (league id for `cwlLeague`). */
    records: { type: Schema.Types.Mixed, default: null },
    /**
     * Last clan level announced (or the starting point, set the first time the level is looked for):
     * a higher level gets a draft. `null`: not looked for yet.
     */
    clanLevel: { type: Number, default: null },
  },
  { collection: 'AnnouncementBaselines', versionKey: false },
);

export type AnnouncementBaseline = InferSchemaType<typeof announcementBaselineSchema>;

export const AnnouncementBaselineModel: Model<AnnouncementBaseline> =
  (models.AnnouncementBaseline as Model<AnnouncementBaseline>) ??
  model<AnnouncementBaseline>('AnnouncementBaseline', announcementBaselineSchema);

/**
 * Highest home village league (`leagueTier`, the id grows with the league) each player was seen in
 * while in a clan of the alliance: a promotion is announced only when it beats this (Legend League I,
 * the top, at every arrival: `lastLeagueId`). The first time a player is seen, the current league is
 * the starting point (not news).
 */
const playerLeagueBestSchema = new Schema(
  {
    playerTag: { type: String, required: true, unique: true },
    leagueId: { type: Number, required: true },
    leagueName: { type: String, required: true },
    reachedAt: { type: Date, required: true },
    /** League of the last read (`null`: saved before it was tracked). */
    lastLeagueId: { type: Number, default: null },
  },
  { collection: 'PlayerLeagueBests', versionKey: false },
);

export const PlayerLeagueBestModel: Model<InferSchemaType<typeof playerLeagueBestSchema>> =
  (models.PlayerLeagueBest as Model<InferSchemaType<typeof playerLeagueBestSchema>>) ??
  model('PlayerLeagueBest', playerLeagueBestSchema);

/**
 * Kinds of announcement whose drafts the backend prepares, set by the administrators (one document,
 * `key: 'kinds'`). A kind missing from `kinds` is on. A kind turned off gets no new drafts, and what
 * happens while it is off is not announced later: turned on again, it starts from `changedAt`. The
 * new drafts of a kind and clan in `autoPublish` are published by themselves; the others wait for an
 * administrator.
 */
const announcementSettingsSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    /** Kind -> `{ enabled, changedAt }` (no default: kinds are set one by one, `kinds.<kind>`). */
    kinds: { type: Schema.Types.Mixed },
    /** Kind -> clan tag -> `{ by, language }`: who turned it on (user id) and the language of the posts. */
    autoPublish: { type: Schema.Types.Mixed },
  },
  { collection: 'AnnouncementSettings', versionKey: false },
);

export const AnnouncementSettingsModel: Model<InferSchemaType<typeof announcementSettingsSchema>> =
  (models.AnnouncementSettings as Model<InferSchemaType<typeof announcementSettingsSchema>>) ??
  model('AnnouncementSettings', announcementSettingsSchema);
