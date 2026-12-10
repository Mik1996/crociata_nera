import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as getSettings, PUT as putSettings } from '@/app/api/v1/admin/alerts/settings/route';
import { POST as sendSamples } from '@/app/api/v1/admin/alerts/samples/route';
import { POST as sendTest } from '@/app/api/v1/admin/alerts/test/route';
import { PATCH as updateChat } from '@/app/api/v1/admin/telegram/chats/[chatId]/route';
import { signAccessToken } from '@/lib/auth/tokens';
import { UserRole } from '@/lib/auth/user-role';
import { resetLiveCache } from '@/lib/coc/live-cache';
import { resetEnvCache } from '@/lib/config/env';
import { resetTelegramBot } from '@/lib/telegram/telegram-client';
import { AlertMessageModel } from '@/modules/alerts/alert.model';
import { cwlDayEndText, cwlStandings } from '@/modules/alerts/alert-messages';
import { alertTexts } from '@/modules/alerts/alert-texts';
import { CwlSeasonModel } from '@/modules/cwl/cwl.model';
import { setAlertSampleInterval } from '@/modules/alerts/alert-samples.service';
import { resetLiveAlerts, runLiveAlerts } from '@/modules/alerts/live-alerts.service';
import { UserModel } from '@/modules/auth/user.model';
import { RaidSeasonModel } from '@/modules/raids/raid.model';
import { TelegramChatModel } from '@/modules/telegram/telegram-chat.model';
import { cocWarSchema } from '@/modules/wars/wars.schemas';
import { NERA, ORO, ROSSA } from './clans';
import { mockCocApi } from './coc-mock';
import { call, cocWar, memberToken } from './helpers';
import { mockTelegramApi, TELEGRAM_TEST_BASE_URL, TelegramReply } from './telegram-mock';

const ALERTS = -1007777;
const NERA_PATH = encodeURIComponent(NERA);

type Reply = { status?: number; body: unknown };

/** Fake Clash of Clans API (routes by path suffix) and Telegram together: both use `fetch`. */
function mockApis(routes: Record<string, Reply | (() => Reply)>, handlers: Record<string, (p: Record<string, unknown>) => TelegramReply | undefined> = {}) {
  const coc = mockCocApi(routes);
  let messageId = 500;
  const telegram = mockTelegramApi({ sendMessage: () => ({ result: { message_id: messageId++ } }), ...handlers });
  const telegramFetch = globalThis.fetch;
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
    String(input).startsWith(TELEGRAM_TEST_BASE_URL) ? telegramFetch(input, init) : coc(input, init),
  );
  return telegram;
}

async function alertsChannel(canPost = true) {
  await TelegramChatModel.create({
    chatId: ALERTS,
    title: 'Avvisi',
    username: 'crociata_avvisi',
    type: 'channel',
    botStatus: 'administrator',
    canPost,
    purpose: 'alerts',
  });
}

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

/** Reads again: the next run sees the API afresh. */
function nextRead() {
  resetLiveCache();
}

/** The left-to-right mark and the isolates around names (checked on their own): left out of the texts compared. */
const plain = (params: Record<string, unknown>) =>
  typeof params.text === 'string' ? { ...params, text: params.text.replace(/[\u200E\u2068\u2069]/g, '') } : params;
const sent = (telegram: ReturnType<typeof mockTelegramApi>) => telegram.of('sendMessage').map((c) => plain(c.params));
const edited = (telegram: ReturnType<typeof mockTelegramApi>) => telegram.of('editMessageText').map((c) => plain(c.params));

