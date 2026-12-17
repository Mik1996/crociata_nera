---
name: crn-announcements
description: How the Telegram announcements (and the live alerts) of Crociata Nera work and how to change them — kinds (month, cwl, donations, record, promotion, legendSeason, war, raid, lineup, clanLevel), draft → publishing → published/discarded lifecycle, per-kind switches and baselines, captions and server-drawn SVG pictures in three languages, links to the site, the announcements chat. Use when adding or changing an announcement kind, caption, picture, hashtag or link, when a draft is missing, duplicated or wrong, or when working on the announcements page /admin/announcements.
---

# Announcements (Telegram)

The overall behaviour is summarised in `CLAUDE.md` "Backend notes → Telegram / Announcements"; this
skill is the map and the procedures. Code: `backend/src/modules/announcements/`, Telegram plumbing in
`backend/src/modules/telegram/` and `backend/src/lib/telegram/telegram-client.ts`; admin UI in
`src/app/features/admin/publishing/announcements/`.

## Lifecycle (verified)

- Kinds: `AnnouncementKind` / `ANNOUNCEMENT_KINDS` in `announcement.model.ts`. `MANUAL_KINDS` (`warCall`) are
  written by administrators, never prepared: they are left out of the settings (`AUTOMATIC_KINDS`).
- States: `draft` → `publishing` (atomic) → `published`; or `draft` → `discarded`. A failed publish goes back
  to `draft` with `error`; a publish stuck in `publishing` > 10 min returns to draft (`interrupted`).
  A 403 from Telegram marks the chat `canPost: false`. Publishing needs the single chat with purpose
  `announcements` (409 `TELEGRAM_NO_ANNOUNCEMENTS_CHAT`).
- Drafts are prepared by `syncAnnouncementDrafts` (`announcement-drafts.service.ts`) at the end of every
  scheduler run (`crn-game-data-sync`), per clan of the alliance; the `lineup` draft is created by
  `createLineupDraft` when a CWL selection closes (and dropped by `dropLineupDrafts` on reopen).
- Only periods closed after a clan was first seen get drafts (`AnnouncementBaselines`); kinds added later
  start from `kindsSince`; a kind switched off (`AnnouncementSettings`, `announcement-settings.service.ts`,
  `kindGate().since(kind)`) loses what closes meanwhile, and records beaten meanwhile become the baseline.
