import { z } from 'zod';
import { DECIDED_STATES, OPEN_STATES } from '@/modules/announcements/announcement.tables';
import { ANNOUNCEMENT_KINDS, ANNOUNCEMENT_STATES, AUTOMATIC_KINDS, RSVP_ANSWERS } from '@/modules/announcements/announcement.model';
import { WAR_CALL_TYPES } from '@/modules/announcements/announcement-data';
import { ANNOUNCEMENT_LANGUAGES } from '@/modules/announcements/announcement-texts';
import { TELEGRAM_CHAT_PURPOSES } from '@/modules/telegram/telegram-chat.model';
import { ALERT_KINDS } from '@/modules/alerts/alert.model';
import { dateTime, model, nullableDateTime } from './common';
import { tablePageShape } from '../table';

export const TelegramChat = model(
  'TelegramChat',
  'A Telegram channel or group the bot was seen in.',
  z.strictObject({
    chatId: z.number().int().describe('Telegram id of the chat (channels and supergroups are negative).'),
    title: z.string().describe('Name of the chat.'),
    username: z.string().nullable().describe('Public `@username` without `@`; `null` for private chats.'),
    type: z.string().describe('`channel`, `supergroup` or `group`.'),
    botStatus: z.string().describe('Status of the bot in the chat: `administrator`, `member`, `left`, `kicked`…'),
    canPost: z.boolean().describe('The bot may publish there (channels: administrator with the right to post).'),
    purpose: z
      .enum(TELEGRAM_CHAT_PURPOSES)
      .describe('`bases`: receives the bases of its town hall. `announcements`: the chat of the clan announcements. `alerts`: the chat of the live alerts of wars, CWL and Raid Weekends. The last two: never bases.'),
    townHallLevel: z.number().int().nullable().describe('Town hall level whose bases are posted in the chat; `null`: none (always for the announcements and the alerts).'),
    locked: z.boolean().describe('Locked by an administrator: its town hall cannot change and it cannot be removed.'),
    updatedAt: dateTime('Last time the chat was read from Telegram or changed.'),
  }),
);

export const TelegramBasePosts = model(
  'TelegramBasePosts',
  'How the Telegram posts of the published bases stand.',
  z.strictObject({
    sent: z.number().int().describe('Bases posted in their channel, up to date.'),
    waiting: z
      .array(
        z.strictObject({
          townHallLevel: z.number().int().describe('Town hall level without a channel.'),
          bases: z.number().int().describe('Published bases of that level waiting for a channel.'),
        }),
      )
      .describe('Bases waiting for a channel, by town hall (highest first).'),
    failed: z
      .array(
        z.strictObject({
          baseId: z.string().describe('Base id.'),
          townHallLevel: z.number().int().describe('Town hall level of the base.'),
          error: z.string().describe('Error given by Telegram (English, as Telegram writes it).'),
          retryAt: nullableDateTime('Next automatic attempt.'),
        }),
      )
      .describe('Posts Telegram refused or could not receive, most recent first.'),
    pending: z.number().int().describe('Published bases not handled yet (they go out within seconds).'),
  }),
);

export const TelegramStatus = model(
  'TelegramStatus',
  'The Telegram bot of the site and the posts of the base arsenal.',
  z.strictObject({
    configured: z.boolean().describe('A bot token is configured on the server (`TELEGRAM_BOT_TOKEN`).'),
    botUsername: z.string().nullable().describe('`@username` of the bot without `@`; `null` when off or Telegram cannot be reached.'),
    updates: z
      .enum(['webhook', 'polling'])
      .nullable()
      .describe('How the bot receives updates: `webhook` (production) or `polling` (`getUpdates`, development); `null` while off.'),
    chats: z.array(TelegramChat).describe('Chats the bot was seen in: those bound to a town hall first.'),
    basePosts: TelegramBasePosts,
  }),
);

/** Kind of an announcement. */
const announcementKind = z
  .enum(ANNOUNCEMENT_KINDS)
  .describe('`month`: wars, Raid Weekends and commendations of a month. `cwl`: a Clan War League season. `donations`: a game season. `record`: a new record of the clan. `promotion`: a player in a league never reached before (Electro League 31 up to Legend League I). `legendSeason`: a member who ended a Legend League season in Legend League I, among the first 10,000 of the world. `war`: the result of a war. `raid`: a Raid Weekend. `lineup`: the Clan War League line-up of a season, prepared when its selection is closed. `clanLevel`: a clan of the alliance reaching a new level. `warCall`: a call to a war written by an administrator (clan, day and time, words of their own), with optional "I\'m in / I\'m out" buttons.');

