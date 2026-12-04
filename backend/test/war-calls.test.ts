import { readFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as getSettings } from '@/app/api/v1/admin/announcements/settings/route';
import { GET as getImage } from '@/app/api/v1/admin/announcements/[id]/images/[page]/route';
import { POST as publish } from '@/app/api/v1/admin/announcements/[id]/publish/route';
import { GET as getAnnouncement, PATCH as patchCaption } from '@/app/api/v1/admin/announcements/[id]/route';
import { PUT as putRsvp } from '@/app/api/v1/admin/announcements/[id]/rsvp/route';
import { PUT as putSchedule } from '@/app/api/v1/admin/announcements/[id]/schedule/route';
import { PUT as putWarCall } from '@/app/api/v1/admin/announcements/[id]/war-call/route';
import { GET as listAnnouncements, POST as createWarCall } from '@/app/api/v1/admin/announcements/route';
import { signAccessToken } from '@/lib/auth/tokens';
import { UserRole } from '@/lib/auth/user-role';
import { resetEnvCache } from '@/lib/config/env';
import { resetTelegramBot } from '@/lib/telegram/telegram-client';
import { AnnouncementModel } from '@/modules/announcements/announcement.model';
import { publishDueAnnouncements } from '@/modules/announcements/announcement-schedule.service';
import { announcementSvgs, DEFAULT_CRESTS } from '@/modules/announcements/image/announcement-image';
import { handleRsvpUpdate, refreshRsvpButtons } from '@/modules/announcements/war-call.service';
import { reloadClanRegistry } from '@/lib/coc/alliance-clans';
import { UserModel } from '@/modules/auth/user.model';
import { ClanModel, picturesBeforeRegistry } from '@/modules/clans/clan.model';
import { setClanImage, updateClan } from '@/modules/clans/clans.service';
import { warCallBanner } from '@/modules/announcements/image/announcement-theme';
import { TelegramChatModel } from '@/modules/telegram/telegram-chat.model';
import { receiveUpdate } from '@/modules/telegram/telegram-updates';
import { call, memberToken } from './helpers';
import { mockTelegramApi, TELEGRAM_TEST_BASE_URL } from './telegram-mock';

const MAIN = '#2J8JVVCLC';
const RED = '#2JU8RPR2G';
const GOLD = '#2RRYUGQYJ';
const CHANNEL = -1009999;
/** Sunday 6 December 2026, 21:00 in Italy. */
const STARTS_AT = '2026-12-06T20:00:00.000Z';

async function adminToken() {
  const user = await UserModel.create({
    email: 'boss@x.io',
    username: 'boss',
    usernameKey: 'boss',
    passwordHash: 'x',
    roles: [UserRole.USER, UserRole.ADMIN],
  });
  return (await signAccessToken({ sub: user._id.toString(), roles: [UserRole.USER, UserRole.ADMIN] })).token;
}

async function announcementsChannel() {
  await TelegramChatModel.create({
    chatId: CHANNEL,
    title: 'Annunci',
    username: 'crociata_annunci',
    type: 'channel',
    botStatus: 'administrator',
    canPost: true,
    purpose: 'announcements',
  });
}

const inAnHour = () => new Date(Date.now() + 60 * 60_000).toISOString();

async function warCall(token: string, body: Record<string, unknown> = {}, lang = 'it-IT') {
  return call(createWarCall, {
    token,
    path: `/api/v1/admin/announcements?lang=${lang}`,
    body: { clanTag: MAIN, startsAt: STARTS_AT, ...body },
  });
}

/** A tap on a button of a post, as Telegram sends it. */
function tap(id: string, answer: 'yes' | 'no', user: { id: number; first_name: string; username?: string }, messageId = 100) {
  return {
    update_id: 1,
    callback_query: {
      id: `q${user.id}${answer}`,
      from: { ...user, is_bot: false },
      message: { message_id: messageId, chat: { id: CHANNEL, type: 'channel' } },
      data: `rsvp:${id}:${answer}`,
    },
  };
}

beforeEach(() => {
  process.env.TELEGRAM_BOT_TOKEN = '123:test-bot-token';
  process.env.TELEGRAM_API_BASE_URL = TELEGRAM_TEST_BASE_URL;
  process.env.APP_URL = 'https://crociatanera.it';
  resetEnvCache();
  resetTelegramBot();
});

