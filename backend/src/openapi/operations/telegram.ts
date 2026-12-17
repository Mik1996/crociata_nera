import { z } from 'zod';
import { ApiName } from '@/lib/http/api-name';
import { MessageKey as K } from '@/lib/http/message-key';
import { ANNOUNCEMENT_DRAFTS_TABLE, ANNOUNCEMENT_HISTORY_TABLE } from '@/modules/announcements/announcement.tables';
import {
  createWarCallSchema,
  discardAnnouncementsSchema,
  languageQuerySchema,
  MAX_DISCARDED_AT_ONCE,
  rsvpButtonsSchema,
  scheduleAnnouncementSchema,
  WAR_CALL_MESSAGE_LIMIT,
  WAR_CALL_OPPONENT_LIMIT,
  warCallSchema,
  updateAnnouncementSchema,
  updateAnnouncementSettingsSchema,
} from '@/modules/announcements/announcements.schemas';
import { addChatSchema, updateChatSchema } from '@/modules/telegram/telegram.schemas';
import { alertSamplesSchema, updateAlertSettingsSchema } from '@/modules/alerts/alerts.schemas';
import { MAX_RAID_REMINDER_HOURS, MAX_WAR_REMINDER_HOURS } from '@/modules/alerts/alert-settings.service';
import {
  Announcement,
  AnnouncementDraftsPage,
  AnnouncementHistoryPage,
  AnnouncementsDiscarded,
  AnnouncementSettings,
  AlertSamplesSent,
  AlertSettings,
  TelegramChat,
  TelegramStatus,
} from '../models/telegram';
import { ApiOperation, requestPart } from '../operation';
import { tableQueryPart } from '../table';

const languageQuery = requestPart(languageQuerySchema, {
  lang: {
    description:
      'Language of the generated captions and of the pictures: `it-IT` (default), `en-US` or `es-ES`. A published announcement keeps the language it went out in; a caption written by hand stays as written.',
    example: 'it-IT',
  },
});

const announcementPath = requestPart(z.object({ id: z.string() }), {
  id: { description: 'Announcement id.', example: '6740a1b2c3d4e5f6a7b8c9d0' },
});

/** Fields of a war call, as the body describes them. */
const warCallFields = {
  clanTag: { description: 'Clan of the alliance the war is for (its tag).', example: '#2J8JVVCLC' },
  startsAt: { description: 'Start of the war search, ISO 8601 with offset (shown in the time of Italy).', example: '2026-12-06T20:00:00.000Z' },
  warType: { description: '`regular` (default) or `friendly`.', example: 'regular' },
  opponent: { description: `Opponent, at most ${WAR_CALL_OPPONENT_LIMIT} characters. Optional.`, example: 'Les Invincibles' },
  message: {
    description: `Words of the administrator in the caption (\`**text**\` is bold), at most ${WAR_CALL_MESSAGE_LIMIT} visible characters. Optional.`,
    example: 'Tutti dentro: **attacchi entro le prime 12 ore!**',
  },
} as const;

const chatIdPath = requestPart(z.object({ chatId: z.string() }), {
  chatId: { description: 'Telegram id of the chat (channels are negative).', example: '-1001234567890' },
});