/** Fields naming an announcement (its title is written by the page, in its language). */
const announcementSubject = {
  clanTag: z.string().describe('Clan of the alliance the announcement is about.'),
  clanName: z.string().describe('Name of the clan.'),
  subject: z.string().describe('Period (`YYYY-MM`), record name (`perfectWars`, `warWinStreak`, `cwlLeague`, `localRank`, `localCapitalRank`, `capitalPoints`), player tag (promotions), war key (wars), `clanLevel` (clan levels) or start of the weekend (Raid Weekends, ISO 8601).'),
  value: z.number().nullable().describe('Records: the new value (league id for `cwlLeague`, position for the rankings); clan levels: the level reached; promotions: the league id; Legend seasons: the final trophies; otherwise `null`.'),
  leagueName: z.string().nullable().describe('League reached, as the API names it (records `cwlLeague` and promotions); otherwise `null`.'),
  playerName: z.string().nullable().describe('Promotions and Legend seasons: the player; otherwise `null`.'),
  opponentName: z.string().nullable().describe('Wars: the opponent clan; war calls: the opponent written, if any; otherwise `null`.'),
  warResult: z.enum(['win', 'lose', 'tie']).nullable().describe('Wars: the result for the clan; otherwise `null`.'),
};

export const Announcement = model(
  'Announcement',
  'An announcement for the Telegram announcements channel: prepared by the backend, published or discarded by an administrator.',
  z.strictObject({
    id: z.string().describe('Announcement id.'),
    kind: announcementKind,
    state: z
      .enum(ANNOUNCEMENT_STATES)
      .describe('`draft` (its figures follow the data until published), `publishing`, `published` (frozen) or `discarded`.'),
    ...announcementSubject,
    caption: z.string().describe('Caption of the post (`**text**` is bold): the one written by an administrator, or the generated one.'),
    captionEdited: z.boolean().describe('The caption was written by an administrator.'),
    pages: z.number().int().describe('Pictures of the post (an album when more than one).'),
    error: z.string().nullable().describe('Last failure of a publication (Telegram\'s words).'),
    interrupted: z
      .boolean()
      .describe('A publication was interrupted (no answer saved within 10 minutes): the post may already be in the channel, check it before publishing again.'),
    createdAt: dateTime('When the draft was prepared.'),
    updatedAt: dateTime('Last change.'),
    publishedAt: nullableDateTime('When it was published.'),
    language: z
      .enum(ANNOUNCEMENT_LANGUAGES)
      .describe('Language of the caption and the pictures: the one it was published in, otherwise the one asked (`lang`).'),
    postUrl: z.string().nullable().describe('Link of the post in a public channel; `null` otherwise.'),
    schedule: z
      .strictObject({
        at: dateTime('When it publishes by itself.'),
        language: z.enum(ANNOUNCEMENT_LANGUAGES).describe('Language it goes out in.'),
      })
      .nullable()
      .describe('A draft that publishes by itself; `null`: published by hand only.'),
    warCall: z
      .strictObject({
        startsAt: dateTime('Start of the war search.'),
        warType: z.enum(WAR_CALL_TYPES).describe('`regular` or `friendly`.'),
        opponent: z.string().nullable().describe('Opponent written by the administrator, if any.'),
        message: z.string().nullable().describe('Words of the administrator in the caption (`**text**` is bold), if any.'),
      })
      .nullable()
      .describe('War calls: what the administrator wrote; `null` for the other kinds.'),
    rsvp: z
      .strictObject({
        buttons: z.boolean().describe('The post carries the "I\'m in / I\'m out" buttons.'),
        answers: z
          .array(
            z.strictObject({
              name: z.string().describe('Name of the Telegram user.'),
              username: z.string().nullable().describe('`@username` without `@`, if any.'),
              answer: z.enum(RSVP_ANSWERS).describe('`yes` (in) or `no` (out).'),
              answeredAt: dateTime('When the answer was given (or last changed).'),
            }),
          )
          .describe('One answer per Telegram user, latest first.'),
      })
      .nullable()
      .describe('War calls: the buttons and the answers; `null` for the other kinds.'),
  }),
);

export const AnnouncementSettings = model(
  'AnnouncementSettings',
  'Kinds of announcement whose drafts the backend prepares, set by the administrators.',
  z.strictObject({
    kinds: z
      .array(
        z.strictObject({
          kind: z.enum(AUTOMATIC_KINDS).describe('Kind of announcement (`Announcement.kind`; war calls are written by hand, never prepared).'),
          enabled: z
            .boolean()
            .describe('Drafts of the kind are prepared. Off: none, and what closes while off is not announced later (records beaten meanwhile become the starting point).'),
          autoPublish: z
            .array(
              z.strictObject({
                clanTag: z.string().describe('Tag of an active clan of the alliance.'),
                language: z
                  .enum(ANNOUNCEMENT_LANGUAGES)
                  .nullable()
                  .describe('The new drafts of the clan publish by themselves, 10 minutes after they are prepared, in this language; `null`: they wait for an administrator.'),
              }),
            )
            .describe('Automatic publication, for every active clan the kind has drafts for (line-ups: the main clan and the overflow clan).'),
        }),
      )
      .describe('Every kind, on by default.'),
  }),
);

