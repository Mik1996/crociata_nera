/** Types of the application backend (`backend/`). Keep in sync with `backend/src`. */
import type { LanguageCode } from '../i18n/languages';

import { ClanCastleTroop } from '../game/clan-castle';
import type { Commendation, CommendationType } from '../models';

export interface BackendMessage {
  /** Translation key, e.g. `ERROR.INVALID_CREDENTIALS`. */
  key: string;
  params?: Record<string, string | number>;
  /** Request field the message refers to (validation errors). */
  field?: string;
}

/** Envelope of every backend response. */
export interface BaseResult<T> {
  result: T | null;
  messages: BackendMessage[];
  status: { code: number; name: string };
}

export interface LinkedPlayer {
  tag: string;
  /** Proven with the in-game API token. */
  verified: boolean;
}

export interface BackendUser {
  id: string;
  email: string;
  username: string;
  roles: ('USER' | 'ADMIN')[];
  /** Linked Clash of Clans accounts; `verified: false` only for links made before the token check. */
  players: LinkedPlayer[];
  emailVerified: boolean;
  /**
   * Full access to the site: administrator, or a verified account currently in a clan of the
   * alliance. Without it only the public pages are open.
   */
  clanAccess: boolean;
  /**
   * Access to the leaders' pages (CWL line-up): administrator, or a verified account that is
   * leader or co-leader of a clan of the alliance.
   */
  leaderAccess: boolean;
  createdAt: string;
}

/** Result of sign-up, sign-in and refresh (the refresh token travels in an httpOnly cookie). */
export interface AuthResult {
  user: BackendUser;
  accessToken: string;
  accessTokenExpiresAt: string;
}

export interface SignUpRequest {
  email: string;
  username: string;
  password: string;
  repeatPassword: string;
  /** Language of the confirmation email. */
  language?: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  password: string;
  repeatPassword: string;
}

export interface ResetPasswordRequest {
  token: string;
  password: string;
  repeatPassword: string;
}

/** A linked account as listed in the administration page, with its in-game name. */
export interface AdminLinkedPlayer extends LinkedPlayer {
  /** In-game name; `null` when the backend could not read it. */
  name: string | null;
}