- `clanLevel`: the level is read by the records sync (`ClanRecords.clanLevel`); `clanLevelDrafts` compares it with
  `AnnouncementBaselines.clanLevel` (moved at every new level, so a discarded or published one is the new start;
  first time: the lowest level of the clan's wars started in the last `CLAN_LEVEL_LOOKBACK_MS`). One open draft per clan.
  Picture: the clan's game badge (`ClanRecords.badgeUrl`, saved by the records sync) in a halo of rays, as the welcome page.
- Open drafts keep their figures updated; published ones are frozen and keep their `language`.
- War calls (`war-call.service.ts`): `POST /admin/announcements` creates the draft (`warCall:<id>`, subject = start
  ISO), `PUT …/{id}/war-call` changes it while a draft (a caption written by hand goes back to the generated one
  when anything changed, so the post never keeps an old day or time). `rsvpButtons` puts "I'm in / I'm out" under the post
  (`postKeyboard`, `callback_data` `rsvp:<id>:yes|no`); taps arrive as `callback_query` updates (`receiveUpdate` →
  `handleRsvpUpdate`): one answer per Telegram user in `rsvps`, counts refreshed with `editMessageReplyMarkup`
  (`refreshRsvpButtons`: one edit at a time per post, taps meanwhile make one more edit; after a 429 a single edit
  waits for `retry_after`). `PUT …/{id}/rsvp` switches the buttons, a published post at once.
  Picture: `warCallPage` (the mascot of the clan from `images/crusader/*-stand-1024.webp` and a banner in its
  colour, `WAR_CALL_BANNERS`); a new file of `public/` drawn by the backend must be copied by `deploy/backend.Dockerfile`.
- Scheduled publication (`announcement-schedule.service.ts`): any draft may have `schedule { at, language, by }`
  (`PUT …/{id}/schedule`); `publishDueAnnouncements` (every 30 s, started by `startTelegram`) takes a due draft off the
  schedule, then publishes it; failed, missed by over `SCHEDULE_MISSED_AFTER_MS`, or set by a user no longer an
  administrator (roles read at publication): a draft with the error. Times are picked in the device's time zone.
- Kinds that publish by themselves (`AnnouncementSettings.autoPublish`, kind → clan tag → `{ by, language }`;
  a switch per kind and clan, line-ups only for the main and the overflow clan): `createDraft` gives the
  new draft a schedule with `automatic: true`, `AUTO_PUBLISH_DELAY_MS` (10 min) ahead, then it goes as any scheduled one
  (no check of who turned it on: a setting of the site). Drafts already open are not scheduled; turned off, the
  automatic schedules still pending are cleared.

## Live alerts (not announcements)

`backend/src/modules/alerts/` sends live alerts of wars, CWL and Raid Weekends by itself (no drafts) to the chat
with `purpose: alerts` (`TelegramChatPurpose.ALERTS`, one only, never bases nor town hall, like the announcements
chat). `runLiveAlerts` (`live-alerts.service.ts`) runs every minute from `startTelegram`: per active clan the CWL
group (cached 5 min) and its wars, else the current war, and the latest Raid Weekend. `AlertSender`
(`alert-sender.ts`) claims a unique key in `AlertMessages` before `sendMessage` (released on failure), edits
scoreboards (`editMessageText`) only when their text changed, replies with `reply_parameters`; a due reminder with
nobody to remind is `skipped`; `cwlDone:`/`raidDone:` mark a finished day/weekend so it is not read again. Texts are
pure functions in `alert-messages.ts` (Telegram HTML, `escapeHtml`), words in `alert-texts.ts`; settings per kind and
clan in `alert-settings.service.ts`. Admin UI: `alert-settings-form.*` (view `alerts` of the announcements page).
Samples of every kind (`alert-samples.service.ts`, `POST /admin/alerts/samples`, button "Send samples") exist in
development only (404 with `NODE_ENV=production`, button hidden in production builds) and are never recorded.
Tests: `backend/test/alerts.test.ts` (CoC and Telegram mocks together through one `fetch` stub).

## Files per concern

| Concern | File |
|---|---|
| Data shape per kind (`MonthData`, `CwlData`, … `LineupData`) | `announcement-data.ts` |
| When a draft is created/updated/removed | `announcement-drafts.service.ts` |
| Drafts list, publish/discard (one or several), records settling | `announcements.service.ts` |
| Tables of drafts and history (server tables, light rows) | `announcement.tables.ts` (`GET /admin/announcements`, `GET /admin/announcements/history`); a whole one: `GET /admin/announcements/{id}` |
| Caption (switch on `data.kind`), hashtags | `announcement-caption.ts` |
| Words in it/en/es (captions, picture labels, hashtags) | `announcement-texts.ts` |
| Link to the site page (`/statistics?period=`, `/cwl?season=`, `/players/{tag}`…; clan pages always with `?clan=<slug>`, `clanPageParam`) | `announcement-link.ts` |
| Picture (SVG → PNG/JPEG) | `image/announcement-image.ts`, theme `image/announcement-theme.ts` (equal to `--cn-pdf-*`, checked by `test/announcement-theme.test.ts`), text as paths `image/svg-text.ts`, promotions `image/promotion-look.ts` |
| OpenAPI models | `backend/src/openapi/models/telegram.ts` |
| Frontend types / service | `src/app/core/backend/backend-api.types.ts`, `core/backend/announcements-admin.service.ts` |
| Admin UI | `telegram-announcements.*` (views `?view=drafts|history|settings|alerts`), `announcement-drafts.*` (`<crn-table>` of drafts, bulk discard), `announcement-draft-dialog.*` (pictures, caption, publish/discard), `announcement-history.*` (`<crn-table>`), `announcement-settings-form.*`, `announcement-title.ts` (title per kind), `announcement-kinds.ts` (icon per kind), `announcement-images.ts` |
| War calls (create/change, buttons, taps) / scheduled publication | `war-call.service.ts` / `announcement-schedule.service.ts`; UI `war-call-dialog.*`, `announcement-schedule-dialog.*` |
| UI texts (kind names, descriptions, history lines) | `public/i18n/*.json` (search an existing kind, e.g. `legendSeason`) |

## Adding a kind (checklist)

1. `AnnouncementKind` value; data interface in `announcement-data.ts` (part of the union).
2. Draft rule in `announcement-drafts.service.ts`: when it closes, idempotent key (one draft per
   period/player/clan), gate with `gate.since(kind)` and, for a kind added to a running site, a
   `kindsSince` start so the past is not announced.
3. Caption case + texts in the three languages + hashtag; link case in `announcement-link.ts`.
4. Picture case in `image/announcement-image.ts` (iron look; pictures of `public/` via `readSiteAsset`;
   opponent badges only from `api-assets.clashofclans.com`; names with emoji/other scripts through
   `SvgText.prepare`).
5. OpenAPI enum/model follows automatically from `ANNOUNCEMENT_KINDS` where used; check
   `openapi/models/telegram.ts` for per-kind data.
6. Frontend: kind in the `backend-api.types.ts` union, icon in `announcement-kinds.ts` (icon must exist,
   see `crn-frontend-ui`), texts in `public/i18n/*.json`, the title case in `announcement-title.ts`.
7. Tests in `backend/test/announcements.test.ts`: created once, not before the baseline, switched off →
   none, caption ends with hashtags in each language, link; frontend spec if the UI changed.
8. Update `CLAUDE.md` (the kinds list) and README "Telegram" if behaviour visible to admins changed.

## Debugging a missing or wrong draft

Check in order: kind switched on? clan baseline / `kindsSince` later than the event? the period really
closed (commendations awarded for war/raid/month)? an existing draft/published one with the same key?
the scheduler step ran (`/api/v1/health`, `[announcements]` logs)? For local experiments with dates use the
`dev` database and restore it afterwards with `crn-copy-prod-to-dev`. Telegram is never called in tests
(`mockTelegramApi`); in dev use the dev bot, never the production one.