export const AlertSettings = model(
  'AlertSettings',
  'Live alerts sent to the alerts chat while wars, CWL and Raid Weekends are played, set by the administrators.',
  z.strictObject({
    language: z.enum(ANNOUNCEMENT_LANGUAGES).describe('Language of the alerts (one for the whole chat).'),
    warReminderHours: z.number().int().describe('Hours before the end of a war (and of a CWL battle day) when the reminder with the attacks still to make goes out.'),
    raidReminderHours: z.number().int().describe('Hours before the end of a Raid Weekend when its reminder goes out.'),
    switches: z
      .array(
        z.strictObject({
          kind: z
            .enum(ALERT_KINDS)
            .describe(
              'Kind of alert. War: `warPreparation`, `warBattle` (the scoreboard, edited at every read), `warReminder`, `warEnd`. CWL: `cwlGroup`, `cwlBattle` (scoreboard of the day), `cwlReminder`, `cwlDayEnd` (result and standings), `cwlSeasonEnd`. Raid Weekend: `raidWeekend` (scoreboard), `raidReminder`, `raidEnd`.',
            ),
          clanTag: z.string().describe('Tag of an active clan of the alliance.'),
          enabled: z.boolean().describe('The alert goes out for the clan.'),
        }),
      )
      .describe('Every kind for every active clan, on by default.'),
  }),
);

export const AlertSamplesSent = model(
  'AlertSamplesSent',
  'How many samples of live alerts were sent to the alerts chat.',
  z.strictObject({ count: z.number().int().describe('Samples sent, one per kind of alert.') }),
);

const clansSummary = z
  .array(z.strictObject({ tag: z.string().describe('Clan tag.'), name: z.string().describe('Clan name.') }))
  .describe('Clans met in the table (whatever the filters), by name: the options of the clan filter.');

export const AnnouncementDraftRow = model(
  'AnnouncementDraftRow',
  'A draft of an announcement waiting for a decision (or being published), as the list of drafts shows it.',
  z.strictObject({
    id: z.string().describe('Announcement id.'),
    kind: announcementKind,
    state: z.enum(OPEN_STATES).describe('`draft` or `publishing`.'),
    ...announcementSubject,
    createdAt: dateTime('When the draft was prepared.'),
    captionEdited: z.boolean().describe('The caption was written by an administrator.'),
    failed: z.boolean().describe('The last publication failed (the error is in `GET /admin/announcements/{id}`).'),
    interrupted: z.boolean().describe('A publication was interrupted: the post may already be in the channel.'),
    scheduledAt: nullableDateTime('When it publishes by itself; `null`: by hand only.'),
  }),
);

export const AnnouncementDraftsPage = model(
  'AnnouncementDraftsPage',
  'A page of the drafts of the announcements.',
  z.strictObject({
    ...tablePageShape(AnnouncementDraftRow, 'Drafts of the page.'),
    summary: z
      .strictObject({
        clans: clansSummary,
        drafts: z.number().int().min(0).describe('Drafts waiting for a decision, whatever the filters.'),
      })
      .describe('Options of the filters and count of the drafts.'),
  }),
);

export const AnnouncementHistoryRow = model(
  'AnnouncementHistoryRow',
  'An announcement published or discarded, in the history of the administration.',
  z.strictObject({
    id: z.string().describe('Announcement id.'),
    kind: announcementKind,
    state: z.enum(DECIDED_STATES).describe('`published` or `discarded`.'),
    ...announcementSubject,
    date: dateTime('When it was published, or discarded.'),
    language: z.enum(ANNOUNCEMENT_LANGUAGES).nullable().describe('Language it was published in; `null` for a discarded one.'),
    decidedBy: z.string().nullable().describe('Username of the administrator who published or discarded it; `null` when unknown.'),
    postUrl: z.string().nullable().describe('Link of the post in a public channel; `null` otherwise.'),
  }),
);

export const AnnouncementHistoryPage = model(
  'AnnouncementHistoryPage',
  'A page of the announcements published or discarded.',
  z.strictObject({
    ...tablePageShape(AnnouncementHistoryRow, 'Announcements of the page.'),
    summary: z
      .strictObject({
        clans: clansSummary,
      })
      .describe('Options of the filters.'),
  }),
);

export const AnnouncementsDiscarded = model(
  'AnnouncementsDiscarded',
  'Drafts discarded together.',
  z.strictObject({
    discarded: z.array(z.string()).describe('Ids discarded (those no longer drafts are left out).'),
  }),
);