/** User as listed in the administration page. */
export interface AdminUser extends Omit<BackendUser, 'players'> {
  players: AdminLinkedPlayer[];
  updatedAt: string;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface SignInRequest {
  /** Email or username. */
  identifier: string;
  password: string;
}

/**
 * A commendation earned, as saved by the backend. Translated from `type` and `tier`
 * (`commendations.<type>.<tier>`, `commendations.<type>.name` when `tier` is `null`).
 */
export interface EarnedCommendation {
  /** Unique id of the commendation (backend catalogue, e.g. `95000015`). */
  id: string;
  /** `<type>-<tier>` (e.g. `capitalRaider-gold`), the type alone for a one-off commendation (also the name of the medal image). */
  name: string;
  type: string;
  /** `null` for a one-off commendation. */
  tier: string | null;
  quantity: number;
}

/** `GET /api/v1/players/{tag}`: a saved player (current or former member) and the commendations earned. */
export interface PlayerRecord {
  tag: string;
  name: string;
  role: string | null;
  townHallLevel: number | null;
  expLevel: number | null;
  trophies: number | null;
  league: { id: number; name: string; iconUrl?: string } | null;
  inClan: boolean;
  lastSeenAt: string | null;
  commendations: EarnedCommendation[];
}

/** A start and an end (ISO 8601). */
export interface TimeRange {
  startTime: string;
  endTime: string;
}

/**
 * `GET /api/v1/commendations/current`: the commendations held now by the players of the clans of
 * the alliance, saved when each period closed, with the periods.
 */
export interface CurrentCommendations {
  month: string;
  raidWeekend: TimeRange | null;
  cwlSeason: string | null;
  cwlDates: TimeRange | null;
  donationSeason: string | null;
  donationDates: TimeRange | null;
  legendSeason: { seasonId: string; endTime: string } | null;
  players: {
    tag: string;
    items: Commendation[];
    /** One-off war commendations: end of the war each one was last earned in. */
    warEnds: Partial<Record<CommendationType, string>>;
  }[];
}

/** A defense base of the arsenal (`GET /bases`). */
export interface DefenseBase {
  id: string;
  /** From the layout link (`TH18:HV:…`). */
  townHallLevel: number;
  /** In-game "copy base" link. */
  layoutUrl: string;
  description: string;
  /** Clan castle reinforcements recommended for the base; empty when not given. */
  clanCastleTroops: ClanCastleTroop[];
  /** Screenshot: `/base-images/{key}/thumb|full`; `width`/`height` of the full image. */
  image: { key: string; width: number; height: number };
  createdAt: string;
  updatedAt: string;
}

/** A page of the arsenal (`GET /bases`). */
export interface DefenseBasePage {
  /** Highest town hall first, then the most recently changed. */
  items: DefenseBase[];
  /** Pass it to get the next page; `null` on the last page. */
  nextCursor: string | null;
  /** Town hall levels with at least one base, whatever the filter, highest first. */
  townHallLevels: number[];
}

/**
 * Moderation state of a base: bases proposed by members wait (`PENDING`) until an administrator
 * approves (`APPROVED`, in the arsenal) or rejects them.
 */
export type BaseStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

/** A user named in a proposal; `null` once the account is deleted. */
export interface ProposalUser {
  id: string;
  username: string;
}

/** A base proposed by a member (`/base-proposals`), with its moderation state. */
export interface BaseProposal extends DefenseBase {
  status: BaseStatus;
  /** When it was sent (again, after a rejection). */
  submittedAt: string;
  author: ProposalUser | null;
  /** Administrator who approved or rejected it; `null` while waiting. */
  reviewedBy: ProposalUser | null;
  reviewedAt: string | null;
  /** Only for rejected proposals. */
  rejectionReason: string | null;
}

/** Where a proposed base goes (or went) on Telegram, for the moderation. */
export interface BaseTelegramState {
  /** The channel bound to the town hall of the base now; `null`: none, the base stays on the site. */
  channel: { title: string; username: string | null; canPost: boolean } | null;
  /**
   * The post of an approved base (`null` while waiting): `sent`, `noChannel` (waiting for a
   * channel), `failed` (tried again later, error in English) or `pending` (goes out within seconds).
   */
  post: {
    status: 'sent' | 'noChannel' | 'failed' | 'pending';
    error: string | null;
    retryAt: string | null;
  } | null;
}

/** A proposal as administrators see it (`GET /base-proposals`). */
export interface ModeratedBaseProposal extends BaseProposal {
  /** `null` for rejected proposals, and while Telegram is not configured on the server. */
  telegram: BaseTelegramState | null;
}

/** The proposals in one state of the moderation, with how many there are in each state. */
export interface BaseProposalList {
  items: ModeratedBaseProposal[];
  counts: Record<BaseStatus, number>;
}

/** Fields sent to create (all but `description` required) or change (only the changed ones) a base. */
export interface DefenseBaseChanges {
  layoutUrl?: string;
  description?: string;
  /** `[]` removes the reinforcements. */
  clanCastleTroops?: ClanCastleTroop[];
  image?: Blob;
}

/** Place of a player in the ranking for the CWL line-up. */
export type CwlSelectionStatus = 'starter' | 'reserve' | 'bench' | 'ineligible' | 'excluded';

/** Exclusion of a player from the CWL line-up, decided by an administrator. */
export interface CwlExclusion {
  reason: string | null;
  /** For every season until an administrator takes the player back; else for one selection only. */
  untilRevoked: boolean;
  /** Username of the administrator. */
  excludedBy: string;
  excludedAt: string;
}

/** A place of a line-up: starter or reserve of the main or the overflow clan. */
export interface CwlLineupPlace {
  squad: CwlSquad;
  status: 'starter' | 'reserve';
}

/**
 * A place of a line-up a player is forced into by an administrator (taken before the ranking fills
 * the others), with reason and duration as an exclusion (`excludedBy`/`excludedAt`: who, when).
 */
export interface CwlForcedPlace extends CwlExclusion, CwlLineupPlace {}

/** Parts of the score of a player for the CWL line-up, as the rules give them (penalties are negative). */
export interface CwlScoreBreakdown {
  /** Commendations of the last CWL. */
  cwlCommendations: number;
  /** Attacks of the last CWL. */
  cwlPerformance: number;
  /** Other commendations earned in the window of the wars. */
  commendations: number;
  /** Regular wars, up to `war.maxPoints` (more for who was not in the last CWL). */
  war: number;
  heroes: number;
  /** Points of the highest of the town halls picked, else 0. */
  townHall: number;
  /** Home village league (negative too). */
  league: number;
  /** League attacks missed in the last CWL (≤ 0). */
  missedAttacks: number;
  /** New arrival (≤ 0). */
  activity: number;
}

/** Why a player cannot take a slot of the line-up (exclusions aside). */
export type CwlIneligibleReason = 'townHall' | 'warAttacks' | 'warPreference' | 'cwlMissed';

/** Roles of the Clash of Clans API (`admin` is the elder). */
export type CwlApiRole = 'member' | 'admin' | 'coLeader' | 'leader';

/** Points of a graded commendation per tier, the best medals counted up to `maxCount` (one per period). */
export interface CwlGradedBonus {
  bronze: number;
  silver: number;
  gold: number;
  maxCount: number;
}
/** Points of a one-off commendation, counted up to `maxCount`. */
export interface CwlSingleBonus {
  points: number;
  maxCount: number;
}

/** Graded commendations that can add points to the CWL line-up score (besides those of the CWL). */
export type CwlGradedBonusType =
  | 'champion'
  | 'perfect'
  | 'giantSlayer'
  | 'wall'
  | 'tireless'
  | 'present'
  | 'capitalRaider'
  | 'donor';
/** One-off commendations that can add points to the CWL line-up score. */
export type CwlSingleBonusType = 'perfectWar' | 'chiefHunter' | 'fortress' | 'legendTop';

/** Home village leagues with points of their own; `lower`: below Dragon League 28 or no league. */
export type CwlLeagueBand =
  | 'lower'
  | 'dragon28'
  | 'dragon29'
  | 'dragon30'
  | 'electro31'
  | 'electro32'
  | 'electro33'
  | 'legend3'
  | 'legend2'
  | 'legend1';

/**
 * Rules of the CWL line-up ranking (same as the backend's `SelectionRules`), set by administrators
 * and the leader of the main clan. Points are whole numbers, shares percentages (0–100); the most
 * points a player can get add up to 100.
 */
export interface CwlSelectionRules {
  /** Size of the main clan's line-up: the first eligible players start, the next ones are reserves (0 to 50 − starters). */
  lineup: { starters: CwlLineupStarters; reserves: number };
  /** Line-up of the overflow clan (role `cwlOverflow`), from the best players the main clan's leaves. */
  overflow: CwlOverflowLineup;
  eligibility: {
    /** Town halls of the main clan's line-up; they also decide the town hall points. */
    townHalls: number[];
    /** Attacks in the regular wars of the window needed to be eligible; 0: no minimum. */
    minWarAttacks: number;
    warPreferenceIn: boolean;
    /** Most league attacks missed in the last CWL to stay eligible; `null`: no limit. */
    maxCwlMissedAttacks: number | null;
  };
  attackQuality: { starsShare: number };
  cwl: {
    allAttacks: number;
    striker: { bronze: number; silver: number; gold: number };
    performance: number;
    fullConfidenceAttacks: number;
  };
  commendations: Record<CwlGradedBonusType, CwlGradedBonus> &
    Record<CwlSingleBonusType, CwlSingleBonus>;
  war: { points: number; windowDays: number; qualityShare: number; fullConfidenceAttacks: number };
  heroes: { points: number; levelsShare: number };
  townHall: { points: number };
  league: Record<CwlLeagueBand, number>;
  penalties: {
    missedAttack: number;
    missedAttacksMax: number;
    newcomer: number;
    newcomerDays: number;
    newcomerRoles: CwlApiRole[];
  };
}

/**
 * Filled after the main clan's starters: `mainReserves` (the main clan's reserves, then the overflow
 * clan's starters) or `overflowStarters` (the other way round).
 */
export type CwlOverflowPriority = 'mainReserves' | 'overflowStarters';

/** The overflow clan's line-up in the rules. */
export interface CwlOverflowLineup {
  enabled: boolean;
  starters: CwlLineupStarters;
  reserves: number;
  /** Its town halls (at least one when on); they may overlap the main clan's. */
  townHalls: number[];
  priority: CwlOverflowPriority;
}

/** The two line-ups of a selection: the main clan's and the overflow clan's. */
export type CwlSquad = 'main' | 'overflow';
/** A part of the ranking shown as a table of its own: a line-up (starters, then reserves), or the others. */
export type CwlSelectionGroup = CwlSquad | 'out';

/** A save of the rules (`path` of each value changed, as `war.points`). */
export interface CwlRulesChange {
  changedBy: string;
  changedAt: string;
  restoredDefaults: boolean;
  changes: { path: string; from: unknown; to: unknown }[];
}

/** The rules with the originals and their history (`GET /cwl/selection/rules`). */
export interface CwlRulesState {
  rules: CwlSelectionRules;
  defaults: CwlSelectionRules;
  updatedAt: string | null;
  updatedBy: string | null;
  history: CwlRulesChange[];
  /** The clan the overflow line-up is for (role `cwlOverflow`); `null` when no clan has the role. */
  overflowClanTag: string | null;
}

/**
 * A current member of a clan of the alliance in the ranking for the CWL line-up
 * (`GET /cwl/selection`).
 */
export interface CwlSelectionPlayer {
  rank: number;
  tag: string;
  name: string;
  /** Clan of the alliance the player is in. */
  clanTag: string;
  role: string | null;
  /** Home village league (`leagueTier`, higher id = higher league); `null` when unknown. */
  league: { id: number; name: string; iconUrl: string | null } | null;
  townHallLevel: number | null;
  /** Meets the eligibility of the rules for a line-up, and not excluded. */
  eligible: boolean;
  status: CwlSelectionStatus;
  /** Line-up of a starter or reserve; `null` for the others. */
  squad: CwlSquad | null;
  /** Line-ups the player may take a slot in (empty when ineligible). */
  squads: CwlSquad[];
  /** Why the player cannot take a slot in any line-up; `null` when eligible for one (exclusions aside). */
  ineligibleReason: CwlIneligibleReason | null;
  /** 0–100: the parts of `breakdown` added up, never below 0. */
  score: number;
  breakdown: CwlScoreBreakdown;
  /** Regular wars of the window, in any clan of the alliance. */
  war: {
    wars: number;
    attacksUsed: number;
    attacksAvailable: number;
    averageStarsPerAttack: number;
    averageDestruction: number;
    /** Points of the wars, plus those of the last CWL for who was not in it. */
    maxPoints: number;
  };
  /** The last CWL, fought in any clan of the alliance; `null` when not in its line-up. */
  cwl: {
    clanTag: string;
    allAttacks: boolean;
    striker: 'gold' | 'silver' | 'bronze' | null;
    wars: number;
    attacks: number;
    missed: number;
    averageStarsPerAttack: number;
    averageDestruction: number;
  } | null;
  /** Percentages of the highest levels of the game; `null` while the profile was never read. */
  heroes: { levels: number; equipment: number } | null;
  activity: { joinedAt: string | null; newcomer: boolean };
  exclusion: CwlExclusion | null;
  /** Place forced by an administrator; `null`: the ranking decides. */
  forced: CwlForcedPlace | null;
  /**
   * Closed selections: the place the ranking gave, when whoever closed it moved the player by hand
   * (`status` is the place chosen); `null` otherwise.
   */
  automaticStatus: CwlLineupStatus | null;
  /** The line-up the ranking gave, with `automaticStatus`; `null` when not moved or when it gave none. */
  automaticSquad: CwlSquad | null;
}

/** Starters of a CWL line-up: 15 or 30, as the settings say. */
export type CwlLineupStarters = 15 | 30;

/** The places a line-up picked by hand moves eligible players between. */
export type CwlLineupStatus = 'starter' | 'reserve' | 'bench';

/** Starters and reserves of a line-up picked by hand (player tags). */
export interface CwlLineup {
  starters: string[];
  reserves: string[];
}

/** The line-ups picked by hand when closing a selection; one left out is filled from the ranking. */
export type CwlLineups = Partial<Record<CwlSquad, CwlLineup>>;

/** `open`: live ranking, players can be excluded; `closed`: frozen when it was closed. */
export type CwlSelectionState = 'open' | 'closed';

/**
 * The selection of a season for the CWL line-up: the ranking of the members of the clans of the
 * alliance, best first, live while open and frozen once closed.
 */
export interface CwlSelection {
  /** Season of the CWL the selection is for (`YYYY-MM`). */
  season: string;
  state: CwlSelectionState;
  /** First day of the season: the CWL sign-ups open then. */
  signupStart: string;
  closedAt: string | null;
  /** Who closed it (administrator or leader of the main clan); `null` while open or when closed automatically. */
  closedBy: string | null;
  closedAutomatically: boolean;
  /** It can be opened again (its CWL has not started). */
  canReopen: boolean;
  /** Line-ups of a closed selection that can still be changed (their clan's CWL has not started). */
  editableLineups: CwlSquad[];
  /** Every selection, most recent first. */
  seasons: { season: string; state: CwlSelectionState }[];
  generatedAt: string;
  /** Starters and reserves of the main clan's line-up. */
  starters: number;
  reserves: number;
  /** The overflow clan's line-up; `null` when off or when no clan has the `cwlOverflow` role. */
  overflow: { clanTag: string; starters: number; reserves: number } | null;
  /** The rules the ranking was computed with (closed: those of its closing). */
  rules: CwlSelectionRules;
  /** When those rules were last saved; `null`: the original rules. */
  rulesUpdatedAt: string | null;
  /** Last ended CWL season of the clans of the alliance (`YYYY-MM`); `null` if none. */
  cwlSeason: string | null;
  warWindow: { from: string; days: number; wars: number };
  players: CwlSelectionPlayer[];
}

/** A ranking without its season: what `POST /cwl/selection/rules/preview` returns. */
export type CwlRanking = Omit<
  CwlSelection,
  | 'season'
  | 'state'
  | 'signupStart'
  | 'closedAt'
  | 'closedBy'
  | 'closedAutomatically'
  | 'canReopen'
  | 'editableLineups'
  | 'seasons'
>;

/** What the caller may do on the CWL line-up besides reading it (worked out by the backend). */
export interface CwlSelectionPermissions {
  /** Close and reopen the selections, exclude players: administrators and the leader of the main clan. */
  manage: boolean;
  /** Download and share the line-up (PDF, pictures): administrators, leaders and co-leaders. */
  export: boolean;
  /** Line-ups the caller may pick by hand: both for who manages, the overflow clan's for its leader. */
  lineups: CwlSquad[];
}

/** A selection as `GET /cwl/selection` returns it to a member of the clans: with the caller's permissions. */
export interface CwlSelectionView extends CwlSelection {
  permissions: CwlSelectionPermissions;
}

/** A Telegram channel or group the bot was seen in (`GET /admin/telegram`). */
export interface TelegramChat {
  /** Telegram id (channels and supergroups are negative). */
  chatId: number;
  title: string;
  /** Public `@username` without `@`; `null` for private chats. */
  username: string | null;
  /** `channel`, `supergroup` or `group`. */
  type: string;
  /** `administrator`, `member`, `left`, `kicked`… */
  botStatus: string;
  /** The bot may publish there. */
  canPost: boolean;
  /**
   * `bases`: receives the bases of its town hall; `announcements`: the announcements; `alerts`: the
   * live alerts of wars, CWL and Raid Weekends. The last two: one chat each, never bases, no town hall.
   */
  purpose: 'bases' | 'announcements' | 'alerts';
  /** Locked: its town hall and purpose cannot change and it cannot be removed. */
  locked: boolean;
  /** Town hall level whose bases are posted there; `null`: none. */
  townHallLevel: number | null;
  updatedAt: string;
}

/** How the Telegram posts of the published bases stand. */
export interface TelegramBasePosts {
  sent: number;
  /** Bases waiting for a channel, by town hall (highest first). */
  waiting: { townHallLevel: number; bases: number }[];
  /** Posts Telegram refused or could not receive (error in English, as Telegram writes it). */
  failed: { baseId: string; townHallLevel: number; error: string; retryAt: string | null }[];
  /** Published bases not handled yet (they go out within seconds). */
  pending: number;
}

/** The Telegram bot of the site (administrators). */
export interface TelegramStatus {
  /** A bot token is configured on the server. */
  configured: boolean;
  botUsername: string | null;
  /** `webhook` in production, `polling` in development; `null` while off. */
  updates: 'webhook' | 'polling' | null;
  chats: TelegramChat[];
  basePosts: TelegramBasePosts;
}

/** What waits for an administrator on the Publications page (`GET /admin/publishing/pending-count`). */
export interface PublishingPendingCount {
  /** Base proposals waiting for review. */
  bases: number;
  /** Announcement drafts waiting to be published or discarded. */
  announcements: number;
}

/** What an announcement tells (`GET /admin/announcements`). */
export type AnnouncementKind =
  | 'month'
  | 'cwl'
  | 'donations'
  | 'record'
  | 'promotion'
  | 'legendSeason'
  | 'war'
  | 'raid'
  | 'lineup'
  | 'clanLevel'
  | 'warCall';
export type AnnouncementState = 'draft' | 'publishing' | 'published' | 'discarded';

/** Kinds of announcement whose drafts the backend prepares (`GET /admin/announcements/settings`). */
export interface AnnouncementSettings {
  /** Every kind, on by default. */
  kinds: AnnouncementKindSetting[];
}

export interface AnnouncementKindSetting {
  kind: AnnouncementKind;
  enabled: boolean;
  /**
   * Every clan the kind has drafts for: the language its new drafts publish by themselves in; `null`:
   * they wait for an administrator. In a change, the clans left out stay as they are.
   */
  autoPublish: { clanTag: string; language: LanguageCode | null }[];
}

/** A live alert of the alerts chat (`GET /admin/alerts/settings`), in the order of the settings. */
export const ALERT_KINDS = [
  'warPreparation',
  'warBattle',
  'warReminder',
  'warEnd',
  'cwlGroup',
  'cwlBattle',
  'cwlReminder',
  'cwlDayEnd',
  'cwlSeasonEnd',
  'raidWeekend',
  'raidReminder',
  'raidEnd',
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

/** One kind of live alert for one clan. */
export interface AlertSwitch {
  kind: AlertKind;
  clanTag: string;
  enabled: boolean;
}

/** Settings of the live alerts (administrators). */
export interface AlertSettings {
  /** Language of the alerts (one for the whole chat). */
  language: 'it-IT' | 'en-US' | 'es-ES';
  /** Hours before the end of a war (and of a CWL battle day) for the reminder. */
  warReminderHours: number;
  /** Hours before the end of a Raid Weekend for its reminder. */
  raidReminderHours: number;
  /** Every kind for every active clan, on by default. */
  switches: AlertSwitch[];
}

/** What changes in the settings of the live alerts: any of the fields. */
export type AlertSettingsChanges = Partial<AlertSettings>;

/**
 * What names an announcement (its title is written by the page, in its language): the drafts and
 * the rows of the history share it.
 */
export interface AnnouncementSubject {
  kind: AnnouncementKind;
  clanTag: string;
  clanName: string;
  /**
   * Period `YYYY-MM`, the record name (`record`), the player tag (promotions), the war key (`war`) or
   * the start of the weekend (`raid`, ISO).
   */
  subject: string;
  /** Records: the new value (league id for `cwlLeague`); clan levels: the level reached. */
  value: number | null;
  /** League reached, as the API names it (records `cwlLeague`, promotions). */
  leagueName: string | null;
  /** Promotions and Legend seasons: the player. */
  playerName: string | null;
  /** Wars: the opponent clan and the result. */
  opponentName: string | null;
  warResult: 'win' | 'lose' | 'tie' | null;
}

/** An announcement for the Telegram announcements channel, prepared by the backend. */
export interface Announcement extends AnnouncementSubject {
  id: string;
  state: AnnouncementState;
  /** Caption of the post, `**text**` in bold. */
  caption: string;
  captionEdited: boolean;
  /** Pictures of the post (an album when more than one). */
  pages: number;
  /** Last failure of a publication (Telegram's words, English). */
  error: string | null;
  /** A publication was interrupted: the post may already be in the channel. */
  interrupted: boolean;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  /** Language of the caption and pictures: the one it was published in, else the one asked. */
  language: LanguageCode;
  /** Link of the post in a public channel. */
  postUrl: string | null;
  /** A draft that publishes by itself: when and in which language; `null`: by hand only. */
  schedule: { at: string; language: LanguageCode } | null;
  /** War calls: what the administrator wrote; `null` for the other kinds. */
  warCall: WarCallFields | null;
  /** War calls: the "I'm in / I'm out" buttons and the answers given; `null` for the other kinds. */
  rsvp: {
    buttons: boolean;
    /** One per Telegram user, latest first. */
    answers: RsvpAnswer[];
  } | null;
}

/** Kind of war of a war call. */
export type WarCallType = 'regular' | 'friendly';

/** What an administrator writes in a war call. */
export interface WarCallFields {
  /** Start of the war search (ISO). */
  startsAt: string;
  warType: WarCallType;
  opponent: string | null;
  /** Words put in the caption (`**text**` in bold). */
  message: string | null;
}

/** A war call as sent to the backend (`POST /admin/announcements`, `PUT …/war-call`). */
export interface WarCallInput extends WarCallFields {
  clanTag: string;
}

/** A new war call: its fields, the buttons and, optionally, when it publishes by itself. */
export interface NewWarCall extends WarCallInput {
  rsvpButtons: boolean;
  scheduledAt: string | null;
}

/** An answer to the buttons of a war call. */
export interface RsvpAnswer {
  /** Name on Telegram. */
  name: string;
  username: string | null;
  answer: 'yes' | 'no';
  answeredAt: string;
}

/** A draft waiting for a decision, as the list shows it (`GET /admin/announcements`). */
export interface AnnouncementDraftRow extends AnnouncementSubject {
  id: string;
  state: 'draft' | 'publishing';
  /** When the draft was prepared. */
  createdAt: string;
  captionEdited: boolean;
  /** The last publication failed (the error comes with the whole announcement). */
  failed: boolean;
  /** A publication was interrupted: the post may already be in the channel. */
  interrupted: boolean;
  /** When it publishes by itself; `null`: by hand only. */
  scheduledAt: string | null;
}

/** Options of the filters of the drafts, and how many wait (whatever the filters). */
export interface AnnouncementDraftsSummary {
  clans: { tag: string; name: string }[];
  drafts: number;
}

/** An announcement published or discarded (`GET /admin/announcements/history`). */
export interface AnnouncementHistoryRow extends AnnouncementSubject {
  id: string;
  state: 'published' | 'discarded';
  /** When it was published, or discarded. */
  date: string;
  /** Language it was published in; `null` for a discarded one. */
  language: LanguageCode | null;
  /** Username of the administrator who decided; `null` when unknown. */
  decidedBy: string | null;
  /** Link of the post in a public channel. */
  postUrl: string | null;
}

/** Options of the filters of the history: the clans met in it. */
export interface AnnouncementHistorySummary {
  clans: { tag: string; name: string }[];
}

/** Colours of a clan on the site: a preset drawn by hand, or `custom` from its two colours. */
export type ClanLookName = 'black' | 'red' | 'gold' | 'custom';

/** Pictures of a clan: its crest and its mascot in up to five poses. */
export const CLAN_IMAGE_SLOTS = ['crest', 'stand', 'guard', 'heart', 'fist', 'oath'] as const;
export type ClanImageSlot = (typeof CLAN_IMAGE_SLOTS)[number];

/** A picture of a clan (WebP at `/clan-images/{key}/{variant}`), with the size of its largest variant. */
export interface ClanImageRef {
  key: string;
  width: number;
  height: number;
}

/** Duties of a clan beyond being followed: `cwlOverflow` takes the players left out of the CWL line-up. */
export type ClanRoleName = 'cwlOverflow';

/** A clan of the alliance as the administrators manage it (`/admin/clans`). */
export interface AdminClan {
  tag: string;
  name: string;
  slug: string;
  look: ClanLookName;
  colors: { base: string; accent: string } | null;
  order: number;
  status: 'active' | 'archived';
  roles: ClanRoleName[];
  trackedSince: string;
  archivedAt: string | null;
  legacy: boolean;
  /** The main clan (`CLAN_TAG`): always first, never archived. */
  main: boolean;
  badgeUrl: string | null;
  images: Record<ClanImageSlot, ClanImageRef | null>;
}

/** A clan of the game read live, before it is added. */
export interface ClanLookup {
  tag: string;
  name: string;
  clanLevel: number;
  members: number;
  badgeUrl: string | null;
  /** Its state when it is already one of the site's clans. */
  registered: 'active' | 'archived' | null;
}

/** Fields of a clan the administrators choose. */
export interface ClanSettings {
  slug: string;
  look: ClanLookName;
  colors: { base: string; accent: string } | null;
  roles: ClanRoleName[];
}
