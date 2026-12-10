import { ApiError, throwException } from '@/lib/http/api-error';
import { MessageKey } from '@/lib/http/message-key';
import { TelegramApiError, telegramApi } from '@/lib/telegram/telegram-client';
import { assertConfigured } from '../telegram/telegram-chats.service';
import { TelegramChatModel, TelegramChatPurpose } from '../telegram/telegram-chat.model';
import { alertConfig } from './alert-settings.service';
import { alertTexts } from './alert-texts';

/**
 * Sends a test message to the alerts chat (administrators), in the language of the alerts: to see
 * that the bot can write there. 409 without Telegram or without an alerts chat the bot can write in.
 */
export async function sendTestAlert(): Promise<void> {
  assertConfigured();
  const chat = await TelegramChatModel.findOne({ purpose: TelegramChatPurpose.ALERTS }).select('chatId canPost').lean();
  if (!chat?.canPost) throwException(409, MessageKey.TELEGRAM_NO_ALERTS_CHAT);
  const { language } = await alertConfig();
  try {
    await telegramApi('sendMessage', { chat_id: chat.chatId, text: alertTexts(language).test, disable_notification: true });
  } catch (error) {
    if (!(error instanceof TelegramApiError)) throw error;
    console.warn(`[alerts] test message not sent: ${error.message}`);
    if (error.status === 403) {
      await TelegramChatModel.updateOne({ chatId: chat.chatId }, { $set: { canPost: false } });
      throw new ApiError(409, [{ key: MessageKey.TELEGRAM_NO_ALERTS_CHAT }]);
    }
    throw new ApiError(502, [{ key: MessageKey.TELEGRAM_API_UNAVAILABLE }]);
  }
}
