import { ApiError, throwException } from '@/lib/http/api-error';
import { MessageKey } from '@/lib/http/message-key';
import { AnnouncementModel, AnnouncementState } from './announcement.model';
import { AnnouncementLanguage } from './announcement-texts';
import { AnnouncementView, findDraft, publishAnnouncement, viewOf } from './announcements.service';

/**
 * Automatic publication of drafts: an administrator sets when a draft goes out (and in which
 * language); a timer of the backend publishes the drafts due ({@link publishDueAnnouncements}). A
 * publication that fails leaves a draft with the error and no schedule, as a publication by hand.
 */

/** Every this often the drafts due are published. */
export const SCHEDULE_CHECK_EVERY_MS = 30_000;
/**
 * A draft due longer ago than this (the backend was down at the time) is not published any more:
 * a call to a war already started would be news no longer. It stays a draft, with the error.
 */
export const SCHEDULE_MISSED_AFTER_MS = 60 * 60_000;

/** A publication time must be in the future. */
export function assertScheduleAhead(at: Date, now = new Date()): void {
  if (at.getTime() <= now.getTime()) throwException(400, [{ key: MessageKey.SCHEDULE_IN_THE_PAST, field: 'at' }]);
}

/** Sets when a draft publishes by itself (in the language given), or `null` to publish it by hand only. */
export async function scheduleAnnouncement(
  id: string,
  at: Date | null,
  userId: string,
  language: AnnouncementLanguage,
  now = new Date(),
): Promise<AnnouncementView> {
  if (at) assertScheduleAhead(at, now);
  await findDraft(id);
  const doc = await AnnouncementModel.findOneAndUpdate(
    { _id: id, state: AnnouncementState.DRAFT },
    // A new time is a new chance: the error of a failed attempt goes away.
    { $set: { schedule: at ? { at, language, by: userId } : null, ...(at ? { error: null } : {}) } },
    { returnDocument: 'after' },
  );
  if (!doc) throwException(409, MessageKey.ANNOUNCEMENT_NOT_DRAFT);
  return viewOf(doc, language);
}

/**
 * Publishes the drafts whose time has come, oldest first. Each is taken off the schedule before it
 * goes out, so it is tried once (two timers never publish it twice). Returns the ids published.
 */
export async function publishDueAnnouncements(now = new Date()): Promise<string[]> {
  const published: string[] = [];
  for (;;) {
    const doc = await AnnouncementModel.findOneAndUpdate(
      { state: AnnouncementState.DRAFT, 'schedule.at': { $lte: now } },
      { $set: { schedule: null } },
      { sort: { 'schedule.at': 1 }, returnDocument: 'before' },
    );
    if (!doc?.schedule) return published;
    const { at, language, by } = doc.schedule;
    if (now.getTime() - at.getTime() > SCHEDULE_MISSED_AFTER_MS) {
      await failed(doc._id, `scheduled publication missed (due ${at.toISOString()}, the server was not running)`);
      console.warn(`[announcements] ${doc.key} not published: its time (${at.toISOString()}) passed long ago`);
      continue;
    }
    try {
      await publishAnnouncement(doc._id.toString(), by, language as AnnouncementLanguage);
      published.push(doc._id.toString());
    } catch (error) {
      // Telegram's refusals are saved by the publication itself (502); the others are saved here.
      if (!(error instanceof ApiError) || error.statusCode !== 502) {
        await failed(doc._id, `scheduled publication failed: ${(error as Error).message}`);
      }
      console.warn(`[announcements] ${doc.key} not published at its time: ${(error as Error).message}`);
    }
  }
}

async function failed(id: unknown, message: string): Promise<void> {
  await AnnouncementModel.updateOne({ _id: id, state: AnnouncementState.DRAFT }, { $set: { error: message.slice(0, 300) } });
}