afterEach(() => {
  delete process.env.APP_URL;
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.TELEGRAM_API_BASE_URL;
  resetEnvCache();
  vi.unstubAllGlobals();
});

describe('war calls', () => {
  it('are written by administrators only', async () => {
    const res = await warCall(await memberToken());
    expect(res.status).toBe(403);
  });

  it('are created as drafts with the day and time of Italy, the words of the administrator and the hashtags', async () => {
    const admin = await adminToken();
    const res = await warCall(admin, { warType: 'friendly', opponent: '  Les Invincibles ', message: 'Tutti dentro: **attacchi entro 12 ore!**' });
    expect(res.status).toBe(201);
    expect(res.body.messages[0]!.key).toBe('SUCCESS.ANNOUNCEMENT_CREATED');
    const a = res.body.result;
    expect(a).toMatchObject({
      kind: 'warCall',
      state: 'draft',
      clanTag: MAIN,
      clanName: 'Crociata Nera',
      subject: STARTS_AT,
      opponentName: 'Les Invincibles',
      pages: 1,
      schedule: null,
      warCall: { startsAt: STARTS_AT, warType: 'friendly', opponent: 'Les Invincibles', message: 'Tutti dentro: **attacchi entro 12 ore!**' },
      rsvp: { buttons: false, answers: [] },
    });
    expect(a.caption.split('\n')).toEqual([
      '🤝 **Guerra amichevole · Crociata Nera**',
      '',
      '🗓️ **Domenica 6 dicembre** · ore **21:00**',
      '🎯 Avversario: **Les Invincibles**',
      '',
      'Tutti dentro: **attacchi entro 12 ore!**',
      '',
      'Tutte le guerre su crociatanera.it',
      '',
      '#AnnuncioDiGuerra #CrociataNera',
    ]);

    const english = await call(getAnnouncement, { token: admin, params: { id: a.id }, path: `/api/v1/admin/announcements/${a.id}?lang=en-US` });
    expect(english.body.result.caption).toContain('🗓️ **Sunday, December 6** · **9:00 PM** (Italy time)');
    expect(english.body.result.caption.split('\n').at(-1)).toBe('#WarAnnouncement #CrociataNera');

    const rows = await call(listAnnouncements, { token: admin, path: '/api/v1/admin/announcements?kind=warCall' });
    expect(rows.body.result.items).toEqual([expect.objectContaining({ id: a.id, kind: 'warCall', scheduledAt: null })]);
  });

  it('refuses an unknown clan, a bad date, too many words and a publication time in the past', async () => {
    const admin = await adminToken();
    const keys = async (body: Record<string, unknown>) => {
      const res = await warCall(admin, body);
      expect(res.status).toBe(400);
      return res.body.messages.map((m) => m.key);
    };
    expect(await keys({ clanTag: '#NOPE' })).toContain('ERROR.INVALID_FIELD');
    // An archived clan has no wars any more.
    await ClanModel.updateOne({ tag: '#2RRYUGQYJ' }, { $set: { status: 'archived', archivedAt: new Date() } });
    await reloadClanRegistry();
    expect(await keys({ clanTag: '#2RRYUGQYJ' })).toContain('ERROR.INVALID_FIELD');
    expect(await keys({ startsAt: 'domenica' })).toContain('ERROR.INVALID_FIELD');
    expect(await keys({ message: 'x'.repeat(701) })).toContain('ERROR.CAPTION_IS_TOO_LONG');
    expect(await keys({ scheduledAt: '2020-01-01T00:00:00Z' })).toContain('ERROR.SCHEDULE_IN_THE_PAST');
    expect(await AnnouncementModel.countDocuments()).toBe(0);
  });

  it('can be changed while drafts; the other kinds are not war calls', async () => {
    const admin = await adminToken();
    const { id } = (await warCall(admin, { message: 'Prima' })).body.result;
    const changed = await call(putWarCall, {
      method: 'PUT',
      token: admin,
      params: { id },
      body: { clanTag: RED, startsAt: '2026-12-07T18:30:00Z', message: null },
    });
    expect(changed.status).toBe(200);
    expect(changed.body.result).toMatchObject({
      clanTag: RED,
      clanName: 'Crociata Rossa',
      subject: '2026-12-07T18:30:00.000Z',
      warCall: { startsAt: '2026-12-07T18:30:00.000Z', warType: 'regular', opponent: null, message: null },
    });
    expect(changed.body.result.caption).toContain('⚔️ **Annuncio di guerra · Crociata Rossa**');
    expect(changed.body.result.caption).toContain('ore **19:30**');

    const other = await AnnouncementModel.create({
      key: 'month:2026-11@x',
      kind: 'month',
      clanTag: MAIN,
      subject: '2026-11',
      data: { kind: 'month', clanTag: MAIN, clanName: 'Crociata Nera', month: '2026-11', wars: null, raids: null, mvp: null, honours: [] },
    });
    const refused = await call(putWarCall, { method: 'PUT', token: admin, params: { id: other._id.toString() }, body: { clanTag: MAIN, startsAt: STARTS_AT } });
    expect(refused.status).toBe(409);
    expect(refused.body.messages[0]!.key).toBe('ERROR.ANNOUNCEMENT_NOT_WAR_CALL');
  });

  it('go back to the generated caption when changed, so the post never says the old day or time', async () => {
    const admin = await adminToken();
    const { id } = (await warCall(admin)).body.result;
    const body = { clanTag: MAIN, startsAt: STARTS_AT };
    await call(patchCaption, { method: 'PATCH', token: admin, params: { id }, body: { caption: 'Domenica alle 21, tutti!' } });

    // Saved as it was: the caption written by hand stays.
    const same = await call(putWarCall, { method: 'PUT', token: admin, params: { id }, body });
    expect(same.body.result).toMatchObject({ caption: 'Domenica alle 21, tutti!', captionEdited: true });

    const moved = await call(putWarCall, { method: 'PUT', token: admin, params: { id }, body: { ...body, startsAt: '2026-12-07T20:00:00Z' } });
    expect(moved.body.result.captionEdited).toBe(false);
    expect(moved.body.result.caption).toContain('**Lunedì 7 dicembre** · ore **21:00**');
  });

  it('draw one picture', async () => {
    const admin = await adminToken();
    const { id } = (await warCall(admin, { opponent: 'Les Invincibles' })).body.result;
    const response = await getImage(
      new Request('http://localhost:3001/api/v1/test', { headers: { authorization: `Bearer ${admin}`, 'x-forwarded-for': '10.0.0.1' } }),
      { params: Promise.resolve({ id, page: '1' }) },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/jpeg');
  }, 30_000);

  it('draw the mascot of each clan on a banner of its colours', async () => {
    const stand = await sharp({ create: { width: 640, height: 960, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
    await setClanImage(MAIN, 'stand', stand);
    await setClanImage(RED, 'stand', stand);
    await updateClan(GOLD, { look: 'custom', colors: { base: '#1f6fb2', accent: '#e2b24c' } });
    const draw = async (clanTag: string, clanName: string) =>
      (
        await announcementSvgs(
          { kind: 'warCall', clanTag, clanName, startsAt: STARTS_AT, warType: 'regular', opponent: 'Les Invincibles', message: null },
          'it-IT',
        )
      )[0]!;
    // The mascot (a picture besides the crest) and the clan facing the opponent.
    expect((await draw(MAIN, 'Crociata Nera')).match(/<image /g)).toHaveLength(2);
    const red = await draw(RED, 'Crociata Rossa');
    expect(red.match(/<image /g)).toHaveLength(2);
    expect(red).toContain(warCallBanner('red', null).top);
    // Without a mascot, the crest only; a custom look gets a banner of its own colours.
    const gold = await draw(GOLD, "Crociata d'Oro");
    expect(gold.match(/<image /g)).toHaveLength(1);
    expect(warCallBanner('custom', { base: '#1f6fb2', accent: '#e2b24c' }).trim).toBe('#e2b24c');
    expect(gold).toContain('#e2b24c');
  }, 30_000);

  it('import the pictures of the clans from files that reach the Docker image of the backend', () => {
    const dockerfile = readFileSync(path.join(process.cwd(), '..', 'deploy', 'backend.Dockerfile'), 'utf8');
    // Files and globs of `public/` copied into the image (`COPY … public/a public/b/*.webp ./site-assets/…`).
    const copied = [...dockerfile.matchAll(/^COPY .*$/gm)].flatMap((line) => line[0].split(/\s+/).filter((part) => part.startsWith('public/')));
    const inImage = (file: string) =>
      copied.some((source) => new RegExp(`^${source.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')}$`).test(file));
    for (const file of picturesBeforeRegistry()) expect(inImage(`public/${file}`), file).toBe(true);
    for (const file of Object.values(DEFAULT_CRESTS)) expect(inImage(`public/${file}`), file).toBe(true);
  });

  it('are not among the kinds switched on and off', async () => {
    const res = await call(getSettings, { token: await adminToken() });
    expect(res.body.result.kinds.map((k: { kind: string }) => k.kind)).not.toContain('warCall');
  });
});

describe('"I\'m in / I\'m out" buttons', () => {
  async function published(rsvpButtons = true) {
    const telegram = mockTelegramApi();
    await announcementsChannel();
    const admin = await adminToken();
    const { id } = (await warCall(admin, { rsvpButtons })).body.result;
    const res = await call(publish, { token: admin, params: { id } });
    expect(res.status).toBe(200);
    return { telegram, admin, id };
  }

  const keyboard = (params: Record<string, unknown>) =>
    (typeof params['reply_markup'] === 'string' ? JSON.parse(params['reply_markup']) : params['reply_markup']) as {
      inline_keyboard: { text: string; callback_data?: string; url?: string }[][];
    };

  it('go under the post with the link to the site', async () => {
    const { telegram, id } = await published();
    expect(keyboard(telegram.of('sendPhoto')[0]!.params)).toEqual({
      inline_keyboard: [
        [
          { text: '✅ Ci sono', callback_data: `rsvp:${id}:yes` },
          { text: '❌ Non ci sono', callback_data: `rsvp:${id}:no` },
        ],
        [{ text: '🌐 Apri sul sito', url: 'https://crociatanera.it/wars?clan=black' }],
      ],
    });
  });

  it('save one answer per user, which can change, and count them on the buttons', async () => {
    const { telegram, admin, id } = await published();
    expect(await handleRsvpUpdate(tap(id, 'yes', { id: 1, first_name: 'Ada', username: 'ada' }), new Date('2026-12-05T10:00:00Z'))).toBe(true);
    await handleRsvpUpdate(tap(id, 'no', { id: 2, first_name: 'Bruno' }), new Date('2026-12-05T10:01:00Z'));
    await handleRsvpUpdate(tap(id, 'no', { id: 1, first_name: 'Ada', username: 'ada' }), new Date('2026-12-05T10:02:00Z'));

    const answers = telegram.of('answerCallbackQuery').map((c) => c.params['text']);
    expect(answers).toEqual(['Registrato: ci sei! ⚔️', 'Registrato: non ci sei.', 'Registrato: non ci sei.']);
    const edits = telegram.of('editMessageReplyMarkup');
    expect(edits.at(-1)!.params).toMatchObject({ chat_id: CHANNEL, message_id: 100 });
    expect(keyboard(edits.at(-1)!.params).inline_keyboard[0]!.map((b) => b.text)).toEqual(['✅ Ci sono', '❌ Non ci sono · 2']);

    const view = await call(getAnnouncement, { token: admin, params: { id } });
    expect(view.body.result.rsvp).toEqual({
      buttons: true,
      answers: [
        { name: 'Ada', username: 'ada', answer: 'no', answeredAt: '2026-12-05T10:02:00.000Z' },
        { name: 'Bruno', username: null, answer: 'no', answeredAt: '2026-12-05T10:01:00.000Z' },
      ],
    });
  });

  it('arrive through the updates of the bot', async () => {
    const { id } = await published();
    await receiveUpdate(tap(id, 'yes', { id: 7, first_name: 'Carla' }));
    expect((await AnnouncementModel.findById(id).lean())!.rsvps).toEqual([expect.objectContaining({ userId: 7, name: 'Carla', answer: 'yes' })]);
  });

  it('answer "closed" when the post has no buttons or is not the one of the announcement', async () => {
    const { telegram, id } = await published(false);
    await handleRsvpUpdate(tap(id, 'yes', { id: 1, first_name: 'Ada' }));
    await AnnouncementModel.updateOne({ _id: id }, { $set: { rsvpButtons: true } });
    await handleRsvpUpdate(tap(id, 'yes', { id: 1, first_name: 'Ada' }, 999));
    expect(telegram.of('answerCallbackQuery').map((c) => c.params['text'])).toEqual(['Le adesioni sono chiuse.', 'Le adesioni sono chiuse.']);
    expect((await AnnouncementModel.findById(id).lean())!.rsvps).toEqual([]);
    expect(await handleRsvpUpdate({ update_id: 2, callback_query: { id: 'x', data: 'other' } })).toBe(false);
    expect(await handleRsvpUpdate({ update_id: 3, channel_post: {} })).toBe(false);
  });

  it('can be taken off a published post and put back, keeping the answers', async () => {
    const { telegram, admin, id } = await published();
    await handleRsvpUpdate(tap(id, 'yes', { id: 1, first_name: 'Ada' }));
    telegram.reset();

    const off = await call(putRsvp, { method: 'PUT', token: admin, params: { id }, body: { enabled: false } });
    expect(off.status).toBe(200);
    expect(off.body.messages[0]!.key).toBe('SUCCESS.RSVP_BUTTONS_REMOVED');
    expect(keyboard(telegram.of('editMessageReplyMarkup')[0]!.params).inline_keyboard).toEqual([[{ text: '🌐 Apri sul sito', url: 'https://crociatanera.it/wars?clan=black' }]]);

    const on = await call(putRsvp, { method: 'PUT', token: admin, params: { id }, body: { enabled: true } });
    expect(on.body.result.rsvp).toMatchObject({ buttons: true, answers: [expect.objectContaining({ name: 'Ada' })] });
    expect(keyboard(telegram.of('editMessageReplyMarkup')[1]!.params).inline_keyboard[0]![0]!.text).toBe('✅ Ci sono · 1');
  });

  it('are refreshed once more, not once per tap, while an edit is in progress', async () => {
    const { telegram, id } = await published();
    telegram.reset();
    await Promise.all([refreshRsvpButtons(id), refreshRsvpButtons(id), refreshRsvpButtons(id)]);
    expect(telegram.of('editMessageReplyMarkup')).toHaveLength(2);
  });

  it('wait once for the time Telegram asks when slowed down, then show the latest counts', async () => {
    let slowDown = true;
    const { id } = await published();
    const telegram = mockTelegramApi({
      editMessageReplyMarkup: () => {
        if (!slowDown) return undefined;
        slowDown = false;
        return { error: 429, description: 'Too Many Requests: retry after 1', retryAfter: 1 };
      },
    });
    await handleRsvpUpdate(tap(id, 'yes', { id: 1, first_name: 'Ada' }));
    await handleRsvpUpdate(tap(id, 'yes', { id: 2, first_name: 'Bruno' }));
    await handleRsvpUpdate(tap(id, 'no', { id: 3, first_name: 'Carla' }));
    // The taps during the wait do not try again: the edit planned will show them.
    expect(telegram.of('editMessageReplyMarkup')).toHaveLength(1);
    await vi.waitFor(() => expect(telegram.of('editMessageReplyMarkup')).toHaveLength(2), { timeout: 3000 });
    expect(keyboard(telegram.of('editMessageReplyMarkup')[1]!.params).inline_keyboard[0]!.map((b) => b.text)).toEqual([
      '✅ Ci sono · 2',
      '❌ Non ci sono · 1',
    ]);
  });

  it('stay as they were when Telegram refuses the change', async () => {
    const { admin, id } = await published();
    mockTelegramApi({ editMessageReplyMarkup: () => ({ error: 400, description: 'Bad Request: message to edit not found' }) });
    const res = await call(putRsvp, { method: 'PUT', token: admin, params: { id }, body: { enabled: false } });
    expect(res.status).toBe(502);
    expect((await AnnouncementModel.findById(id).lean())!.rsvpButtons).toBe(true);
  });
});

describe('scheduled publication', () => {
  it('sets and clears the time of a draft; the time must be ahead', async () => {
    const admin = await adminToken();
    const { id } = (await warCall(admin)).body.result;
    const at = inAnHour();
    const set = await call(putSchedule, { method: 'PUT', token: admin, params: { id }, path: `/api/v1/admin/announcements/${id}/schedule?lang=en-US`, body: { at } });
    expect(set.status).toBe(200);
    expect(set.body.messages[0]!.key).toBe('SUCCESS.ANNOUNCEMENT_SCHEDULED');
    expect(set.body.result.schedule).toEqual({ at, language: 'en-US' });
    const rows = await call(listAnnouncements, { token: admin });
    expect(rows.body.result.items[0].scheduledAt).toBe(at);

    const past = await call(putSchedule, { method: 'PUT', token: admin, params: { id }, body: { at: '2020-01-01T00:00:00Z' } });
    expect(past.status).toBe(400);
    expect(past.body.messages[0]).toEqual({ key: 'ERROR.SCHEDULE_IN_THE_PAST', field: 'at' });

    const cleared = await call(putSchedule, { method: 'PUT', token: admin, params: { id }, body: { at: null } });
    expect(cleared.body.messages[0]!.key).toBe('SUCCESS.ANNOUNCEMENT_UNSCHEDULED');
    expect(cleared.body.result.schedule).toBeNull();
  });

  it('publishes the drafts due, once, in the language chosen', async () => {
    const telegram = mockTelegramApi();
    await announcementsChannel();
    const admin = await adminToken();
    const at = inAnHour();
    const due = (await warCall(admin, { scheduledAt: at }, 'es-ES')).body.result;
    expect(due.schedule).toEqual({ at, language: 'es-ES' });
    const later = (await warCall(admin, { scheduledAt: new Date(Date.parse(at) + 60 * 60_000).toISOString() })).body.result;

    expect(await publishDueAnnouncements(new Date(Date.parse(at) - 1000))).toEqual([]);
    expect(await publishDueAnnouncements(new Date(Date.parse(at) + 10_000))).toEqual([due.id]);
    expect(await publishDueAnnouncements(new Date(Date.parse(at) + 20_000))).toEqual([]);

    expect(telegram.of('sendPhoto')).toHaveLength(1);
    expect(String(telegram.of('sendPhoto')[0]!.params['caption'])).toContain('Anuncio de guerra');
    const saved = await AnnouncementModel.findById(due.id).lean();
    expect(saved).toMatchObject({ state: 'published', language: 'es-ES', schedule: null });
    expect((await AnnouncementModel.findById(later.id).lean())!.state).toBe('draft');
  });

  it('leaves the draft with the error when it cannot go out, or when its time passed long ago', async () => {
    mockTelegramApi();
    const admin = await adminToken();
    const at = inAnHour();
    const noChannel = (await warCall(admin, { scheduledAt: at })).body.result;
    expect(await publishDueAnnouncements(new Date(Date.parse(at) + 1000))).toEqual([]);
    const failed = await AnnouncementModel.findById(noChannel.id).lean();
    expect(failed).toMatchObject({ state: 'draft', schedule: null });
    expect(failed!.error).toContain('ERROR.TELEGRAM_NO_ANNOUNCEMENTS_CHAT');

    await announcementsChannel();
    const missed = (await warCall(admin, { scheduledAt: at })).body.result;
    expect(await publishDueAnnouncements(new Date(Date.parse(at) + 2 * 60 * 60_000))).toEqual([]);
    const late = await AnnouncementModel.findById(missed.id).lean();
    expect(late).toMatchObject({ state: 'draft', schedule: null });
    expect(late!.error).toContain('missed');
  });

  it('does not publish a draft whose time was set by a user no longer an administrator', async () => {
    const telegram = mockTelegramApi();
    await announcementsChannel();
    const admin = await adminToken();
    const at = inAnHour();
    const due = (await warCall(admin, { scheduledAt: at })).body.result;
    await UserModel.updateMany({}, { $set: { roles: [UserRole.USER] } });

    expect(await publishDueAnnouncements(new Date(Date.parse(at) + 1000))).toEqual([]);
    expect(telegram.of('sendPhoto')).toHaveLength(0);
    const kept = await AnnouncementModel.findById(due.id).lean();
    expect(kept).toMatchObject({ state: 'draft', schedule: null });
    expect(kept!.error).toContain('no longer an administrator');
  });
});