beforeEach(() => {
  process.env.TELEGRAM_BOT_TOKEN = '123:test-bot-token';
  process.env.TELEGRAM_API_BASE_URL = TELEGRAM_TEST_BASE_URL;
  process.env.APP_URL = 'https://crociatanera.it';
  resetEnvCache();
  resetTelegramBot();
  resetLiveAlerts();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('live alerts of a regular war', () => {
  it('follows a war: preparation, scoreboard edited in place, reminder, result', async () => {
    await alertsChannel();
    let war: Record<string, unknown> = cocWar({ state: 'preparation', clan: { ...cocWar().clan, attacks: 0, stars: 0, destructionPercentage: 0, members: cocWar().clan.members.map((m) => ({ ...m, attacks: undefined })) } });
    const telegram = mockApis({ [`${NERA_PATH}/currentwar`]: () => ({ body: war }) });

    await runLiveAlerts(new Date('2026-11-04T12:00:00Z'));
    const [prep] = sent(telegram);
    expect(prep).toMatchObject({ chat_id: ALERTS, parse_mode: 'HTML', disable_notification: true });
    expect(prep!.text).toContain('⚫ <b>Crociata Nera</b>');
    expect(prep!.text).toContain('Guerra trovata! · 2 vs 2');
    expect(prep!.text).toContain('<b>Rivals</b>');
    expect(prep!.text).toContain('⚔️ Battaglia: Giovedì 5 Novembre alle ore 11:00');
    expect(prep!.text).toMatch(/#Guerra #CrociataNera$/);

    // Nothing new: nothing sent again.
    nextRead();
    await runLiveAlerts(new Date('2026-11-04T12:01:00Z'));
    expect(sent(telegram)).toHaveLength(1);

    // Battle day: the scoreboard replies to the preparation, with sound.
    war = cocWar();
    nextRead();
    await runLiveAlerts(new Date('2026-11-05T12:00:00Z'));
    const board = sent(telegram)[1]!;
    expect(board).toMatchObject({ disable_notification: false, reply_parameters: { message_id: 500 } });
    expect(board.text).toContain('⭐ <b>3</b> – <b>1</b>');
    expect(board.text).toContain('🗡️ 1. Alice (TH16) → 1. Eve ★★★ 100%');
    expect(board.text).toContain('⏳ Fine: Venerdì 6 Novembre alle ore 11:00');
    expect(board.text).toContain('🔗 <a href="https://crociatanera.it/current-war?clan=black">Segui sul sito</a>');

    // A new attack: the same message is edited, not a new one.
    const withBob = cocWar();
    withBob.clan.members[1] = {
      ...withBob.clan.members[1]!,
      attacks: [{ attackerTag: '#AAA222', defenderTag: '#BBB222', stars: 2, destructionPercentage: 80, order: 2, duration: 100 }],
    } as never;
    war = { ...withBob, clan: { ...withBob.clan, attacks: 2 } };
    nextRead();
    await runLiveAlerts(new Date('2026-11-05T13:00:00Z'));
    expect(sent(telegram)).toHaveLength(2);
    const [edit] = edited(telegram);
    expect(edit).toMatchObject({ chat_id: ALERTS, message_id: 501 });
    expect(edit!.text).toContain('🗡️ 2. Bob (TH15) → 1. Eve ★★☆ 80%');
    // The same text again: no edit.
    nextRead();
    await runLiveAlerts(new Date('2026-11-05T13:01:00Z'));
    expect(telegram.of('editMessageText')).toHaveLength(1);

    // Three hours before the end: who has attacks left, once, in reply to the scoreboard.
    nextRead();
    await runLiveAlerts(new Date('2026-11-06T07:30:00Z'));
    nextRead();
    await runLiveAlerts(new Date('2026-11-06T08:30:00Z'));
    const reminders = sent(telegram).slice(2);
    expect(reminders).toHaveLength(1);
    expect(reminders[0]).toMatchObject({ reply_parameters: { message_id: 501 }, disable_notification: false });
    expect(reminders[0]!.text).toContain('Mancano 3 h alla fine');
    expect(reminders[0]!.text).toContain('• 1. Alice (1)\n• 2. Bob (1)');

    // Over: last edit of the scoreboard and the result.
    war = { ...withBob, state: 'warEnded', clan: { ...withBob.clan, attacks: 2 } };
    nextRead();
    await runLiveAlerts(new Date('2026-11-06T10:05:00Z'));
    const result = sent(telegram)[3]!;
    expect(result.text).toContain('🏆 Vittoria!');
    expect(result.text).toContain('🌟 Migliore: Alice · 3⭐ in 1 attacco');
    expect(result.text).toContain('⚠️ Attacchi non usati: 2');
    expect(result.text).toContain('https://crociatanera.it/wars?clan=black');
    expect(edited(telegram).at(-1)!.text).toContain('🏁 Guerra finita');

    nextRead();
    await runLiveAlerts(new Date('2026-11-06T10:06:00Z'));
    expect(sent(telegram)).toHaveLength(4);
  });

  it('skips a reminder when everybody attacked, and the end of a war it did not follow', async () => {
    await alertsChannel();
    const full = cocWar({ attacksPerMember: 1 });
    full.clan.members[1] = { ...full.clan.members[1]!, attacks: [{ attackerTag: '#AAA222', defenderTag: '#BBB222', stars: 1, destructionPercentage: 50, order: 2, duration: 90 }] } as never;
    let war: Record<string, unknown> = full;
    const telegram = mockApis({ [`${NERA_PATH}/currentwar`]: () => ({ body: war }) });

    await runLiveAlerts(new Date('2026-11-06T08:00:00Z'));
    expect(sent(telegram)).toHaveLength(1);
    expect(await AlertMessageModel.findOne({ key: /^warReminder:/ }).lean()).toMatchObject({ state: 'skipped' });

    // A war ended long ago, never followed: no result.
    war = cocWar({ state: 'warEnded', preparationStartTime: '20261001T100000.000Z', endTime: '20261003T100000.000Z' });
    nextRead();
    await runLiveAlerts(new Date('2026-11-06T12:00:00Z'));
    expect(sent(telegram)).toHaveLength(1);
  });

  it('sends only the kinds switched on for the clan', async () => {
    await alertsChannel();
    const admin = await adminToken();
    const put = await call(putSettings, {
      token: admin,
      method: 'PUT',
      body: { switches: [{ kind: 'warBattle', clanTag: NERA, enabled: false }] },
    });
    expect(put.status).toBe(200);
    const telegram = mockApis({ [`${NERA_PATH}/currentwar`]: { body: cocWar() } });
    await runLiveAlerts(new Date('2026-11-05T12:00:00Z'));
    expect(sent(telegram)).toEqual([]);
  });

  it('does nothing without an alerts chat the bot can write in', async () => {
    const telegram = mockApis({ [`${NERA_PATH}/currentwar`]: { body: cocWar() } });
    expect(await runLiveAlerts(new Date('2026-11-05T12:00:00Z'))).toBeNull();
    await alertsChannel(false);
    expect(await runLiveAlerts(new Date('2026-11-05T12:00:00Z'))).toBeNull();
    expect(telegram.calls).toEqual([]);
  });

  it('lets the claim go when Telegram refuses, so the next run tries again', async () => {
    await alertsChannel();
    let fail = true;
    const telegram = mockApis(
      { [`${NERA_PATH}/currentwar`]: { body: cocWar() } },
      { sendMessage: () => (fail ? { error: 500, description: 'Internal Server Error' } : { result: { message_id: 42 } }) },
    );
    await runLiveAlerts(new Date('2026-11-05T12:00:00Z'));
    expect(await AlertMessageModel.countDocuments()).toBe(0);
    fail = false;
    nextRead();
    await runLiveAlerts(new Date('2026-11-05T12:01:00Z'));
    expect(telegram.of('sendMessage')).toHaveLength(2);
    expect(await AlertMessageModel.findOne({ key: /^warBattle:/ }).lean()).toMatchObject({ state: 'sent', messageId: 42 });
  });
});

describe('live alerts of the CWL', () => {
  /** A CWL war between two clans of the group (the clan may be either side). */
  function leagueWar(state: string, clan: string, opponent: string, stars: [number, number], endTime: string) {
    const base = cocWar();
    return {
      ...base,
      state,
      teamSize: 2,
      attacksPerMember: undefined,
      endTime,
      startTime: '20261202T100000.000Z',
      preparationStartTime: '20261201T100000.000Z',
      clan: { ...base.clan, tag: clan, name: clan === NERA ? 'Crociata Nera' : `Clan ${clan}`, stars: stars[0] },
      opponent: { ...base.opponent, tag: opponent, name: opponent === NERA ? 'Crociata Nera' : `Clan ${opponent}`, stars: stars[1] },
    };
  }

  it('announces the group, the scoreboard of the day and its result with the standings', async () => {
    await alertsChannel();
    const others = ['#OPP111', '#OPP222', '#OPP333'];
    const group = {
      state: 'inWar',
      season: '2026-12',
      clans: [NERA, ...others].map((tag) => ({ tag, name: tag === NERA ? 'Crociata Nera' : `Clan ${tag}`, clanLevel: 10 })),
      rounds: [{ warTags: ['#W1', '#W2'] }, { warTags: ['#W3', '#W4'] }, { warTags: ['#0', '#0'] }],
    };
    let w1 = leagueWar('inWar', '#OPP111', NERA, [1, 3], '20261203T100000.000Z');
    const telegram = mockApis({
      [`${NERA_PATH}/currentwar/leaguegroup`]: { body: group },
      '/wars/%23W1': () => ({ body: w1 }),
      '/wars/%23W2': { body: leagueWar('warEnded', '#OPP222', '#OPP333', [2, 1], '20261203T100000.000Z') },
      '/wars/%23W3': { body: leagueWar('preparation', NERA, '#OPP222', [0, 0], '20261204T100000.000Z') },
      '/wars/%23W4': { body: leagueWar('preparation', '#OPP111', '#OPP333', [0, 0], '20261204T100000.000Z') },
    });

    await runLiveAlerts(new Date('2026-12-02T12:00:00Z'));
    const [groupMessage, board] = sent(telegram);
    expect(groupMessage!.text).toContain('Lega delle guerre tra clan · Dicembre 2026');
    expect(groupMessage!.text).toContain('• Clan #OPP111 (10)');
    expect(groupMessage!.text).not.toContain('• Crociata Nera');
    expect(groupMessage).toMatchObject({ disable_notification: true });
    // The clan was the opponent side: turned around, its stars first.
    expect(board!.text).toContain('CWL · Giorno 1/3');
    expect(board!.text).toContain('⭐ <b>3</b> – <b>1</b>');
    expect(board!.text).toContain('Crociata Nera</b> vs <b>Clan #OPP111</b>');
    expect(board!.text).toMatch(/#CWL #CrociataNera$/);
    // No regular war is read while the CWL is played.
    expect(telegram.calls.some((c) => c.method === 'sendMessage' && String(c.params.text).includes('Guerra trovata'))).toBe(false);

    w1 = leagueWar('warEnded', '#OPP111', NERA, [1, 3], '20261203T100000.000Z');
    nextRead();
    await runLiveAlerts(new Date('2026-12-03T10:02:00Z'));
    const result = sent(telegram)[2]!;
    expect(result.text).toContain('Esito del giorno 1/3');
    expect(result.text).toContain('🏆 Vittoria!');
    expect(result.text).toContain('<b>1. Crociata Nera · 13 ⭐</b>\n2. Clan #OPP222 · 12 ⭐');
    expect(result).toMatchObject({ reply_parameters: { message_id: 501 } });

    // Done with day 1: its wars are not read again.
    nextRead();
    await runLiveAlerts(new Date('2026-12-03T10:03:00Z'));
    expect(sent(telegram)).toHaveLength(3);
  });

  it('ranks the group by stars plus 10 per war won, then destruction', () => {
    const war = (clan: [string, number, number], opponent: [string, number, number]) =>
      cocWarSchema.parse(
        cocWar({
          state: 'warEnded',
          clan: { ...cocWar().clan, tag: clan[0], stars: clan[1], destructionPercentage: clan[2] },
          opponent: { ...cocWar().opponent, tag: opponent[0], stars: opponent[1], destructionPercentage: opponent[2] },
        }),
      );
    const standings = cwlStandings(
      [
        { tag: '#AAA', name: 'A' },
        { tag: '#BBB', name: 'B' },
        { tag: '#CCC', name: 'C' },
      ],
      [war(['#AAA', 3, 90], ['#BBB', 3, 80]), war(['#CCC', 2, 50], ['#BBB', 1, 50])],
    );
    expect(standings.map((s) => [s.tag, s.stars, s.wins, s.rank])).toEqual([
      ['#AAA', 13, 1, 1],
      ['#CCC', 12, 1, 2],
      ['#BBB', 4, 0, 3],
    ]);
  });

  it('keeps every line left to right, Arabic or Hebrew names included', () => {
    const ctx = { t: alertTexts('it-IT'), language: 'it-IT' as const, clan: { tag: '#AAA', name: 'Crociata Nera', look: 'black' as const }, link: null };
    const standings = [
      { tag: '#BBB', name: 'ريحانة الجنة', stars: 207, destruction: 0, wins: 0, rank: 1 },
      { tag: '#AAA', name: 'Crociata Nera', stars: 200, destruction: 0, wins: 0, rank: 2 },
    ];
    const text = cwlDayEndText(ctx, cocWarSchema.parse(cocWar({ state: 'warEnded' })), { day: 1, days: 7 }, standings);
    // A left-to-right mark starts every line; names are isolated, so a right-to-left one turns only itself.
    for (const line of text.split('\n').filter(Boolean)) expect(line.startsWith('\u200E')).toBe(true);
    expect(text).toContain('1. \u2068ريحانة الجنة\u2069 · 207 ⭐');
  });
});

describe('live alerts of the Raid Weekend', () => {
  const raid = (state: string, members?: unknown[]) => ({
    state,
    startTime: '20261204T070000.000Z',
    endTime: '20261207T070000.000Z',
    capitalTotalLoot: 123456,
    // The API's own count (5) is not what the site shows: capitals with every district fallen (2).
    raidsCompleted: 5,
    attackLog: [
      { districtCount: 9, districtsDestroyed: 9 },
      { districtCount: 8, districtsDestroyed: 8 },
      { districtCount: 9, districtsDestroyed: 6 },
    ],
    totalAttacks: 40,
    enemyDistrictsDestroyed: 14,
    offensiveReward: 900,
    defensiveReward: 300,
    ...(members ? { members } : {}),
  });
  const raiders = [
    { tag: '#AAA111', name: 'Alice', attacks: 6, attackLimit: 5, bonusAttackLimit: 1, capitalResourcesLooted: 30000 },
    { tag: '#AAA222', name: 'Bob', attacks: 2, attackLimit: 5, bonusAttackLimit: 0, capitalResourcesLooted: 9000 },
  ];
  const clan = {
    tag: NERA,
    members: 3,
    memberList: [
      { tag: '#AAA111', name: 'Alice' },
      { tag: '#AAA222', name: 'Bob' },
      { tag: '#AAA333', name: 'Carl' },
    ],
  };

  it('keeps a scoreboard, reminds who can still attack and gives the result', async () => {
    await alertsChannel();
    let weekend = raid('ongoing', raiders);
    const telegram = mockApis({
      [`${NERA_PATH}/capitalraidseasons`]: () => ({ body: { items: [weekend] } }),
      [NERA_PATH]: { body: clan },
    });

    await runLiveAlerts(new Date('2026-12-05T10:00:00Z'));
    const [board] = sent(telegram);
    expect(board).toMatchObject({ disable_notification: true });
    expect(board!.text).toContain('Raid della capitale');
    expect(board!.text).toContain('💰 Oro della capitale: <b>123.456</b>');
    expect(board!.text).toContain('👥 Partecipanti: 2/3');
    expect(board!.text).toContain('✅ Incursioni completate: 2');
    expect(board!.text).toContain('⏳ Fine: Lunedì 7 Dicembre alle ore 08:00');
    expect(board!.text).toContain('1. Alice · 30.000\n2. Bob · 9000');

    nextRead();
    await runLiveAlerts(new Date('2026-12-06T19:00:00Z'));
    const reminder = sent(telegram)[1]!;
    expect(reminder.text).toContain('Mancano 12 h alla fine del weekend raid');
    expect(reminder.text).toContain('Carl (5), Bob (3)');
    expect(reminder.text).not.toContain('Alice (');

    // Over: the API no longer lists the members; those saved by the raid sync are used.
    await RaidSeasonModel.create({
      clanTag: NERA,
      startTime: new Date('2026-12-04T07:00:00Z'),
      endTime: new Date('2026-12-07T07:00:00Z'),
      state: 'ended',
      season: { members: raiders },
      lastSyncedAt: new Date(),
    });
    weekend = raid('ended');
    nextRead();
    await runLiveAlerts(new Date('2026-12-07T07:10:00Z'));
    const result = sent(telegram)[2]!;
    expect(result.text).toContain('Weekend raid finito');
    // As the Raid Weekend page: the offensive reward is per attack, six attacks.
    expect(result.text).toContain('🏅 Medaglie raid: 5400 (attacco) + 300 (difesa)');
    expect(result.text).toContain('1. Alice · 30.000');
    expect(edited(telegram).at(-1)!.text).toContain('🏁 Weekend raid finito');

    nextRead();
    await runLiveAlerts(new Date('2026-12-07T07:20:00Z'));
    expect(sent(telegram)).toHaveLength(3);
  });
});

describe('settings of the live alerts', () => {
  it('lists every kind for every active clan, on by default, and changes them', async () => {
    mockTelegramApi();
    const admin = await adminToken();
    const got = await call(getSettings, { token: admin });
    expect(got.status).toBe(200);
    expect(got.body.result).toMatchObject({ language: 'it-IT', warReminderHours: 3, raidReminderHours: 12 });
    expect(got.body.result.switches).toHaveLength(12 * 3);
    expect(got.body.result.switches.slice(0, 3)).toEqual([
      { kind: 'warPreparation', clanTag: NERA, enabled: true },
      { kind: 'warPreparation', clanTag: ROSSA, enabled: true },
      { kind: 'warPreparation', clanTag: ORO, enabled: true },
    ]);

    const put = await call(putSettings, {
      token: admin,
      method: 'PUT',
      body: { language: 'en-US', warReminderHours: 2, switches: [{ kind: 'raidEnd', clanTag: ORO, enabled: false }] },
    });
    expect(put.status).toBe(200);
    expect(put.body.messages).toEqual([{ key: 'SUCCESS.ALERT_SETTINGS_UPDATED' }]);
    expect(put.body.result).toMatchObject({ language: 'en-US', warReminderHours: 2, raidReminderHours: 12 });
    expect(put.body.result.switches.find((s: { kind: string; clanTag: string }) => s.kind === 'raidEnd' && s.clanTag === ORO).enabled).toBe(false);

    const back = await call(putSettings, { token: admin, method: 'PUT', body: { switches: [{ kind: 'raidEnd', clanTag: ORO, enabled: true }] } });
    expect(back.body.result.switches.every((s: { enabled: boolean }) => s.enabled)).toBe(true);

    expect((await call(putSettings, { token: admin, method: 'PUT', body: {} })).status).toBe(400);
    expect((await call(putSettings, { token: admin, method: 'PUT', body: { warReminderHours: 30 } })).status).toBe(400);
  });

  it('sends a test message to the alerts chat', async () => {
    const telegram = mockTelegramApi({ sendMessage: () => ({ result: { message_id: 1 } }) });
    const admin = await adminToken();
    const none = await call(sendTest, { token: admin, method: 'POST' });
    expect(none.status).toBe(409);
    expect(none.body.messages[0]).toMatchObject({ key: 'ERROR.TELEGRAM_NO_ALERTS_CHAT' });

    await alertsChannel();
    const ok = await call(sendTest, { token: admin, method: 'POST' });
    expect(ok.status).toBe(200);
    expect(ok.body.messages).toEqual([{ key: 'SUCCESS.ALERT_TEST_SENT' }]);
    expect(telegram.of('sendMessage')[0]!.params).toMatchObject({ chat_id: ALERTS, disable_notification: true });
  });

  it('counts in the sample of the CWL end the wars the clan played, not the day of the sample', async () => {
    setAlertSampleInterval(0);
    const telegram = mockTelegramApi({ sendMessage: () => ({ result: { message_id: 1 } }) });
    const admin = await adminToken();
    await alertsChannel();
    // Three wars won: the clan once on the opponent's side, as the API may give it.
    const won = (i: number) => {
      const base = cocWar({ state: 'warEnded' });
      const own = { ...base.clan, stars: 6, destructionPercentage: 100 };
      const other = { ...base.opponent, tag: `#OPP${i}`, name: `Opp ${i}`, stars: 2, destructionPercentage: 40 };
      return i === 2 ? { ...base, clan: other, opponent: own } : { ...base, clan: own, opponent: other };
    };
    await CwlSeasonModel.create({
      season: '2026-12',
      clanTag: NERA,
      state: 'ended',
      clans: [{ tag: NERA, name: 'Crociata Nera' }, ...[1, 2, 3].map((i) => ({ tag: `#OPP${i}`, name: `Opp ${i}` }))],
      rounds: [1, 2, 3].map((i) => ({ warTags: [`#W${i}`] })),
      wars: [1, 2, 3].map((i) => ({ warTag: `#W${i}`, state: 'warEnded', war: won(i) })),
      lastSyncedAt: new Date(),
    });

    expect((await call(sendSamples, { token: admin, method: 'POST', body: {} })).status).toBe(200);
    expect(sent(telegram).map((p) => String(p.text)).join('\n')).toContain('Vittorie: 3 su 3');
  });

  it('sends a sample of every kind, without sound and not recorded, outside production only', async () => {
    setAlertSampleInterval(0);
    const telegram = mockTelegramApi({ sendMessage: () => ({ result: { message_id: 1 } }) });
    const admin = await adminToken();
    await alertsChannel();

    const sentSamples = await call(sendSamples, { token: admin, method: 'POST', body: {} });
    expect(sentSamples.status).toBe(200);
    expect(sentSamples.body.result).toEqual({ count: 12 });
    expect(sentSamples.body.messages).toEqual([{ key: 'SUCCESS.ALERT_SAMPLES_SENT', params: { count: 12 } }]);
    const texts = sent(telegram);
    expect(texts).toHaveLength(12);
    expect(texts.every((p) => p.disable_notification === true && String(p.text).startsWith('🧪 <b>PROVA</b>\n\n⚫ <b>Crociata Nera</b>'))).toBe(true);
    const all = texts.map((p) => String(p.text)).join('\n');
    for (const words of ['Guerra trovata', 'Battaglia in corso', 'Attacchi ancora da fare', 'Attacchi non usati', 'Il girone', 'CWL · Giorno 1/7', 'Esito del giorno', 'CWL di', 'Raid della capitale', 'fine del weekend raid', 'Medaglie raid']) {
      expect(all).toContain(words);
    }
    // Samples are not alerts: nothing recorded as sent.
    expect(await AlertMessageModel.countDocuments()).toBe(0);

    // Another clan of the alliance; an unknown one is refused.
    telegram.reset();
    expect((await call(sendSamples, { token: admin, method: 'POST', body: { clanTag: ROSSA } })).status).toBe(200);
    expect(sent(telegram)[0]!.text).toContain('🔴 <b>Crociata Rossa</b>');
    expect((await call(sendSamples, { token: admin, method: 'POST', body: { clanTag: '#UNKNOWN1' } })).status).toBe(404);

    vi.stubEnv('NODE_ENV', 'production');
    resetEnvCache();
    try {
      telegram.reset();
      const refused = await call(sendSamples, { token: admin, method: 'POST', body: {} });
      expect(refused.status).toBe(404);
      expect(refused.body.messages[0]).toMatchObject({ key: 'ERROR.NOT_FOUND' });
      expect(telegram.of('sendMessage')).toEqual([]);
    } finally {
      vi.unstubAllEnvs();
      resetEnvCache();
    }
  });

  it('keeps the alerts chat one only, apart from the announcements and the bases', async () => {
    mockTelegramApi();
    const admin = await adminToken();
    await alertsChannel();
    await TelegramChatModel.create({ chatId: -1002, title: 'Altro', type: 'channel', botStatus: 'administrator', canPost: true });
    const patch = (chatId: number, body: Record<string, unknown>) =>
      call(updateChat, { token: admin, method: 'PATCH', params: { chatId: String(chatId) }, body });

    const taken = await patch(-1002, { purpose: 'alerts' });
    expect(taken.status).toBe(409);
    expect(taken.body.messages[0]).toMatchObject({ key: 'ERROR.TELEGRAM_ALERTS_TAKEN' });
    const bound = await patch(ALERTS, { townHallLevel: 17 });
    expect(bound.status).toBe(409);
    expect(bound.body.messages[0]).toMatchObject({ key: 'ERROR.TELEGRAM_CHAT_NOT_FOR_BASES' });
    // The announcements chat is another one.
    expect((await patch(-1002, { purpose: 'announcements' })).status).toBe(200);
  });

  it('is for administrators only', async () => {
    mockTelegramApi();
    const member = await memberToken();
    expect((await call(getSettings, { token: member })).status).toBe(403);
    expect((await call(sendTest, { token: member, method: 'POST' })).status).toBe(403);
    expect((await call(sendSamples, { token: member, method: 'POST', body: {} })).status).toBe(403);
  });
});
