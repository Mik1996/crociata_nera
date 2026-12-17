import { allianceClanTags, clanWithRole, primaryClanTag } from '@/lib/coc/alliance-clans';
import { ClanRole } from '@/modules/clans/clan.model';
import { AnnouncementLanguage } from './announcement-texts';
import { AnnouncementKind, AnnouncementModel, AnnouncementSettingsModel, AnnouncementState, AUTOMATIC_KINDS } from './announcement.model';

const SETTINGS_KEY = 'kinds';
/**
 * A draft of a kind that publishes by itself for its clan goes out this long after it is prepared: time for the
 * next syncs to correct its figures, and for an administrator to stop it.
 */
export const AUTO_PUBLISH_DELAY_MS = 10 * 60_000;

interface KindState {
  enabled: boolean;
  changedAt: Date;
}

/** Who turned the automatic publication on (user id) and the language the posts go out in. */
export interface AutoPublish {
  by: string;
  language: AnnouncementLanguage;
}

/** Automatic publication for a clan: the language of the posts; `null`: drafts wait for an administrator. */
export interface ClanAutoPublish {
  clanTag: string;
  language: AnnouncementLanguage | null;
}

export interface AnnouncementKindSetting {
  kind: AnnouncementKind;
  enabled: boolean;
  /** Every active clan the kind has drafts for, in the order of the alliance. */
  autoPublish: ClanAutoPublish[];
}

/** A change to a kind; the clans left out of `autoPublish` stay as they are. */
export interface AnnouncementKindChange {
  kind: AnnouncementKind;
  enabled: boolean;
  autoPublish?: ClanAutoPublish[];
}

export interface AnnouncementSettings {
  /** Every kind the backend prepares, in the order of `ANNOUNCEMENT_KINDS` (war calls are written by hand). */
  kinds: AnnouncementKindSetting[];
}

/** Which kinds get drafts, and from when (`null`: always on, no start of their own). */
export interface KindGate {
  enabled(kind: AnnouncementKind): boolean;
  /** When the kind was last turned on: what happened before is not announced. */
  since(kind: AnnouncementKind): Date | null;
}

type SavedKinds = Partial<Record<AnnouncementKind, KindState>>;
type SavedAutoPublish = Partial<Record<AnnouncementKind, Record<string, AutoPublish>>>;

async function savedSettings(): Promise<{ kinds: SavedKinds; autoPublish: SavedAutoPublish }> {
  const doc = await AnnouncementSettingsModel.findOne({ key: SETTINGS_KEY }).lean();
  return {
    kinds: (doc?.kinds as SavedKinds | null) ?? {},
    autoPublish: (doc?.autoPublish as SavedAutoPublish | null) ?? {},
  };
}

/** The active clans a kind has drafts for: every one, but line-ups (the main clan and the overflow clan). */
function clansOf(kind: AnnouncementKind): string[] {
  if (kind !== AnnouncementKind.LINEUP) return allianceClanTags();
  const lineups = [primaryClanTag(), clanWithRole(ClanRole.CWL_OVERFLOW)];
  return allianceClanTags().filter((tag) => lineups.includes(tag));
}

export async function announcementSettings(): Promise<AnnouncementSettings> {
  const { kinds, autoPublish } = await savedSettings();
  return {
    kinds: AUTOMATIC_KINDS.map((kind) => ({
      kind,
      enabled: kinds[kind]?.enabled ?? true,
      autoPublish: clansOf(kind).map((clanTag) => ({ clanTag, language: autoPublish[kind]?.[clanTag]?.language ?? null })),
    })),
  };
}

/**
 * Turns kinds, and their automatic publication per clan, on or off (the others stay as they are), as
 * asked by the user `by`. A kind that changes gets a new `changedAt`. Turning the automatic publication
 * off also stops the drafts it had scheduled: they wait for an administrator.
 */
export async function updateAnnouncementSettings(
  changes: AnnouncementKindChange[],
  by: string,
  now = new Date(),
): Promise<AnnouncementSettings> {
  const { kinds } = await savedSettings();
  const set: Record<string, KindState | AutoPublish> = {};
  const unset: Record<string, ''> = {};
  const stopped: { kind: AnnouncementKind; clanTag: string }[] = [];
  for (const { kind, enabled, autoPublish = [] } of changes) {
    if ((kinds[kind]?.enabled ?? true) !== enabled) set[`kinds.${kind}`] = { enabled, changedAt: now };
    for (const { clanTag, language } of autoPublish) {
      if (language) set[`autoPublish.${kind}.${clanTag}`] = { by, language };
      else {
        unset[`autoPublish.${kind}.${clanTag}`] = '';
        stopped.push({ kind, clanTag });
      }
    }
  }
  if (Object.keys(set).length || stopped.length) {
    await AnnouncementSettingsModel.updateOne({ key: SETTINGS_KEY }, { $set: set, $unset: unset }, { upsert: true });
  }
  if (stopped.length) {
    await AnnouncementModel.updateMany(
      { state: AnnouncementState.DRAFT, $or: stopped, 'schedule.automatic': true },
      { $set: { schedule: null } },
    );
  }
  return announcementSettings();
}

/** The schedule a new draft starts with: `null` when its kind waits for an administrator for the clan. */
export async function automaticSchedule(kind: AnnouncementKind, clanTag: string, now = new Date()) {
  const auto = (await savedSettings()).autoPublish[kind]?.[clanTag];
  return auto ? { ...auto, at: new Date(now.getTime() + AUTO_PUBLISH_DELAY_MS), automatic: true } : null;
}

export async function kindGate(): Promise<KindGate> {
  const { kinds } = await savedSettings();
  return {
    enabled: (kind) => kinds[kind]?.enabled ?? true,
    since: (kind) => {
      const state = kinds[kind];
      return state?.enabled ? new Date(state.changedAt) : null;
    },
  };
}

/** The later of two starts (`null`: none). */
export function laterOf(a: Date, b: Date | null): Date {
  return b && b > a ? b : a;
}