export const TELEGRAM_OPERATIONS: ApiOperation[] = [
  {
    method: 'POST',
    path: '/telegram/webhook',
    operationId: 'receiveTelegramUpdate',
    tag: 'System',
    summary: 'Receive an update of the Telegram bot',
    description:
      'Called by Telegram for every update of the bot (added to a channel, a post in a channel where it is an administrator, a tap on the "I\'m in / I\'m out" buttons of a war call…), with the header `X-Telegram-Bot-Api-Secret-Token`. The chats seen are saved for the administration, the answers to the war calls with their post. Disabled (404) while `TELEGRAM_WEBHOOK_SECRET` is not set.',
    access: 'telegram',
    rateLimit: ApiName.TELEGRAM_WEBHOOK,
    responses: { 200: { description: 'Update received.', result: null } },
    errors: { 401: [K.UNAUTHORIZED], 404: [K.NOT_FOUND] },
  },
  {
    method: 'GET',
    path: '/admin/telegram',
    operationId: 'getTelegramStatus',
    tag: 'Admin',
    summary: 'Get the Telegram bot status',
    description: 'The bot, the chats it was seen in with their town hall level, and how the posts of the bases stand.',
    access: 'admin',
    rateLimit: ApiName.ADMIN,
    responses: { 200: { description: 'Status of the bot.', result: TelegramStatus } },
  },
  {
    method: 'POST',
    path: '/admin/telegram/chats',
    operationId: 'addTelegramChat',
    tag: 'Admin',
    summary: 'Add a Telegram chat',
    description:
      'Adds a channel or group by its `@username` or id, reading from Telegram whether the bot can publish there. Needed for channels where the bot was already an administrator before the site started listening (Telegram does not announce them again); a post in the channel works too.',
    access: 'admin',
    rateLimit: ApiName.ADMIN,
    body: requestPart(addChatSchema, {
      chat: { description: '`@username` of the chat (`@` optional), or its numeric id.', example: '@crociata_basi_th18' },
    }),
    responses: {
      200: { description: 'The chat, as read from Telegram. The message has its name in `params.name`.', result: TelegramChat, messages: [K.TELEGRAM_CHAT_ADDED] },
    },
    errors: { 404: [K.TELEGRAM_CHAT_NOT_FOUND], 409: [K.TELEGRAM_NOT_CONFIGURED], 502: [K.TELEGRAM_API_UNAVAILABLE] },
  },
  {
    method: 'PATCH',
    path: '/admin/telegram/chats/{chatId}',
    operationId: 'updateTelegramChat',
    tag: 'Admin',
    summary: 'Bind a Telegram chat to a town hall, make it the announcements chat, or lock it',
    description:
      'Binds the chat to a town hall level: the published bases of that level are posted there (those waiting at once, a few seconds apart); posts of the level in another chat move (deleted there, sent here). `null` unbinds it: its posts are deleted and wait for another channel. A base lives in one chat only. A level goes to one chat only. `purpose: announcements` makes it the announcements chat, `purpose: alerts` the chat of the live alerts of wars, CWL and Raid Weekends (one only each): neither gets a town hall nor bases (`townHallLevel` must be `null`). `locked` locks the chat: its town hall and purpose cannot change (409) and it cannot be removed, until it is unlocked (the same request may unlock it and change its town hall).',
    access: 'admin',
    rateLimit: ApiName.ADMIN,
    params: chatIdPath,
    body: requestPart(updateChatSchema, {
      townHallLevel: { description: 'Town hall level, or `null` for none. Optional.', example: 18 },
      purpose: { description: '`bases`, `announcements` or `alerts`. Optional.', example: 'bases' },
      locked: { description: 'Locks (`true`) or unlocks (`false`) the chat. Optional; at least one field.', example: true },
    }),
    responses: {
      200: { description: 'The chat. The message has its name in `params.name`.', result: TelegramChat, messages: [K.TELEGRAM_CHAT_UPDATED] },
    },
    errors: {
      404: [K.TELEGRAM_CHAT_NOT_FOUND],
      409: [K.TELEGRAM_TOWN_HALL_TAKEN, K.TELEGRAM_CHAT_LOCKED, K.TELEGRAM_CHAT_NOT_FOR_BASES, K.TELEGRAM_ANNOUNCEMENTS_TAKEN, K.TELEGRAM_ALERTS_TAKEN],
    },
  },
  {
    method: 'DELETE',
    path: '/admin/telegram/chats/{chatId}',
    operationId: 'removeTelegramChat',
    tag: 'Admin',
    summary: 'Forget a Telegram chat',
    description:
      'Removes a chat from the list: its posts are deleted from it and wait for another channel of their town hall. A locked chat cannot be removed (409). It comes back if the bot sees it again.',
    access: 'admin',
    rateLimit: ApiName.ADMIN,
    params: chatIdPath,
    responses: { 200: { description: 'Chat forgotten.', result: null, messages: [K.TELEGRAM_CHAT_REMOVED] } },
    errors: { 404: [K.TELEGRAM_CHAT_NOT_FOUND], 409: [K.TELEGRAM_CHAT_LOCKED] },
  },
  {
    method: 'POST',
    path: '/admin/telegram/sync',
    operationId: 'syncTelegramPosts',
    tag: 'Admin',
    summary: 'Try the Telegram posts again',
    description:
      'Tries the failed posts of the bases again now, without waiting for their next automatic attempt. The posts go out in the background; the result is the status when the run starts.',
    access: 'admin',
    rateLimit: ApiName.ADMIN,
    responses: { 200: { description: 'Status of the bot.', result: TelegramStatus, messages: [K.TELEGRAM_SYNC_STARTED] } },
    errors: { 409: [K.TELEGRAM_NOT_CONFIGURED] },
  },
  {
    method: 'GET',
    path: '/admin/announcements',
    operationId: 'listAnnouncements',
    tag: 'Admin',
    summary: 'List the drafts of the Telegram announcements',
    description:
      'The drafts prepared by the backend for every clan of the alliance, and those being published, filtered, sorted and paged (newest first by default). Rows name the drafts only: `GET /admin/announcements/{id}` gives the caption and the pictures; the announcements published or discarded are in `GET /admin/announcements/history`. The query string is the one of every table (see the Tables tag). A draft is prepared when a month closes (wars, Raid Weekends and commendations of the month), a Clan War League season ends, a game season ends (donations), a record of the clan is beaten (perfect wars at every 25) or a member reaches a league higher than any before (Electro League 31 up to Legend League I, one draft per player) or a member ends a Legend League season in Legend League I among the first 10,000 of the world (trophies, world and country position); its figures follow the data until it is published.',
    access: 'admin',
    rateLimit: ApiName.ADMIN,
    query: tableQueryPart(ANNOUNCEMENT_DRAFTS_TABLE, 'Drafts'),
    responses: { 200: { description: 'A page of the drafts.', result: AnnouncementDraftsPage } },
    errors: { 400: [K.INVALID_FIELD] },
  },
  {
    method: 'POST',
    path: '/admin/announcements',
    operationId: 'createWarCall',
    tag: 'Admin',
    summary: 'Write a war call',
    description:
      'A new announcement of kind `warCall`, written by the administrator whenever they like: the clan, when the war search starts (shown in the time of Italy), the kind of war, the opponent and words of their own put in the caption. It is a draft like the others (looked at, caption changed, published or discarded). `rsvpButtons` puts the "I\'m in / I\'m out" buttons under the post: each Telegram user has one answer, which they can change, the buttons count them. `scheduledAt` publishes it by itself at that time, in `lang` (`PUT /admin/announcements/{id}/schedule` changes it).',
    access: 'admin',
    rateLimit: ApiName.ADMIN,
    query: languageQuery,
    body: requestPart(createWarCallSchema, {
      ...warCallFields,
      rsvpButtons: { description: 'Put the "I\'m in / I\'m out" buttons under the post. Default `false`.', example: true },
      scheduledAt: { description: 'When it publishes by itself (future, ISO 8601); `null` or missing: by hand only.', example: '2026-12-05T17:00:00.000Z' },
    }),
    responses: { 201: { description: 'The draft of the war call.', result: Announcement, messages: [K.ANNOUNCEMENT_CREATED] } },
    errors: { 400: [K.INVALID_FIELD, K.CAPTION_IS_TOO_LONG, K.SCHEDULE_IN_THE_PAST] },
  },
  {
    method: 'PUT',
    path: '/admin/announcements/{id}/war-call',
    operationId: 'updateWarCall',
    tag: 'Admin',
    summary: 'Change a war call',
    description: 'Changes what a war call says (every field, as when written), while it is a draft. A caption written by hand stays as written.',
    access: 'admin',
    rateLimit: ApiName.ADMIN,
    query: languageQuery,
    params: announcementPath,
    body: requestPart(warCallSchema, warCallFields),
    responses: { 200: { description: 'The war call.', result: Announcement, messages: [K.ANNOUNCEMENT_UPDATED] } },
    errors: {
      400: [K.INVALID_FIELD, K.CAPTION_IS_TOO_LONG],
      404: [K.ANNOUNCEMENT_NOT_FOUND],
      409: [K.ANNOUNCEMENT_NOT_DRAFT, K.ANNOUNCEMENT_NOT_WAR_CALL],
    },
  },
  {
    method: 'PUT',
    path: '/admin/announcements/{id}/schedule',
    operationId: 'scheduleAnnouncement',
    tag: 'Admin',
    summary: 'Schedule the publication of an announcement',
    description:
      'A draft (of any kind) publishes by itself at `at`, in the language `lang`, as if published by the administrator who set it. `at: null` takes it off the schedule. Checked every half a minute; if the publication fails the draft stays, with the error and no schedule; a time missed by more than an hour (backend down) is not published.',
    access: 'admin',
    rateLimit: ApiName.ADMIN,
    query: languageQuery,
    params: announcementPath,
    body: requestPart(scheduleAnnouncementSchema, {
      at: { description: 'When it publishes (future, ISO 8601), or `null`.', example: '2026-12-05T17:00:00.000Z' },
    }),
    responses: {
      200: { description: 'The announcement.', result: Announcement, messages: [K.ANNOUNCEMENT_SCHEDULED, K.ANNOUNCEMENT_UNSCHEDULED] },
    },
    errors: { 400: [K.INVALID_FIELD, K.SCHEDULE_IN_THE_PAST], 404: [K.ANNOUNCEMENT_NOT_FOUND], 409: [K.ANNOUNCEMENT_NOT_DRAFT] },
  },
  {
    method: 'PUT',
    path: '/admin/announcements/{id}/rsvp',
    operationId: 'setRsvpButtons',
    tag: 'Admin',
    summary: 'Put the "I\'m in / I\'m out" buttons on a war call, or take them off',
    description:
      'A draft gets the buttons when published; a published war call has its post changed at once (the answers given are kept and come back with the buttons). Taps on buttons taken off are answered "closed".',
    access: 'admin',
    rateLimit: ApiName.ADMIN,
    query: languageQuery,
    params: announcementPath,
    body: requestPart(rsvpButtonsSchema, { enabled: { description: '`true`: buttons on.', example: true } }),
    responses: {
      200: { description: 'The war call.', result: Announcement, messages: [K.RSVP_BUTTONS_ADDED, K.RSVP_BUTTONS_REMOVED] },
    },
    errors: {
      400: [K.INVALID_FIELD],
      404: [K.ANNOUNCEMENT_NOT_FOUND],
      409: [K.ANNOUNCEMENT_NOT_DRAFT, K.ANNOUNCEMENT_NOT_WAR_CALL],
      502: [K.TELEGRAM_API_UNAVAILABLE],
    },
  },
  {
    method: 'GET',
    path: '/admin/announcements/{id}',
    operationId: 'getAnnouncement',
    tag: 'Admin',
    summary: 'Get an announcement',
    description:
      'A whole announcement, as the administration opens it: the caption (the one written by an administrator, or the generated one in `lang`), how many pictures it has (`GET /admin/announcements/{id}/images/{page}`), the last error of a publication.',
    access: 'admin',
    rateLimit: ApiName.ADMIN,
    query: languageQuery,
    params: announcementPath,
    responses: { 200: { description: 'The announcement.', result: Announcement } },
    errors: { 404: [K.ANNOUNCEMENT_NOT_FOUND] },
  },
  {
    method: 'GET',
    path: '/admin/announcements/history',
    operationId: 'listAnnouncementHistory',
    tag: 'Admin',
    summary: 'History of the Telegram announcements',
    description:
      'The announcements published or discarded, filtered, sorted and paged (most recent first by default), with who decided and the link of the post. No caption nor pictures: `GET /admin/announcements/{id}/images/{page}` draws them. The query string is the one of every table (see the Tables tag).',
    access: 'admin',
    rateLimit: ApiName.ADMIN,
    query: tableQueryPart(ANNOUNCEMENT_HISTORY_TABLE, 'Announcements'),
    responses: { 200: { description: 'A page of the history.', result: AnnouncementHistoryPage } },
    errors: { 400: [K.INVALID_FIELD] },
  },
  {
    method: 'POST',
    path: '/admin/announcements/discard',
    operationId: 'discardAnnouncements',
    tag: 'Admin',
    summary: 'Discard several announcements',
    description: `Drops up to ${MAX_DISCARDED_AT_ONCE} drafts at once without publishing them (record announcements then wait for a better value). The ids no longer drafts (published or discarded meanwhile, or unknown) are left out: the result lists those discarded.`,
    access: 'admin',
    rateLimit: ApiName.ADMIN,
    body: requestPart(discardAnnouncementsSchema, {
      ids: { description: `Ids of the drafts, 1–${MAX_DISCARDED_AT_ONCE}.`, example: ['6740a1b2c3d4e5f6a7b8c9d0'] },
    }),
    responses: {
      200: { description: 'The drafts discarded.', result: AnnouncementsDiscarded, messages: [K.ANNOUNCEMENTS_DISCARDED] },
    },
  },
  {
    method: 'GET',
    path: '/admin/announcements/settings',
    operationId: 'getAnnouncementSettings',
    tag: 'Admin',
    summary: 'Kinds of announcement that get drafts',
    description: 'Which kinds of announcement the backend prepares drafts for (every kind is on until turned off).',
    access: 'admin',
    rateLimit: ApiName.ADMIN,
    responses: { 200: { description: 'The kinds and whether they are on.', result: AnnouncementSettings } },
  },
  {
    method: 'PUT',
    path: '/admin/announcements/settings',
    operationId: 'updateAnnouncementSettings',
    tag: 'Admin',
    summary: 'Turn kinds of announcement on or off',
    description:
      'Turns the drafts of the kinds listed on or off (the kinds left out stay as they are). A kind turned off gets no new drafts (those already prepared stay); what closes while it is off is not announced once it is on again, and a record beaten meanwhile becomes the starting point. With `autoPublish` the new drafts of a kind publish by themselves, for the clans given a language, 10 minutes after they are prepared (a failed publication leaves the draft, with the error); the drafts already prepared wait for an administrator. Turned off, the drafts it had scheduled wait too.',
    access: 'admin',
    rateLimit: ApiName.ADMIN,
    body: requestPart(updateAnnouncementSettingsSchema, {
      kinds: { description: 'Kinds to change: `{ kind, enabled, autoPublish? }`.', example: [{ kind: 'war', enabled: true, autoPublish: [{ clanTag: '#2J8JVVCLC', language: 'it-IT' }] }] },
    }),
    responses: {
      200: { description: 'Every kind and whether it is on.', result: AnnouncementSettings, messages: [K.ANNOUNCEMENT_SETTINGS_UPDATED] },
    },
  },
  {
    method: 'PATCH',
    path: '/admin/announcements/{id}',
    operationId: 'updateAnnouncement',
    tag: 'Admin',
    summary: 'Change the caption of an announcement',
    description:
      'Changes the caption of a draft: plain text where `**text**` is bold, at most 1024 visible characters (Telegram\'s limit). `null` goes back to the generated caption.',
    access: 'admin',
    rateLimit: ApiName.ADMIN,
    query: languageQuery,
    params: announcementPath,
    body: requestPart(updateAnnouncementSchema, {
      caption: { description: 'New caption, or `null` for the generated one.', example: '🔥 **Nuovo record!**' },
    }),
    responses: { 200: { description: 'The announcement.', result: Announcement, messages: [K.ANNOUNCEMENT_UPDATED] } },
    errors: { 400: [K.CAPTION_IS_TOO_LONG], 404: [K.ANNOUNCEMENT_NOT_FOUND], 409: [K.ANNOUNCEMENT_NOT_DRAFT] },
  },
  {
    method: 'POST',
    path: '/admin/announcements/{id}/publish',
    operationId: 'publishAnnouncement',
    tag: 'Admin',
    summary: 'Publish an announcement',
    description:
      'Posts a draft in the announcements channel, in the language `lang`: its pictures (an album when more than one) with the caption on the first. It is then frozen. On a Telegram failure it stays a draft, with the error (502).',
    access: 'admin',
    rateLimit: ApiName.ADMIN,
    query: languageQuery,
    params: announcementPath,
    responses: { 200: { description: 'The announcement, published.', result: Announcement, messages: [K.ANNOUNCEMENT_PUBLISHED] } },
    errors: {
      404: [K.ANNOUNCEMENT_NOT_FOUND],
      409: [K.ANNOUNCEMENT_NOT_DRAFT, K.TELEGRAM_NOT_CONFIGURED, K.TELEGRAM_NO_ANNOUNCEMENTS_CHAT],
      502: [K.TELEGRAM_API_UNAVAILABLE],
    },
  },
  {
    method: 'POST',
    path: '/admin/announcements/{id}/discard',
    operationId: 'discardAnnouncement',
    tag: 'Admin',
    summary: 'Discard an announcement',
    description:
      'Drops a draft without publishing it. A record announcement discarded waits for a better value of the record.',
    access: 'admin',
    rateLimit: ApiName.ADMIN,
    query: languageQuery,
    params: announcementPath,
    responses: { 200: { description: 'The announcement, discarded.', result: Announcement, messages: [K.ANNOUNCEMENT_DISCARDED] } },
    errors: { 404: [K.ANNOUNCEMENT_NOT_FOUND], 409: [K.ANNOUNCEMENT_NOT_DRAFT] },
  },
  {
    method: 'GET',
    path: '/admin/announcements/{id}/images/{page}',
    operationId: 'getAnnouncementImage',
    tag: 'Admin',
    summary: 'Get a picture of an announcement',
    description:
      'Picture `page` of an announcement as JPEG (1080×1350), as it goes (or went) to Telegram: the iron frame of the site, the crest of the clan, the figures; the commendations on the following pages. Drawn at every request (`Cache-Control: no-store`).',
    access: 'admin',
    rateLimit: ApiName.ADMIN,
    query: languageQuery,
    params: requestPart(z.object({ id: z.string(), page: z.string() }), {
      id: { description: 'Announcement id.', example: '6740a1b2c3d4e5f6a7b8c9d0' },
      page: { description: 'Picture, from 1 (`Announcement.pages`).', example: '1' },
    }),
    responses: { 200: { description: 'The picture.', result: null, binary: 'image/jpeg' } },
    errors: { 404: [K.ANNOUNCEMENT_NOT_FOUND, K.NOT_FOUND] },
  },
  {
    method: 'GET',
    path: '/admin/alerts/settings',
    operationId: 'getAlertSettings',
    tag: 'Admin',
    summary: 'Settings of the live alerts',
    description:
      'Which live alerts go out to the alerts chat (`TelegramChat.purpose: alerts`) for each active clan, their language and when the reminders go out. The alerts follow wars, CWL and Raid Weekends as they are played (read every minute): scoreboards are one message edited in place, reminders and results reply to them.',
    access: 'admin',
    rateLimit: ApiName.ADMIN,
    responses: { 200: { description: 'The settings.', result: AlertSettings } },
  },
  {
    method: 'PUT',
    path: '/admin/alerts/settings',
    operationId: 'updateAlertSettings',
    tag: 'Admin',
    summary: 'Change the settings of the live alerts',
    description: 'Changes the fields given (at least one); `switches` turns kinds on or off for a clan (the pairs left out stay as they are).',
    access: 'admin',
    rateLimit: ApiName.ADMIN,
    body: requestPart(updateAlertSettingsSchema, {
      language: { description: '`it-IT`, `en-US` or `es-ES`. Optional.', example: 'it-IT' },
      warReminderHours: { description: `1–${MAX_WAR_REMINDER_HOURS}. Optional.`, example: 3 },
      raidReminderHours: { description: `1–${MAX_RAID_REMINDER_HOURS}. Optional.`, example: 12 },
      switches: { description: '`{ kind, clanTag, enabled }`. Optional.', example: [{ kind: 'warPreparation', clanTag: '#2J8JVVCLC', enabled: false }] },
    }),
    responses: { 200: { description: 'The settings.', result: AlertSettings, messages: [K.ALERT_SETTINGS_UPDATED] } },
  },
  {
    method: 'POST',
    path: '/admin/alerts/test',
    operationId: 'sendTestAlert',
    tag: 'Admin',
    summary: 'Send a test alert',
    description: 'Sends a test message (without sound) to the alerts chat, in the language of the alerts.',
    access: 'admin',
    rateLimit: ApiName.ADMIN,
    responses: { 200: { description: 'Sent.', result: null, messages: [K.ALERT_TEST_SENT] } },
    errors: { 409: [K.TELEGRAM_NOT_CONFIGURED, K.TELEGRAM_NO_ALERTS_CHAT], 502: [K.TELEGRAM_API_UNAVAILABLE] },
  },
  {
    method: 'POST',
    path: '/admin/alerts/samples',
    operationId: 'sendAlertSamples',
    tag: 'Admin',
    summary: 'Send a sample of every live alert (development only)',
    description:
      'Sends to the alerts chat, without sound and headed "🧪 TEST", a sample of every kind of live alert in the language of the alerts, built from the latest war, CWL season and Raid Weekend saved for the clan (made-up data where none is saved). The samples are not recorded: they never count as alerts already sent. Only outside production: in production it answers 404.',
    access: 'admin',
    rateLimit: ApiName.ADMIN,
    body: requestPart(alertSamplesSchema, {
      clanTag: { description: 'Tag of an active clan of the alliance. Optional: the main clan.', example: '#2J8JVVCLC' },
    }),
    responses: { 200: { description: 'The samples sent.', result: AlertSamplesSent, messages: [K.ALERT_SAMPLES_SENT] } },
    errors: {
      404: [K.NOT_FOUND, K.CLAN_NOT_FOUND],
      409: [K.TELEGRAM_NOT_CONFIGURED, K.TELEGRAM_NO_ALERTS_CHAT],
      502: [K.TELEGRAM_API_UNAVAILABLE],
    },
  },
];
