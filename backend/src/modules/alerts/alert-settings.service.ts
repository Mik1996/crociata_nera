import { allianceClanTags } from '@/lib/coc/alliance-clans';
import { ANNOUNCEMENT_LANGUAGES, AnnouncementLanguage, DEFAULT_ANNOUNCEMENT_LANGUAGE } from '../announcements/announcement-texts';
import { ALERT_KINDS, AlertKind, AlertSettingsModel } from './alert.model';

const SETTINGS_KEY = 'alerts';

/** Default hours before the end of a war (or CWL battle day) for its reminder. */
export const DEFAULT_WAR_REMINDER_HOURS = 3;
/** Default hours before the end of a Raid Weekend for its reminder (Sunday evening in Italy). */
export const DEFAULT_RAID_REMINDER_HOURS = 12;
/** Longest wait a reminder can be set to: a battle day lasts 24 hours, a Raid Weekend 72. */
export const MAX_WAR_REMINDER_HOURS = 23;
export const MAX_RAID_REMINDER_HOURS = 71;

export interface AlertSwitch {
  kind: AlertKind;
  clanTag: string;
  enabled: boolean;
}

/** Settings as the administration shows them. */
export interface AlertSettings {
  language: AnnouncementLanguage;
  warReminderHours: number;
  raidReminderHours: number;
  /** Every kind for every active clan of the alliance (kinds in the order of `ALERT_KINDS`). */
  switches: AlertSwitch[];
}

/** Settings as the live alerts read them. */
export interface AlertConfig extends Omit<AlertSettings, 'switches'> {
  enabled(kind: AlertKind, clanTag: string): boolean;
  /** At least one kind is on for the clan. */
  anyFor(clanTag: string): boolean;
}

const pair = (kind: AlertKind, clanTag: string) => `${kind}@${clanTag}`;

async function saved() {
  const doc = await AlertSettingsModel.findOne({ key: SETTINGS_KEY }).lean();
  const language = ANNOUNCEMENT_LANGUAGES.find((l) => l === doc?.language) ?? DEFAULT_ANNOUNCEMENT_LANGUAGE;
  return {
    disabled: new Set(doc?.disabled ?? []),
    language,
    warReminderHours: doc?.warReminderHours ?? DEFAULT_WAR_REMINDER_HOURS,
    raidReminderHours: doc?.raidReminderHours ?? DEFAULT_RAID_REMINDER_HOURS,
  };
}

export async function alertConfig(): Promise<AlertConfig> {
  const { disabled, ...rest } = await saved();
  const enabled = (kind: AlertKind, clanTag: string) => !disabled.has(pair(kind, clanTag));
  return { ...rest, enabled, anyFor: (clanTag) => ALERT_KINDS.some((kind) => enabled(kind, clanTag)) };
}

export async function alertSettings(): Promise<AlertSettings> {
  const { disabled, ...rest } = await saved();
  const clans = allianceClanTags();
  return {
    ...rest,
    switches: ALERT_KINDS.flatMap((kind) => clans.map((clanTag) => ({ kind, clanTag, enabled: !disabled.has(pair(kind, clanTag)) }))),
  };
}

/** Changes the settings given (the others stay as they are). */
export async function updateAlertSettings(changes: Partial<Omit<AlertSettings, 'switches'>> & { switches?: AlertSwitch[] }): Promise<AlertSettings> {
  const set: Record<string, unknown> = {};
  if (changes.language !== undefined) set['language'] = changes.language;
  if (changes.warReminderHours !== undefined) set['warReminderHours'] = changes.warReminderHours;
  if (changes.raidReminderHours !== undefined) set['raidReminderHours'] = changes.raidReminderHours;
  const on = (changes.switches ?? []).filter((s) => s.enabled).map((s) => pair(s.kind, s.clanTag));
  const off = (changes.switches ?? []).filter((s) => !s.enabled).map((s) => pair(s.kind, s.clanTag));
  // Two steps: MongoDB refuses `$pull` and `$addToSet` on the same field in one update.
  if (on.length || Object.keys(set).length) {
    await AlertSettingsModel.updateOne(
      { key: SETTINGS_KEY },
      { ...(Object.keys(set).length ? { $set: set } : {}), ...(on.length ? { $pull: { disabled: { $in: on } } } : {}) },
      { upsert: true },
    );
  }
  if (off.length) {
    await AlertSettingsModel.updateOne({ key: SETTINGS_KEY }, { $addToSet: { disabled: { $each: off } } }, { upsert: true });
  }
  return alertSettings();
}
