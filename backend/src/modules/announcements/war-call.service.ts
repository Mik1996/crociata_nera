import { Types } from 'mongoose';
import { ApiError, throwException } from '@/lib/http/api-error';
import { MessageKey } from '@/lib/http/message-key';
import { TelegramApiError, telegramApi } from '@/lib/telegram/telegram-client';
import { clanName, WarCallData } from './announcement-data';
import { AnnouncementDocument, AnnouncementKind, AnnouncementModel, AnnouncementState, RSVP_ANSWERS, RsvpAnswer } from './announcement.model';
import { AnnouncementLanguage, announcementTexts, DEFAULT_ANNOUNCEMENT_LANGUAGE } from './announcement-texts';
import { WarCallInput } from './announcements.schemas';
import { AnnouncementView, findAnnouncement, findDraft, postKeyboard, viewOf } from './announcements.service';
import { assertScheduleAhead } from './announcement-schedule.service';

/**
 * War calls: announcements written by an administrator whenever they like (clan, day and time of the
 * war, words of their own), drafts like the others until published, by hand or at a time set. Their
 * post may carry "I'm in / I'm out" buttons: every Telegram user has one answer, which they can
 * change; the buttons show how many answered each, and the administration sees who.
 */

function warCallData(input: WarCallInput): WarCallData {
  return {
    kind: 'warCall',
    clanTag: input.clanTag,
    clanName: clanName(input.clanTag),
    startsAt: input.startsAt.toISOString(),
    warType: input.warType,
    opponent: input.opponent,
    message: input.message,
  };
}

/** Creates the draft of a war call, with its buttons and, when given, its automatic publication. */
export async function createWarCall(
  input: WarCallInput & { rsvpButtons: boolean; scheduledAt: Date | null },
  userId: string,
  language: AnnouncementLanguage,
  now = new Date(),
): Promise<AnnouncementView> {
  if (input.scheduledAt) assertScheduleAhead(input.scheduledAt, now);
  const id = new Types.ObjectId();
  const data = warCallData(input);
  const doc = await AnnouncementModel.create({
    _id: id,
    key: `warCall:${id.toString()}`,
    kind: AnnouncementKind.WAR_CALL,
    clanTag: data.clanTag,
    subject: data.startsAt,
    data,
    rsvpButtons: input.rsvpButtons,
    schedule: input.scheduledAt ? { at: input.scheduledAt, language, by: userId } : null,
  });
  return viewOf(doc, language);
}

async function findWarCallDraft(id: string): Promise<AnnouncementDocument> {
  const doc = await findDraft(id);
  if (doc.kind !== AnnouncementKind.WAR_CALL) throwException(409, MessageKey.ANNOUNCEMENT_NOT_WAR_CALL);
  return doc;
}

/**
 * Changes what a war call says, while it is a draft. A caption written by hand goes back to the
 * generated one when anything changes: it would keep the old day, time or opponent.
 */
export async function updateWarCall(id: string, input: WarCallInput, language: AnnouncementLanguage): Promise<AnnouncementView> {
  const found = await findWarCallDraft(id);
  const data = warCallData(input);
  const changed = JSON.stringify(data) !== JSON.stringify(found.data);
  const doc = await AnnouncementModel.findOneAndUpdate(
    { _id: id, state: AnnouncementState.DRAFT },
    { $set: { data, clanTag: data.clanTag, subject: data.startsAt, ...(changed ? { caption: null } : {}) } },
    { returnDocument: 'after' },
  );
  if (!doc) throwException(409, MessageKey.ANNOUNCEMENT_NOT_DRAFT);
  return viewOf(doc, language);
}

/**
 * Puts the "I'm in / I'm out" buttons on a war call, or takes them off: a draft gets them when
 * published, a published one has its post changed at once (the answers given are kept).
 */
export async function setRsvpButtons(id: string, enabled: boolean, language: AnnouncementLanguage): Promise<AnnouncementView> {
  const found = await findAnnouncement(id);
  if (found.kind !== AnnouncementKind.WAR_CALL) throwException(409, MessageKey.ANNOUNCEMENT_NOT_WAR_CALL);
  if (found.state !== AnnouncementState.DRAFT && found.state !== AnnouncementState.PUBLISHED) {
    throwException(409, MessageKey.ANNOUNCEMENT_NOT_DRAFT);
  }
  const doc = await AnnouncementModel.findOneAndUpdate(
    { _id: id, state: found.state },
    { $set: { rsvpButtons: enabled } },
    { returnDocument: 'after' },
  );
  if (!doc) throwException(409, MessageKey.ANNOUNCEMENT_NOT_DRAFT);
  if (doc.state === AnnouncementState.PUBLISHED && found.rsvpButtons !== enabled) {
    try {
      await editKeyboard(doc);
    } catch (error) {
      // The post did not change: the switch goes back as it was.
      await AnnouncementModel.updateOne({ _id: doc._id }, { $set: { rsvpButtons: found.rsvpButtons } });
      if (!(error instanceof TelegramApiError)) throw error;
      console.warn(`[announcements] buttons of ${doc.key} not changed: ${error.message}`);
      throw new ApiError(502, [{ key: MessageKey.TELEGRAM_API_UNAVAILABLE }]);
    }
  }
  return viewOf(doc, language);
}

