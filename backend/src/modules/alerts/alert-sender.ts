import { TelegramApiError, telegramApi } from '@/lib/telegram/telegram-client';
import { AlertKind, alertExpiry, AlertMessageModel, SILENT_ALERT_KINDS } from './alert.model';

/** A claim older than this whose message never got its id (process stopped mid-send) is free again. */
const STALE_CLAIM_MS = 10 * 60_000;

export interface AlertSendOptions {
  /** Keys of earlier alerts of the same event: the new message replies to the first one sent. */
  replyTo?: string[];
}

/**
 * Sends the alerts of a run to the alerts chat, each once (`AlertMessages.key` is unique: a key is
 * claimed before the message goes out, released when Telegram refuses it, so the next run tries
 * again). Scoreboards are sent once and then edited when their text changes.
 */
export class AlertSender {
  /** Keys sent or edited in this run (logs, tests). */
  readonly sent: string[] = [];
  readonly edited: string[] = [];

  constructor(
    private readonly chatId: number,
    private readonly now: Date,
  ) {}

  /** The alert was already dealt with (sent, being sent, or skipped). */
  async has(key: string): Promise<boolean> {
    return !!(await AlertMessageModel.exists({ key }));
  }

  /** At least one of the alerts was sent (the event was followed). */
  async anySent(keys: string[]): Promise<boolean> {
    return !!(await AlertMessageModel.exists({ key: { $in: keys }, state: 'sent' }));
  }

  /**
   * Sends an alert once. `text` `null`: due but with nothing to say (a reminder when everybody
   * attacked): recorded as skipped, never sent later.
   */
  async send(key: string, kind: AlertKind, clanTag: string, text: string | null, options: AlertSendOptions = {}): Promise<void> {
    if (!(await this.claim(key, kind, clanTag, text === null ? 'skipped' : 'sending'))) return;
    if (text === null) return;
    const replyId = await this.replyId(options.replyTo ?? []);
    try {
      const message = await telegramApi<{ message_id: number }>('sendMessage', {
        chat_id: this.chatId,
        text,
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
        disable_notification: SILENT_ALERT_KINDS.has(kind),
        ...(replyId ? { reply_parameters: { message_id: replyId, allow_sending_without_reply: true } } : {}),
      });
      await AlertMessageModel.updateOne({ key }, { $set: { state: 'sent', messageId: message.message_id, text } });
      this.sent.push(key);
    } catch (error) {
      await AlertMessageModel.deleteOne({ key, state: 'sending' });
      throw error;
    }
  }

  /** A scoreboard: sent the first time, then edited when its text changed. */
  async board(key: string, kind: AlertKind, clanTag: string, text: string, options: AlertSendOptions = {}): Promise<void> {
    if (await this.has(key)) await this.edit(key, text);
    else await this.send(key, kind, clanTag, text, options);
  }

  /** Edits a scoreboard already sent (its last text, once the event is over); nothing if it was never sent. */
  async edit(key: string, text: string): Promise<void> {
    const doc = await AlertMessageModel.findOne({ key, state: 'sent' }).lean();
    if (!doc?.messageId || !doc.chatId || doc.text === text) return;
    try {
      await telegramApi('editMessageText', {
        chat_id: doc.chatId,
        message_id: doc.messageId,
        text,
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
      });
      this.edited.push(key);
    } catch (error) {
      if (!(error instanceof TelegramApiError) || error.status !== 400) throw error;
      if (!/not modified/i.test(error.message)) {
        // Deleted from the channel, or too old to be edited: the scoreboard stops there.
        console.warn(`[alerts] ${key} can no longer be edited: ${error.message}`);
        await AlertMessageModel.updateOne({ key }, { $set: { messageId: null } });
        return;
      }
    }
    await AlertMessageModel.updateOne({ key }, { $set: { text } });
  }

  private async claim(key: string, kind: AlertKind, clanTag: string, state: 'sending' | 'skipped'): Promise<boolean> {
    await AlertMessageModel.deleteOne({ key, state: 'sending', updatedAt: { $lt: new Date(this.now.getTime() - STALE_CLAIM_MS) } });
    try {
      await AlertMessageModel.create({ key, kind, clanTag, state, chatId: this.chatId, expiresAt: alertExpiry(this.now) });
      return true;
    } catch (error) {
      if ((error as { code?: number }).code === 11000) return false;
      throw error;
    }
  }

  private async replyId(keys: string[]): Promise<number | null> {
    for (const key of keys) {
      const doc = await AlertMessageModel.findOne({ key, state: 'sent', chatId: this.chatId }).select('messageId').lean();
      if (doc?.messageId) return doc.messageId;
    }
    return null;
  }
}