/** Puts on the post the buttons the announcement has now (with the counts of the answers). */
async function editKeyboard(doc: AnnouncementDocument): Promise<void> {
  const messageId = doc.messageIds[0];
  if (doc.chatId == null || messageId == null) return;
  const language = (doc.language as AnnouncementLanguage | null) ?? DEFAULT_ANNOUNCEMENT_LANGUAGE;
  try {
    await telegramApi('editMessageReplyMarkup', {
      chat_id: doc.chatId,
      message_id: messageId,
      reply_markup: { inline_keyboard: postKeyboard(doc, language) },
    });
  } catch (error) {
    // Two taps that leave the counts as they were.
    if (error instanceof TelegramApiError && /message is not modified/i.test(error.message)) return;
    throw error;
  }
}

/** A refresh of the buttons of a post in progress; `again`: answers came meanwhile, one more edit. */
interface Refresh {
  done: Promise<void>;
  again: boolean;
}

/** The refreshes in progress, by announcement: one edit at a time. */
const refreshing = new Map<string, Refresh>();
/** Announcements waiting for the time Telegram asked (429): their next edit is already planned. */
const waiting = new Set<string>();

/** Most seconds waited before trying again an edit Telegram asked to slow down (429). */
const MAX_RETRY_AFTER_S = 30;

/**
 * Brings the counts on the buttons of a post up to date. Taps coming while an edit is in progress
 * make one more edit, not one each (it reads the latest answers); when Telegram asks to slow down,
 * a single edit is planned at the time it gives, and the taps meanwhile wait for it.
 */
export function refreshRsvpButtons(id: string): Promise<void> {
  if (waiting.has(id)) return Promise.resolve();
  const current = refreshing.get(id);
  if (current) {
    current.again = true;
    return current.done;
  }
  const refresh: Refresh = { done: Promise.resolve(), again: false };
  refreshing.set(id, refresh);
  refresh.done = (async () => {
    try {
      do {
        refresh.again = false;
        const retryAfter = await editButtonsOnce(id);
        if (retryAfter !== null) {
          waiting.add(id);
          setTimeout(() => {
            waiting.delete(id);
            void refreshRsvpButtons(id);
          }, Math.min(retryAfter, MAX_RETRY_AFTER_S) * 1000).unref?.();
          return;
        }
      } while (refresh.again);
    } finally {
      refreshing.delete(id);
    }
  })();
  return refresh.done;
}

/** One edit of the buttons of a published post; the seconds Telegram asked to wait (429), else `null`. */
async function editButtonsOnce(id: string): Promise<number | null> {
  const doc = await AnnouncementModel.findById(id);
  if (!doc || doc.state !== AnnouncementState.PUBLISHED) return null;
  try {
    await editKeyboard(doc);
    return null;
  } catch (error) {
    console.warn(`[announcements] buttons of ${doc.key} not refreshed: ${(error as Error).message}`);
    return error instanceof TelegramApiError ? error.retryAfter : null;
  }
}

/** The part of a Telegram update the buttons read: a tap on a button of a post. */
interface CallbackQuery {
  id: string;
  from?: { id: number; first_name?: string; last_name?: string; username?: string };
  message?: { message_id: number; chat?: { id: number } };
  data?: string;
}

const RSVP_DATA = new RegExp(`^rsvp:([0-9a-f]{24}):(${RSVP_ANSWERS.join('|')})$`);

/**
 * Reads a tap on the "I'm in / I'm out" buttons of a war call (`callback_query`): the answer of the
 * Telegram user is saved (replacing the one given before), Telegram shows them it was saved, and the
 * counts on the buttons are refreshed. A tap on the buttons of a post that no longer has them is
 * answered "closed". Returns `false` when the update is not a tap on these buttons.
 */
export async function handleRsvpUpdate(update: unknown, now = new Date()): Promise<boolean> {
  const query = (update as { callback_query?: CallbackQuery } | null)?.callback_query;
  const match = query?.data ? RSVP_DATA.exec(query.data) : null;
  if (!query || !match) return false;
  const [, id, answer] = match as unknown as [string, string, RsvpAnswer];

  const doc = await AnnouncementModel.findOne({ _id: id, kind: AnnouncementKind.WAR_CALL, state: AnnouncementState.PUBLISHED });
  const t = announcementTexts((doc?.language as AnnouncementLanguage | null) ?? DEFAULT_ANNOUNCEMENT_LANGUAGE);
  const fromThePost =
    !!doc && doc.chatId === query.message?.chat?.id && query.message?.message_id === doc.messageIds[0];
  const user = query.from;
  if (!doc || !doc.rsvpButtons || !fromThePost || !user) {
    await answerQuery(query.id, t.rsvp.closed);
    return true;
  }

  const name = [user.first_name, user.last_name].filter(Boolean).join(' ').trim() || user.username || String(user.id);
  const fields = { name, username: user.username ?? null, answer, answeredAt: now };
  // The answer of who already answered is replaced, otherwise added: one per user.
  const changed = await AnnouncementModel.updateOne(
    { _id: id, 'rsvps.userId': user.id },
    { $set: Object.fromEntries(Object.entries(fields).map(([k, v]) => [`rsvps.$.${k}`, v])) },
  );
  if (!changed.matchedCount) {
    await AnnouncementModel.updateOne({ _id: id, 'rsvps.userId': { $ne: user.id } }, { $push: { rsvps: { userId: user.id, ...fields } } });
  }
  await answerQuery(query.id, t.rsvp.saved(answer));
  await refreshRsvpButtons(id);
  return true;
}

/** Tells the user who tapped what happened (a small notice in Telegram); failures only logged. */
async function answerQuery(queryId: string, text: string): Promise<void> {
  try {
    await telegramApi('answerCallbackQuery', { callback_query_id: queryId, text });
  } catch (error) {
    console.warn(`[announcements] tap not answered: ${(error as Error).message}`);
  }
}
