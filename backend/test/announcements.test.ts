import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as discard } from '@/app/api/v1/admin/announcements/[id]/discard/route';
import { POST as discardMany } from '@/app/api/v1/admin/announcements/discard/route';
import { GET as getHistory } from '@/app/api/v1/admin/announcements/history/route';
import { GET as getImage } from '@/app/api/v1/admin/announcements/[id]/images/[page]/route';
import { POST as publish } from '@/app/api/v1/admin/announcements/[id]/publish/route';
import { GET as getAnnouncement, PATCH as updateAnnouncement } from '@/app/api/v1/admin/announcements/[id]/route';
import { GET as listAnnouncements } from '@/app/api/v1/admin/announcements/route';
import { GET as getSettings, PUT as putSettings } from '@/app/api/v1/admin/announcements/settings/route';
import { AUTO_PUBLISH_DELAY_MS, updateAnnouncementSettings } from '@/modules/announcements/announcement-settings.service';
import { publishDueAnnouncements } from '@/modules/announcements/announcement-schedule.service';
import { signAccessToken } from '@/lib/auth/tokens';
import { UserRole } from '@/lib/auth/user-role';
import { resetEnvCache } from '@/lib/config/env';
import { resetTelegramBot } from '@/lib/telegram/telegram-client';
import { captionLength, captionToHtml, fitCaption, generatedCaption } from '@/modules/announcements/announcement-caption';
import { announcementLink } from '@/modules/announcements/announcement-link';
import { AnnouncementData, buildCwlData, buildLineupData, buildMonthData, MonthData, PromotionData, RaidData, WarData } from '@/modules/announcements/announcement-data';
import { CwlSeasonModel } from '@/modules/cwl/cwl.model';
import { newRecordValue, syncAnnouncementDrafts } from '@/modules/announcements/announcement-drafts.service';
import { AnnouncementBaselineModel, AnnouncementModel, PlayerLeagueBestModel } from '@/modules/announcements/announcement.model';
import { PlayerModel } from '@/modules/commendations/player.model';
import { UserModel } from '@/modules/auth/user.model';
import { CommendationAwardModel, CommendationPeriodModel } from '@/modules/commendations/commendation-award.model';
import { DonationTotalModel } from '@/modules/donations/donation.model';
import { RaidSeasonModel } from '@/modules/raids/raid.model';
import { WarModel } from '@/modules/wars/war.model';
import { announcementSvgs, renderAnnouncementImages } from '@/modules/announcements/image/announcement-image';
import { ClanRecordsModel } from '@/modules/records/clan-records.model';
import { EMPTY_CLAN_RECORDS, INITIAL_CLAN_RECORDS, syncOtherClanRecords } from '@/modules/records/clan-records.service';
import { TelegramChatModel } from '@/modules/telegram/telegram-chat.model';
import { mockCocApi } from './coc-mock';
import { reloadClanRegistry } from '@/lib/coc/alliance-clans';
import { ClanModel } from '@/modules/clans/clan.model';
import { call, memberToken } from './helpers';
import { SiteIdentityModel } from '@/modules/site/site.model';
import { getSiteIdentity } from '@/modules/site/site.service';
import { mockTelegramApi, TELEGRAM_TEST_BASE_URL } from './telegram-mock';

const MAIN = '#2J8JVVCLC';
const RED = '#2JU8RPR2G';
const GOLD = '#2RRYUGQYJ';
const ANNOUNCEMENTS_CHANNEL = -1009999;

const T0 = new Date('2026-11-01T00:00:00Z');
const LATER = new Date('2026-12-01T05:00:00Z');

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

async function closePeriod(periodKey: string, at: Date, awards: { tag: string; name: string; type: string; tier: string }[] = []) {
  await CommendationPeriodModel.create({ periodKey, awards: awards.length, processedAt: at });
  for (const a of awards) {
    await CommendationAwardModel.create({
      periodKey,
      playerTag: a.tag,
      playerName: a.name,
      commendationId: 'x',
      type: a.type,
      tier: a.tier,
      awardedAt: at,
    });
  }
}

/** Records of a clan as the records sync leaves them after a read. */
async function records(clanTag: string, values: Partial<Record<'perfectWars' | 'warWinStreak' | 'localRank' | 'localCapitalRank' | 'capitalPoints', number>> & { league?: { id: number; name: string } } = {}) {
  const seed = clanTag === MAIN ? INITIAL_CLAN_RECORDS : EMPTY_CLAN_RECORDS;
  const record = (name: keyof typeof values & keyof typeof seed) => ({ value: (values[name] as number | undefined) ?? (seed[name] as number), achievedAt: null });
  await ClanRecordsModel.updateOne(
    { clanTag },
    {
      $set: {
        clanTag,
        perfectWars: record('perfectWars'),
        perfectWarsSince: T0,
        warWinStreak: record('warWinStreak'),
        cwlLeague: { ...(values.league ?? seed.cwlLeague), achievedAt: null },
        localRank: record('localRank'),
        localCapitalRank: record('localCapitalRank'),
        capitalPoints: record('capitalPoints'),
        lastSyncedAt: T0,
      },
    },
    { upsert: true },
  );
}

beforeEach(() => {
  process.env.TELEGRAM_BOT_TOKEN = '123:test-bot-token';
  process.env.TELEGRAM_API_BASE_URL = TELEGRAM_TEST_BASE_URL;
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

describe('drafts of the closed periods', () => {
  it('prepares none for the periods closed before the clans were first seen', async () => {
    await closePeriod('month:2026-10', new Date('2026-10-31T00:00:00Z'));
    await syncAnnouncementDrafts(T0);
    expect(await AnnouncementModel.countDocuments()).toBe(0);
    expect(await AnnouncementBaselineModel.countDocuments()).toBe(3);
  });

  it('prepares the month of every clan once, with the commendations of its Raid Weekends', async () => {
    await syncAnnouncementDrafts(T0);
    await RaidSeasonModel.create({
      clanTag: RED,
      startTime: new Date('2026-11-06T07:00:00Z'),
      endTime: new Date('2026-11-09T07:00:00Z'),
      state: 'ended',
      season: { capitalTotalLoot: 25000, totalAttacks: 120 },
      hasMembers: true,
      lastSyncedAt: T0,
    });
    await closePeriod('month:2026-11', LATER, [{ tag: '#A', name: 'Anna', type: 'tireless', tier: 'gold' }]);
    await closePeriod(`month:2026-11@${RED}`, LATER, [{ tag: '#B', name: 'Bruno', type: 'present', tier: 'silver' }]);
    await closePeriod(`raid:2026-11-06T07:00:00.000Z@${RED}`, LATER, [
      { tag: '#B', name: 'Bruno', type: 'capitalRaider', tier: 'gold' },
    ]);

    const report = await syncAnnouncementDrafts(LATER);
    // The Raid Weekend gets its own draft too.
    expect(report.created.sort()).toEqual([`month:2026-11@${MAIN}`, `month:2026-11@${RED}`, `raid:2026-11-06T07:00:00.000Z@${RED}`]);
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([]);

    const red = await AnnouncementModel.findOne({ key: `month:2026-11@${RED}` }).lean();
    const data = red!.data as MonthData;
    expect(data).toMatchObject({ kind: 'month', clanName: 'Crociata Rossa', month: '2026-11', wars: null });
    expect(data.raids).toEqual({ weekends: 1, capitalGold: 25000, attacks: 120 });
    expect(data.honours.map((h) => `${h.type}-${h.tier}:${h.players.map((p) => p.name).join()}`)).toEqual([
      'capitalRaider-gold:Bruno',
      'present-silver:Bruno',
    ]);
  });

  it('a month waits for the Raid Weekends started in it to end and get their commendations', async () => {
    await syncAnnouncementDrafts(T0);
    const raid = await RaidSeasonModel.create({
      clanTag: MAIN,
      startTime: new Date('2026-11-27T07:00:00Z'),
      endTime: new Date('2026-12-01T07:00:00Z'),
      state: 'ongoing',
      season: { capitalTotalLoot: 900, totalAttacks: 5 },
      hasMembers: true,
      lastSyncedAt: LATER,
    });
    await closePeriod('month:2026-11', LATER);
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([]);
    await RaidSeasonModel.updateOne({ _id: raid._id }, { $set: { state: 'ended' } });
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([]);
    await closePeriod('raid:2026-11-27T07:00:00.000Z', LATER, [{ tag: '#A', name: 'Anna', type: 'capitalRaider', tier: 'gold' }]);
    // The month and the Raid Weekend's own draft, both with its commendations.
    expect((await syncAnnouncementDrafts(LATER)).created.sort()).toEqual([`month:2026-11@${MAIN}`, `raid:2026-11-27T07:00:00.000Z@${MAIN}`]);
    const draft = await AnnouncementModel.findOne({ key: `month:2026-11@${MAIN}` }).lean();
    expect((draft!.data as MonthData).honours).toHaveLength(1);
  });

  it('counts the caption as Telegram does: an emoji is 2', () => {
    expect(captionLength('🔥 **a**')).toBe(4);
  });

  it('keeps the figures of a draft up to date, and freezes them once published', async () => {
    await syncAnnouncementDrafts(T0);
    await closePeriod('month:2026-11', LATER);
    await syncAnnouncementDrafts(LATER);
    await closePeriod('raid:2026-11-27T07:00:00.000Z', LATER, [{ tag: '#A', name: 'Anna', type: 'capitalRaider', tier: 'silver' }]);
    await RaidSeasonModel.create({
      clanTag: MAIN,
      startTime: new Date('2026-11-27T07:00:00Z'),
      endTime: new Date('2026-11-30T07:00:00Z'),
      state: 'ended',
      season: { capitalTotalLoot: 1000, totalAttacks: 6 },
      hasMembers: true,
      lastSyncedAt: LATER,
    });
    const report = await syncAnnouncementDrafts(LATER);
    expect(report.updated).toEqual([`month:2026-11@${MAIN}`]);
    const draft = await AnnouncementModel.findOne({ key: `month:2026-11@${MAIN}` }).lean();
    expect((draft!.data as MonthData).honours).toHaveLength(1);
  });

  it('prepares the donations of a game season for the clans where players donated', async () => {
    await syncAnnouncementDrafts(T0);
    await DonationTotalModel.create([
      { season: '2026-11', playerTag: '#A', playerName: 'Anna', clanTag: MAIN, donations: 8000, updatedAt: LATER },
      { season: '2026-11', playerTag: '#C', playerName: 'Carlo', clanTag: null, donations: 3000, updatedAt: LATER },
      { season: '2026-11', playerTag: '#D', playerName: 'Dora', clanTag: GOLD, donations: 12000, updatedAt: LATER },
    ]);
    await closePeriod('donations:2026-11', LATER, [
      { tag: '#A', name: 'Anna', type: 'donor', tier: 'silver' },
      { tag: '#D', name: 'Dora', type: 'donor', tier: 'gold' },
    ]);
    const report = await syncAnnouncementDrafts(LATER);
    expect(report.created.sort()).toEqual([`donations:2026-11@${MAIN}`, `donations:2026-11@${GOLD}`]);
    const main = await AnnouncementModel.findOne({ key: `donations:2026-11@${MAIN}` }).lean();
    expect(main!.data).toMatchObject({
      total: 11000,
      top: [
        { name: 'Anna', donations: 8000 },
        { name: 'Carlo', donations: 3000 },
      ],
      honours: [{ type: 'donor', tier: 'silver', players: [{ name: 'Anna', times: 1 }] }],
    });
  });
});

describe('drafts of the records', () => {
  it('takes the first values read as the starting point, then follows a beaten record in one draft', async () => {
    await records(MAIN);
    await syncAnnouncementDrafts(T0);
    expect(await AnnouncementModel.countDocuments()).toBe(0);

    await records(MAIN, { warWinStreak: 51 });
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([`record:warWinStreak:51@${MAIN}`]);
    await records(MAIN, { warWinStreak: 53 });
    expect((await syncAnnouncementDrafts(LATER)).updated).toEqual([`record:warWinStreak:53@${MAIN}`]);
    const drafts = await AnnouncementModel.find({ kind: 'record' }).lean();
    expect(drafts).toHaveLength(1);
    expect(drafts[0]!.data).toMatchObject({ record: 'warWinStreak', value: 53, previous: 50 });
  });

  it('announces the perfect wars at every 25, for the main clan only', async () => {
    await records(MAIN);
    await records(RED, { perfectWars: 10 });
    await syncAnnouncementDrafts(T0);
    await records(MAIN, { perfectWars: 149 });
    await records(RED, { perfectWars: 30 });
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([]);
    await records(MAIN, { perfectWars: 151 });
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([`record:perfectWars:150@${MAIN}`]);
  });

  it('a record published or discarded must be beaten again', async () => {
    const admin = await adminToken();
    await records(GOLD, { capitalPoints: 4000, league: { id: 48000010, name: 'Crystal League II' } });
    await syncAnnouncementDrafts(T0);
    await records(GOLD, { capitalPoints: 4100, league: { id: 48000012, name: 'Master League III' } });
    await syncAnnouncementDrafts(LATER);
    const league = await AnnouncementModel.findOne({ subject: 'cwlLeague' }).lean();
    expect(league!.data).toMatchObject({ leagueName: 'Master League III', previousLeagueName: 'Crystal League II' });
    const capital = await AnnouncementModel.findOne({ subject: 'capitalPoints' }).lean();

    expect((await call(discard, { token: admin, params: { id: capital!._id.toString() } })).status).toBe(200);
    await syncAnnouncementDrafts(LATER);
    expect(await AnnouncementModel.countDocuments({ subject: 'capitalPoints' })).toBe(1);
    await records(GOLD, { capitalPoints: 4200, league: { id: 48000012, name: 'Master League III' } });
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([`record:capitalPoints:4200@${GOLD}`]);
  });

  it('never announces "Unranked" as a league record', async () => {
    await records(RED);
    await syncAnnouncementDrafts(T0);
    await records(RED, { league: { id: 48000000, name: 'Unranked' } });
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([]);
  });

  it('removes a record draft that is no longer news, and never shows "Unranked" as the league before', async () => {
    await records(RED, { league: { id: 48000000, name: 'Unranked' } });
    await syncAnnouncementDrafts(T0);
    // A draft prepared under older rules.
    await AnnouncementModel.create({
      key: `record:cwlLeague:48000000@${RED}`,
      kind: 'record',
      clanTag: RED,
      subject: 'cwlLeague',
      data: { kind: 'record', clanTag: RED, clanName: 'Crociata Rossa', record: 'cwlLeague', value: 48000000, previous: null, leagueName: 'Unranked' },
    });
    expect((await syncAnnouncementDrafts(LATER)).removed).toEqual([`record:cwlLeague:48000000@${RED}`]);

    await records(RED, { league: { id: 48000001, name: 'Bronze League III' } });
    await syncAnnouncementDrafts(LATER);
    const draft = await AnnouncementModel.findOne({ subject: 'cwlLeague' }).lean();
    expect(draft!.data).toMatchObject({ leagueName: 'Bronze League III', previousLeagueName: null });
  });

  it('rankings: lower is better, 0 is "never ranked"', () => {
    expect(newRecordValue('localRank', 40, 0)).toBe(40);
    expect(newRecordValue('localRank', 40, 37)).toBeNull();
    expect(newRecordValue('localRank', 30, 37)).toBe(30);
    expect(newRecordValue('localRank', 0, 37)).toBeNull();
    expect(newRecordValue('perfectWars', 175, 150)).toBe(175);
    expect(newRecordValue('capitalPoints', 5000, 5000)).toBeNull();
  });
});

describe('drafts of the promotions', () => {
  const LEAGUES: Record<number, string> = {
    105000028: 'Dragon League 28',
    105000029: 'Dragon League 29',
    105000030: 'Dragon League 30',
    105000031: 'Electro League 31',
    105000032: 'Electro League 32',
    105000034: 'Legend League III',
    105000035: 'Legend League II',
    105000036: 'Legend League I',
  };
  async function league(tag: string, id: number, extra: Record<string, unknown> = {}) {
    await PlayerModel.updateOne(
      { tag },
      { $set: { tag, name: `Player ${tag}`, inClan: true, clanTag: MAIN, league: { id, name: LEAGUES[id] }, ...extra } },
      { upsert: true },
    );
  }
  const promotions = () => AnnouncementModel.find({ kind: 'promotion' }).lean();

  it('takes the league of a player first seen as the starting point', async () => {
    await league('#A', 105000032);
    await syncAnnouncementDrafts(T0);
    expect(await promotions()).toHaveLength(0);
    expect(await PlayerLeagueBestModel.findOne({ playerTag: '#A' }).lean()).toMatchObject({ leagueId: 105000032 });
  });

  it('announces a league never reached before, from Electro League 31 up, not demotions nor leagues held', async () => {
    await league('#A', 105000030);
    await league('#B', 105000028, { clanTag: RED });
    await syncAnnouncementDrafts(T0);

    // Below Electro League 31: the best league is raised, nothing announced.
    await league('#B', 105000029, { clanTag: RED });
    await league('#A', 105000031);
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual(['promotion:#A:105000031']);
    expect((await PlayerLeagueBestModel.findOne({ playerTag: '#B' }).lean())!.leagueId).toBe(105000029);

    // Held, then demoted, then back to the same league: nothing new.
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([]);
    await league('#A', 105000030);
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([]);
    await league('#A', 105000031);
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([]);
    expect(await promotions()).toHaveLength(1);
  });

  it('an open draft follows the player promoted again, keeping the league before it', async () => {
    await league('#A', 105000034, { clanTag: GOLD });
    await syncAnnouncementDrafts(T0);
    await league('#A', 105000035, { clanTag: GOLD });
    await syncAnnouncementDrafts(LATER);
    const [draft] = await promotions();
    expect(draft).toMatchObject({ clanTag: GOLD, subject: '#A', key: 'promotion:#A:105000035' });
    expect(draft!.data as PromotionData).toMatchObject({
      clanName: "Crociata d'Oro",
      league: { id: 105000035, name: 'Legend League II' },
      previousLeague: { id: 105000034, name: 'Legend League III' },
    });
    expect(generatedCaption(draft!.data as PromotionData)).toContain('**Player #A** sale in **Lega Leggende II**!');
  });

  it('celebrates Legend League I at every arrival, even when reached before', async () => {
    const admin = await adminToken();
    await league('#A', 105000036);
    await syncAnnouncementDrafts(T0);
    // Held: nothing.
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([]);
    // Demoted, then back: a new announcement.
    await league('#A', 105000035);
    await syncAnnouncementDrafts(LATER);
    await league('#A', 105000036);
    const first = (await syncAnnouncementDrafts(LATER)).created;
    expect(first).toHaveLength(1);
    expect(first[0]).toMatch(/^promotion:#A:105000036:\d+$/);
    const [draft] = await promotions();
    expect(generatedCaption(draft!.data as PromotionData)).toContain('Tra i campioni del mondo');
    expect(generatedCaption(draft!.data as PromotionData)).not.toContain('Prima');
    await call(discard, { token: admin, params: { id: draft!._id.toString() } });

    // And again the week after.
    await league('#A', 105000035);
    await syncAnnouncementDrafts(new Date('2026-12-08T05:00:00Z'));
    await league('#A', 105000036);
    expect((await syncAnnouncementDrafts(new Date('2026-12-08T06:00:00Z'))).created).toHaveLength(1);
    expect(await promotions()).toHaveLength(2);
  });

  it('ignores the players who left the clans', async () => {
    await league('#A', 105000030, { inClan: false });
    await syncAnnouncementDrafts(T0);
    await league('#A', 105000031, { inClan: false });
    await syncAnnouncementDrafts(LATER);
    expect(await promotions()).toHaveLength(0);
  });
});

describe('records of the other clans', () => {
  it('start from nothing and are set by their first read', async () => {
    mockCocApi({
      [`/clans/${encodeURIComponent(RED)}`]: {
        body: { tag: RED, clanLevel: 10, badgeUrls: { large: 'https://api-assets.clashofclans.com/badges/512/red.png' }, warWinStreak: 4, clanCapitalPoints: 3000, warLeague: { id: 48000008, name: 'Gold League I' } },
      },
    });
    const reports = await syncOtherClanRecords(T0);
    expect(reports.find((r) => r.clanTag === RED)).toMatchObject({ error: null });
    expect(reports.find((r) => r.clanTag === RED)!.improved.sort()).toEqual(['capitalPoints', 'clanLevel', 'cwlLeague', 'warWinStreak']);
    expect(reports.find((r) => r.clanTag === GOLD)!.error).toMatchObject({ status: 404 });
    const red = await ClanRecordsModel.findOne({ clanTag: RED }).lean();
    expect(red).toMatchObject({ perfectWars: { value: 0 }, warWinStreak: { value: 4 }, clanLevel: { value: 10 }, badgeUrl: 'https://api-assets.clashofclans.com/badges/512/red.png', lastSyncedAt: T0 });
    expect((await ClanRecordsModel.findOne({ clanTag: GOLD }).lean())!.lastSyncedAt).toBeNull();
  });
});

describe('captions', () => {
  it('end with the hashtags of the kind and the clan, in the language', () => {
    const data = { kind: 'cwl', clanTag: '#2RRYUGQYJ', clanName: "Crociata d'Oro", season: '2026-11', rank: 1, clans: 8, wins: 7, draws: 0, losses: 0, stars: 250, bestAttackers: null, honours: [] } as unknown as AnnouncementData;
    expect(generatedCaption(data).split('\n').at(-1)).toBe('#CWL #CrociataDOro');
    const month = { ...data, kind: 'month', month: '2026-10', wars: null, raids: null, mvp: null, clanTag: MAIN, clanName: 'Crociata Nera' } as unknown as AnnouncementData;
    expect(generatedCaption(month, 'it-IT').split('\n').at(-1)).toBe('#Resoconto #CrociataNera');
    expect(generatedCaption(month, 'en-US').split('\n').at(-1)).toBe('#Recap #CrociataNera');
    expect(generatedCaption(month, 'es-ES').split('\n').at(-1)).toBe('#Resumen #CrociataNera');
  });

  it('link the address of the site to the page of the announcement', () => {
    process.env.APP_URL = 'https://crociatanera.it';
    resetEnvCache();
    expect(captionToHtml('Tutto su crociatanera.it', 'https://crociatanera.it/cwl?season=2026-11&x="y"')).toBe(
      'Tutto su <a href="https://crociatanera.it/cwl?season=2026-11&amp;x=&quot;y&quot;">crociatanera.it</a>',
    );
    expect(captionToHtml('Tutto su crociatanera.it', null)).toBe('Tutto su crociatanera.it');
  });

  it('lead to the page the announcement tells about, for its clan of the alliance', () => {
    process.env.APP_URL = 'https://crociatanera.it';
    resetEnvCache();
    const of = (data: object) => announcementLink({ clanTag: MAIN, clanName: 'Crociata Nera', ...data } as AnnouncementData);
    expect(of({ kind: 'month', month: '2026-10' })).toBe('https://crociatanera.it/statistics?period=2026-10');
    expect(of({ kind: 'cwl', season: '2026-11' })).toBe('https://crociatanera.it/cwl?season=2026-11&clan=black');
    expect(of({ kind: 'donations', season: '2026-11' })).toBe('https://crociatanera.it/players');
    expect(of({ kind: 'record', record: 'localRank' })).toBe('https://crociatanera.it/');
    expect(of({ kind: 'promotion', playerTag: '#ABC' })).toBe('https://crociatanera.it/players/%23ABC');
    expect(of({ kind: 'legendSeason', playerTag: '#ABC' })).toBe('https://crociatanera.it/players/%23ABC');
    expect(of({ kind: 'lineup', season: '2026-12' })).toBe('https://crociatanera.it/cwl?clan=black');
    expect(of({ kind: 'clanLevel', level: 17 })).toBe('https://crociatanera.it/');
    expect(of({ kind: 'warCall' })).toBe('https://crociatanera.it/wars?clan=black');
    // The allied clans: the clan pages with `clan`; statistics, players and home cover every clan.
    const rossa = (data: object) => of({ ...data, clanTag: '#2JU8RPR2G', clanName: 'Crociata Rossa' });
    const oro = (data: object) => of({ ...data, clanTag: '#2RRYUGQYJ', clanName: "Crociata d'Oro" });
    expect(rossa({ kind: 'month', month: '2026-10' })).toBe('https://crociatanera.it/statistics?period=2026-10');
    expect(rossa({ kind: 'cwl', season: '2026-11' })).toBe('https://crociatanera.it/cwl?season=2026-11&clan=red');
    expect(oro({ kind: 'warCall' })).toBe('https://crociatanera.it/wars?clan=gold');
    expect(oro({ kind: 'war', warKey: '20261119T213344-JPLL8YGG' })).toBe(
      'https://crociatanera.it/wars/20261119T213344-JPLL8YGG?clan=gold',
    );
    expect(rossa({ kind: 'raid', startTime: '2026-11-13T07:00:00.000Z' })).toBe(
      'https://crociatanera.it/raids?weekend=2026-11-13T07%3A00%3A00.000Z&clan=red',
    );
    expect(rossa({ kind: 'promotion', playerTag: '#ABC' })).toBe('https://crociatanera.it/players/%23ABC');
    expect(oro({ kind: 'clanLevel', level: 12 })).toBe('https://crociatanera.it/');

    // Telegram refuses buttons to other addresses than https (development).
    delete process.env.APP_URL;
    resetEnvCache();
    expect(of({ kind: 'month', month: '2026-10' })).toBeNull();
  });

  it('turns **text** into bold and escapes the rest', () => {
    expect(captionToHtml('**Anna <3** & co')).toBe('<b>Anna &lt;3</b> &amp; co');
    expect(captionLength('**ab** c')).toBe(4);
  });

  it('fits Telegram\'s limit by dropping commendation lines', () => {
    const many = { type: 'present', tier: 'gold', players: Array.from({ length: 6 }, (_, i) => ({ name: `Player number ${i}`, times: 1 })) };
    const data = {
      kind: 'month',
      clanTag: MAIN,
      clanName: 'Crociata Nera',
      month: '2026-11',
      wars: null,
      raids: null,
      mvp: null,
      honours: Array.from({ length: 20 }, () => many),
    } as unknown as MonthData;
    const caption = fitCaption(generatedCaption(data));
    expect(captionLength(caption)).toBeLessThanOrEqual(1024);
    expect(caption).toContain('Novembre 2026');
  });

  it('lists every best attacker of a CWL: most attacks first, then most stars', async () => {
    const member = (tag: string, name: string, stars: number[]) => ({ tag, name, attacks: stars.map((s) => ({ stars: s })) });
    await CwlSeasonModel.create({
      season: '2026-11',
      clanTag: MAIN,
      state: 'ended',
      clans: [{ tag: MAIN }, { tag: '#X' }],
      rounds: [],
      wars: [
        {
          warTag: '#W1',
          state: 'warEnded',
          war: {
            state: 'warEnded',
            clan: {
              tag: MAIN,
              stars: 20,
              destructionPercentage: 90,
              members: [member('#B', 'Bruno', [3, 3]), member('#A', 'Anna', [3, 3]), member('#C', 'Carlo', [3]), member('#D', 'Dora', [3, 2])],
            },
            opponent: { tag: '#X', stars: 10, destructionPercentage: 50 },
          },
        },
      ],
      lastSyncedAt: T0,
    });
    const data = await buildCwlData(MAIN, '2026-11');
    expect(data.bestAttackers).toEqual({ names: ['Anna', 'Bruno'], stars: 6, attacks: 2 });
    expect(data).toMatchObject({ rank: 1, wins: 1, stars: 30 });
    expect(generatedCaption(data)).toContain('Migliori attaccanti: **Anna**, **Bruno** (6 stelle in 2 attacchi)');
  });

  it('builds the month even without wars', async () => {
    expect(await buildMonthData(MAIN, '2026-11')).toMatchObject({ wars: null, raids: null, mvp: null, honours: [] });
  });
});

describe('pictures', () => {
  it('show the missed attacks of the month only when there are none, as a boast', async () => {
    const wars = { total: 10, victories: 8, draws: 1, defeats: 1, stars: 400, averageStars: 40, averageDestruction: 95, threeStarRate: 70, attacksUsed: 196, attacksMissed: 4 };
    const month = { kind: 'month', clanTag: MAIN, clanName: 'Crociata Nera', month: '2026-10', wars, raids: null, mvp: null, honours: [] } as unknown as AnnouncementData;
    // Tiles of figures (rounded 14).
    const tiles = async (data: AnnouncementData) => ((await announcementSvgs(data))[0]!.match(/rx="14"/g) ?? []).length;
    expect(await tiles(month)).toBe(4);
    expect(await tiles({ ...month, wars: { ...wars, attacksMissed: 0 } } as AnnouncementData)).toBe(5);
  });
});

describe('CWL line-ups', () => {
  beforeEach(() => {
    process.env.APP_URL = 'https://crociatanera.it';
    resetEnvCache();
  });
  const RED = '#2JU8RPR2G';
  const row = (i: number, status: string, clanTag = MAIN) => ({ name: `Player ${i}`, townHallLevel: 17 - (i % 2), clanTag, status });
  const rows = [
    row(1, 'starter', RED),
    ...Array.from({ length: 14 }, (_, i) => row(i + 2, 'starter')),
    row(16, 'excluded'),
    ...Array.from({ length: 3 }, (_, i) => row(i + 17, 'reserve')),
    row(20, 'bench'),
    row(21, 'ineligible'),
  ];

  it('take the starters and the reserves of the selection, in order', () => {
    const data = buildLineupData(MAIN, '2026-12', rows);
    expect(data).toMatchObject({ kind: 'lineup', clanTag: MAIN, clanName: 'Crociata Nera', season: '2026-12' });
    expect(data.starters).toHaveLength(15);
    expect(data.starters[0]).toEqual({ name: 'Player 1', townHallLevel: 16, clanTag: RED });
    expect(data.reserves.map((p) => p.name)).toEqual(['Player 17', 'Player 18', 'Player 19']);
  });

  it('names the alliance as the site does', async () => {
    await SiteIdentityModel.create({ name: 'Crociata Nera', shortName: 'Crociata', texts: { 'it-IT': { 'site.allianceOf': 'della Crociata' } } });
    await getSiteIdentity();
    const data = buildLineupData(MAIN, '2026-12', rows);
    expect(generatedCaption(data)).toContain('in un altro clan della Crociata, si sposti');
    // Not rewritten in English: the words of the translation files.
    expect(generatedCaption(data, 'en-US')).toContain('in another clan of the alliance: move');
  });

  it('list the players in the caption, with the clan of who is in another one', () => {
    const data = buildLineupData(MAIN, '2026-12', rows);
    const caption = generatedCaption(data);
    expect(caption).toContain('🛡️ **Crociata Nera · Formazione CWL di Dicembre 2026**');
    expect(caption).toContain('1. **Player 1** (TH16 · Crociata Rossa)');
    expect(caption).toContain('2. **Player 2** (TH17)');
    expect(caption).toContain('16. **Player 17**');
    expect(caption).toContain("Chi, tra i titolari e le riserve si trova in un altro clan dell'alleanza, si sposti in tempo per la lega.");
    expect(caption).toContain('Gli altri che vogliono partecipare alla CWL si spostino in Crociata Rossa.');
    expect(caption).toContain('Seguite la CWL su crociatanera.it');
    expect(caption.split('\n').at(-1)).toBe('#FormazioneCWL #CrociataNera');
    expect(captionLength(caption)).toBeLessThanOrEqual(1024);
    expect(generatedCaption(data, 'en-US')).toContain('CWL line-up for December 2026');
    expect(generatedCaption(data, 'es-ES')).toContain('#AlineacionCWL');
    // Everyone in the clan of the CWL: no word about moving, the others still go to Crociata Rossa.
    const home = generatedCaption(buildLineupData(MAIN, '2026-12', rows.slice(1)));
    expect(home).not.toContain('tra i titolari e le riserve');
    expect(home).toContain('si spostino in Crociata Rossa');
    // The overflow clan's own line-up does not send the others to itself.
    expect(generatedCaption(buildLineupData(RED, '2026-12', rows))).not.toContain('si spostino in Crociata Rossa');
  });

  it('send the others to the clan with the `cwlOverflow` role, and nowhere without one', async () => {
    await ClanModel.updateOne({ tag: RED }, { $set: { roles: [] } });
    await ClanModel.updateOne({ tag: GOLD }, { $set: { roles: ['cwlOverflow'] } });
    await reloadClanRegistry();
    expect(generatedCaption(buildLineupData(MAIN, '2026-12', rows))).toContain("si spostino in Crociata d'Oro");
    await ClanModel.updateOne({ tag: GOLD }, { $set: { roles: [] } });
    await reloadClanRegistry();
    const caption = generatedCaption(buildLineupData(MAIN, '2026-12', rows));
    expect(caption).not.toContain('Gli altri che vogliono partecipare');
    expect(caption).toContain('Seguite la CWL su crociatanera.it');
  });

  it('list five reserves at most, and say how many more the site has', async () => {
    const big = [
      ...Array.from({ length: 30 }, (_, i) => row(i + 1, 'starter')),
      ...Array.from({ length: 20 }, (_, i) => row(i + 31, 'reserve')),
    ];
    const data = buildLineupData(MAIN, '2026-12', big);
    expect(data.reserves.map((p) => p.name)).toEqual(['Player 31', 'Player 32', 'Player 33', 'Player 34', 'Player 35']);
    expect(data.moreReserves).toBe(15);
    const caption = generatedCaption(data);
    expect(caption).toContain('35. **Player 35**');
    expect(caption).not.toContain('Player 36');
    expect(caption).toContain('…e altre 15 riserve: l’elenco completo è su crociatanera.it.');
    // 15 starters and 20 reserves fit in Telegram's caption.
    const fifteen = [...Array.from({ length: 15 }, (_, i) => row(i + 1, 'starter')), ...Array.from({ length: 20 }, (_, i) => row(i + 16, 'reserve'))];
    expect(captionLength(generatedCaption(buildLineupData(MAIN, '2026-12', fifteen)))).toBeLessThanOrEqual(1024);
    expect(generatedCaption({ ...data, moreReserves: 1 }, 'en-US')).toContain('…and one more reserve');
    const svgs = (await announcementSvgs(data)).join('');
    expect(svgs.match(/rx="12"/g)).toHaveLength(35);
    // Without reserves, or as many as listed: no word about more.
    expect(buildLineupData(MAIN, '2026-12', rows).moreReserves).toBe(0);
    expect(generatedCaption(buildLineupData(MAIN, '2026-12', rows))).not.toContain('elenco completo');
  });

  it('fit 30 starters in the caption: without town halls, then the names on one line', () => {
    const long = (i: number, status: string, clanTag = MAIN) => ({ ...row(i, status, clanTag), name: `Guerriero n.${String(i).padStart(3, '0')}` });
    const lineup = (others: number, reserves: number) => [
      ...Array.from({ length: 30 }, (_, i) => long(i + 1, 'starter', i < others ? RED : MAIN)),
      ...Array.from({ length: reserves }, (_, i) => long(i + 31, 'reserve')),
    ];
    const ends = (caption: string) => {
      expect(captionLength(caption)).toBeLessThanOrEqual(1024);
      expect(caption).toContain('Seguite la CWL su crociatanera.it');
      expect(caption.split('\n').at(-1)).toBe('#FormazioneCWL #CrociataNera');
    };
    // 30 short names: one line each, without the town hall.
    const short = generatedCaption(buildLineupData(MAIN, '2026-12', [...Array.from({ length: 30 }, (_, i) => row(i + 1, 'starter')), ...Array.from({ length: 5 }, (_, i) => row(i + 31, 'reserve'))]));
    ends(short);
    expect(short).toContain('30. **Player 30**\n');
    expect(short).not.toContain('(TH');
    // Names as long as the game allows (15), a few in another clan: on one line per part, each other clan named once.
    const inline = generatedCaption(buildLineupData(MAIN, '2026-12', lineup(3, 20)));
    ends(inline);
    expect(inline).toContain('Guerriero n.004, Guerriero n.005');
    expect(inline).toContain(' · Crociata Rossa: Guerriero n.001, Guerriero n.002, Guerriero n.003');
    expect(inline).toContain('Guerriero n.031, Guerriero n.032');
    expect(inline).not.toContain('Ecco chi scende in campo');
    expect(inline).toContain('si sposti in tempo per la lega');
    // Names as long as most: the intro and the line about the reserves left out stay.
    const fewer = generatedCaption(buildLineupData(MAIN, '2026-12', [...Array.from({ length: 30 }, (_, i) => row(i + 1, 'starter')), ...Array.from({ length: 6 }, (_, i) => row(i + 31, 'reserve'))]));
    ends(fewer);
    expect(fewer).toContain('Ecco chi scende in campo');
    expect(fewer).toContain('…e un’altra riserva');
    // 15 starters still get the full list.
    expect(generatedCaption(buildLineupData(MAIN, '2026-12', rows))).toContain('2. **Player 2** (TH17)');
  });

  it('draw one page with every starter and reserve', async () => {
    const data = buildLineupData(MAIN, '2026-12', rows);
    const svgs = await announcementSvgs(data);
    expect(svgs).toHaveLength(1);
    // A rounded box per player (rx 12).
    expect(svgs[0]!.match(/rx="12"/g)).toHaveLength(18);
    const [jpeg] = await renderAnnouncementImages(data);
    expect((await sharp(jpeg!).metadata()).format).toBe('jpeg');
    expect(await announcementSvgs(buildLineupData(MAIN, '2026-12', []))).toHaveLength(1);
  });
});

describe('drafts of the wars and Raid Weekends', () => {
  const member = (name: string, attacks: [number, number, number?][]) => ({
    tag: `#${name.toUpperCase()}`,
    name,
    townhallLevel: 17,
    mapPosition: 1,
    attacks: attacks.map(([stars, destructionPercentage, duration], order) => ({
      attackerTag: '#X',
      defenderTag: '#Y',
      stars,
      destructionPercentage,
      order,
      duration: duration ?? null,
    })),
  });

  async function war(endTime: Date, overrides: Record<string, unknown> = {}) {
    const key = `${endTime.toISOString().replace(/[-:]/g, '').slice(0, 15)}-OPP`;
    await WarModel.create({
      warKey: key,
      clanTag: MAIN,
      state: 'warEnded',
      stateRank: 2,
      teamSize: 5,
      attacksPerMember: 2,
      preparationStartTime: new Date(endTime.getTime() - 48 * 3600_000),
      startTime: new Date(endTime.getTime() - 24 * 3600_000),
      endTime,
      result: 'win',
      clan: {
        tag: MAIN,
        name: 'Crociata Nera',
        clanLevel: 20,
        attacks: 9,
        stars: 14,
        destructionPercentage: 97.66,
        members: [
          // Anna and Elio both take every star at 100%: Elio is faster. Fabio's times are unknown.
          member('Anna', [[3, 100, 150], [3, 100, 140]]),
          member('Elio', [[3, 100, 120], [3, 100, 130]]),
          member('Fabio', [[3, 100], [3, 100]]),
          member('Bruno', [[3, 100], [2, 80]]),
          member('Dario', []),
        ],
      },
      opponent: { tag: '#OPP', name: 'Les Gaulois ⚔️', clanLevel: 15, badgeUrl: 'https://example.com/badge.png', stars: 11, destructionPercentage: 85.2 },
      lastSyncedAt: endTime,
      ...overrides,
    });
    return key;
  }

  it('prepares a draft for each war ended after they were first looked for, with its result and best attackers', async () => {
    await war(new Date('2026-10-30T20:00:00Z'));
    await syncAnnouncementDrafts(T0);
    expect(await AnnouncementModel.countDocuments({ kind: 'war' })).toBe(0);

    const key = await war(new Date('2026-11-20T20:00:00Z'));
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([`war:${key}@${MAIN}`]);
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([]);
    const draft = await AnnouncementModel.findOne({ kind: 'war' }).lean();
    expect(draft!.subject).toBe(key);
    const data = draft!.data as WarData;
    expect(data).toMatchObject({
      result: 'win',
      teamSize: 5,
      clan: { stars: 14, destruction: 97.66, attacks: 9 },
      opponent: { name: 'Les Gaulois ⚔️', tag: '#OPP', stars: 11 },
    });
    // Average time per attack, told in the post (unknown for Fabio).
    expect(data.bestAttackers).toEqual([
      { name: 'Elio', stars: 6, destruction: 100, attacks: 2, averageTime: 125 },
      { name: 'Anna', stars: 6, destruction: 100, attacks: 2, averageTime: 145 },
      { name: 'Fabio', stars: 6, destruction: 100, attacks: 2, averageTime: null },
    ]);

    // Corrected by the war log while still a draft: the figures follow.
    await WarModel.updateOne({ warKey: key }, { $set: { 'clan.stars': 15 } });
    expect((await syncAnnouncementDrafts(LATER)).updated).toEqual([`war:${key}@${MAIN}`]);

    const caption = generatedCaption(data);
    expect(caption).toContain('🏆 **Vittoria contro Les Gaulois ⚔️!**');
    expect(caption).toContain('⭐ 14 stelle a 11 · 97,7% a 85,2%');
    expect(caption).toContain('🎯 Attacchi: 9 su 10');
    expect(caption).toContain('👑 Migliori in attacco (a parità, il più veloce)');
    expect(caption).toContain('🥇 **Elio** 6⭐ 100% ⏱️ 2:05 ad attacco');
    expect(caption).toContain('🥉 **Fabio** 6⭐ 100%\n');
    expect(caption.split('\n').at(-1)).toBe('#Guerra #CrociataNera');
    expect(generatedCaption({ ...data, result: 'lose' }, 'en-US')).toContain('⚔️ **Defeat against Les Gaulois ⚔️**');

    // Badges are read from the game's servers only: the opponent's (another host) is left out.
    const png = await sharp({ create: { width: 8, height: 8, channels: 4, background: '#ffffff' } }).png().toBuffer();
    const fetch = vi.fn(async () => new Response(new Uint8Array(png)));
    vi.stubGlobal('fetch', fetch);
    const own = 'https://api-assets.clashofclans.com/badges/512/own.png';
    const [image] = await renderAnnouncementImages({ ...data, clan: { ...data.clan, badgeUrl: own } });
    expect((await sharp(image!).metadata()).format).toBe('jpeg');
    expect(fetch.mock.calls.map((call) => String((call as unknown[])[0]))).toEqual([own]);
  }, 30_000);

  it('prepares a Raid Weekend once its commendations are awarded, with totals, medals and best raiders', async () => {
    await syncAnnouncementDrafts(T0);
    const startTime = new Date('2026-11-13T07:00:00Z');
    await RaidSeasonModel.create({
      clanTag: MAIN,
      startTime,
      endTime: new Date('2026-11-16T07:00:00Z'),
      state: 'ended',
      season: {
        capitalTotalLoot: 812345,
        totalAttacks: 280,
        enemyDistrictsDestroyed: 41,
        // The API's count (5) is not what the site shows: capitals with every district fallen (2).
        raidsCompleted: 5,
        attackLog: [
          { districtCount: 9, districtsDestroyed: 9 },
          { districtCount: 8, districtsDestroyed: 8 },
          { districtCount: 9, districtsDestroyed: 7 },
        ],
        offensiveReward: 1460,
        defensiveReward: 380,
        members: [
          { tag: '#A', name: 'Anna', attacks: 6, capitalResourcesLooted: 30000 },
          { tag: '#B', name: 'Bruno', attacks: 5, capitalResourcesLooted: 42000 },
          { tag: '#C', name: 'Carla', attacks: 6, capitalResourcesLooted: 28000 },
          { tag: '#D', name: 'Dario', attacks: 2, capitalResourcesLooted: 9000 },
        ],
      },
      hasMembers: true,
      lastSyncedAt: LATER,
    });
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([]);
    await closePeriod('raid:2026-11-13T07:00:00.000Z', LATER, [{ tag: '#B', name: 'Bruno', type: 'capitalRaider', tier: 'gold' }]);
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([`raid:2026-11-13T07:00:00.000Z@${MAIN}`]);

    const draft = await AnnouncementModel.findOne({ kind: 'raid' }).lean();
    expect(draft!.subject).toBe('2026-11-13T07:00:00.000Z');
    const data = draft!.data as RaidData;
    expect(data).toMatchObject({ capitalGold: 812345, attacks: 280, districts: 41, raids: 2, offensiveReward: 1460, defensiveReward: 380, participants: 4 });
    expect(data.topLooters.map((p) => p.name)).toEqual(['Bruno', 'Anna', 'Carla']);
    expect(data.honours).toHaveLength(1);

    const caption = generatedCaption(data);
    expect(caption).toContain('🏰 **Crociata Nera · Raid Weekend**\nWeekend del 13 novembre 2026');
    expect(caption).toContain('💰 812.345 di oro della capitale in 280 attacchi');
    // 6 attacks × 1460 + 380, as the Raid Weekend page counts them.
    expect(caption).toContain('🏅 9.140 medaglie raid a testa');
    expect(caption).toContain('🥇 **Bruno**: 42.000');
    expect(caption.split('\n').at(-1)).toBe('#RaidWeekend #CrociataNera');
    // Summary and roll of honour.
    expect(await renderAnnouncementImages(data)).toHaveLength(2);
  }, 30_000);

  it('lead to the war and to the Raid Weekend on the site', () => {
    process.env.APP_URL = 'https://crociatanera.it';
    resetEnvCache();
    const base = { clanTag: MAIN, clanName: 'Crociata Nera' };
    expect(announcementLink({ ...base, kind: 'war', warKey: '20261119T213344-JPLL8YGG' } as AnnouncementData)).toBe(
      'https://crociatanera.it/wars/20261119T213344-JPLL8YGG?clan=black',
    );
    expect(announcementLink({ ...base, kind: 'raid', startTime: '2026-11-13T07:00:00.000Z' } as AnnouncementData)).toBe(
      'https://crociatanera.it/raids?weekend=2026-11-13T07%3A00%3A00.000Z&clan=black',
    );
  });
});

describe('drafts of the clan levels', () => {
  /** The clan level as the records sync saves it. */
  const level = (clanTag: string, value: number) =>
    ClanRecordsModel.updateOne({ clanTag }, { $set: { clanLevel: { value, achievedAt: LATER } } }, { upsert: true, strict: false });

  /** A war of the clan started at `start`, with the clan's level then. */
  const warAt = (clanTag: string, start: Date, clanLevel: number) =>
    WarModel.create({
      warKey: `${start.toISOString()}-${clanTag}`,
      clanTag,
      state: 'warEnded',
      stateRank: 2,
      teamSize: 5,
      attacksPerMember: 2,
      preparationStartTime: start,
      startTime: new Date(start.getTime() + 24 * 3600_000),
      endTime: new Date(start.getTime() + 48 * 3600_000),
      result: 'win',
      clan: { tag: clanTag, name: 'Us', clanLevel, stars: 10, destructionPercentage: 90 },
      opponent: { tag: '#OPP', name: 'Them', clanLevel: 10, stars: 5, destructionPercentage: 50 },
      lastSyncedAt: start,
    });

  it('takes the level first read as the starting point, then follows a clan rising in one draft', async () => {
    await level(RED, 10);
    await syncAnnouncementDrafts(T0);
    expect(await AnnouncementModel.countDocuments({ kind: 'clanLevel' })).toBe(0);

    await level(RED, 11);
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([`clanLevel:11@${RED}`]);
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([]);
    await level(RED, 12);
    expect((await syncAnnouncementDrafts(LATER)).updated).toEqual([`clanLevel:12@${RED}`]);
    const drafts = await AnnouncementModel.find({ kind: 'clanLevel' }).lean();
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({ subject: 'clanLevel', data: { clanName: 'Crociata Rossa', level: 12, badgeUrl: null } });

    // The badge read after the draft was prepared gets in it.
    await ClanRecordsModel.updateOne({ clanTag: RED }, { $set: { badgeUrl: 'https://api-assets.clashofclans.com/badges/512/red.png' } });
    expect((await syncAnnouncementDrafts(LATER)).updated).toEqual([`clanLevel:12@${RED}`]);
    expect((await AnnouncementModel.findOne({ kind: 'clanLevel' }).lean())!.data).toEqual({
      kind: 'clanLevel',
      clanTag: RED,
      clanName: 'Crociata Rossa',
      level: 12,
      badgeUrl: 'https://api-assets.clashofclans.com/badges/512/red.png',
    });
  });

  it('announces a level reached in the last days before the level was first looked for', async () => {
    await warAt(MAIN, new Date(LATER.getTime() - 5 * 24 * 3600_000), 16);
    await warAt(MAIN, new Date(LATER.getTime() - 20 * 24 * 3600_000), 15);
    await level(MAIN, 17);
    await ClanRecordsModel.updateOne({ clanTag: MAIN }, { $set: { badgeUrl: 'https://api-assets.clashofclans.com/badges/512/nera.png' } });
    await level(GOLD, 5);
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([`clanLevel:17@${MAIN}`]);
    expect((await AnnouncementModel.findOne({ kind: 'clanLevel' }).lean())!.data).toMatchObject({ level: 17, badgeUrl: 'https://api-assets.clashofclans.com/badges/512/nera.png' });
  });

  it('a level published or discarded is the new starting point', async () => {
    const admin = await adminToken();
    await level(GOLD, 5);
    await syncAnnouncementDrafts(T0);
    await level(GOLD, 6);
    await syncAnnouncementDrafts(LATER);
    const draft = await AnnouncementModel.findOne({ kind: 'clanLevel' }).lean();
    expect((await call(discard, { token: admin, params: { id: draft!._id.toString() } })).status).toBe(200);
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([]);

    await level(GOLD, 7);
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([`clanLevel:7@${GOLD}`]);
  });

  it('levels reached while the kind is off are not announced later', async () => {
    await level(RED, 10);
    await syncAnnouncementDrafts(T0);
    await updateAnnouncementSettings([{ kind: 'clanLevel', enabled: false }], 'admin', T0);
    await level(RED, 11);
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([]);
    await updateAnnouncementSettings([{ kind: 'clanLevel', enabled: true }], 'admin', LATER);
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([]);
    await level(RED, 12);
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([`clanLevel:12@${RED}`]);
  });

  it('has a caption ending with its hashtags in every language, and a picture', async () => {
    const data = { kind: 'clanLevel', clanTag: MAIN, clanName: 'Crociata Nera', level: 17, badgeUrl: null } as AnnouncementData;
    expect(generatedCaption(data, 'it-IT')).toContain('Crociata Nera sale al livello 17!');
    expect(generatedCaption(data, 'it-IT').split('\n').at(-1)).toBe('#LivelloClan #CrociataNera');
    expect(generatedCaption(data, 'en-US').split('\n').at(-1)).toBe('#ClanLevel #CrociataNera');
    expect(generatedCaption(data, 'es-ES').split('\n').at(-1)).toBe('#NivelDelClan #CrociataNera');
    const [jpeg] = await renderAnnouncementImages(data);
    expect((await sharp(jpeg!).metadata()).width).toBe(1080);
  });
});

describe('kinds turned off', () => {
  const OFF_AT = new Date('2026-11-10T00:00:00Z');
  const ON_AT = new Date('2026-11-20T00:00:00Z');

  it('can be read and changed by administrators only, every kind on by default', async () => {
    const member = await memberToken();
    expect((await call(getSettings, { token: member })).status).toBe(403);
    expect((await call(putSettings, { method: 'PUT', token: member, body: { kinds: [] } })).status).toBe(403);

    const admin = await adminToken();
    const initial = await call(getSettings, { token: admin });
    expect(initial.status).toBe(200);
    expect(initial.body.result.kinds).toHaveLength(10);
    expect(initial.body.result.kinds.every((k: { enabled: boolean }) => k.enabled)).toBe(true);

    const changed = await call(putSettings, { method: 'PUT', token: admin, body: { kinds: [{ kind: 'war', enabled: false }] } });
    expect(changed.status).toBe(200);
    expect(changed.body.messages.map((m) => m.key)).toEqual(['SUCCESS.ANNOUNCEMENT_SETTINGS_UPDATED']);
    expect(changed.body.result.kinds).toContainEqual({ kind: 'war', enabled: false, autoPublish: [MAIN, RED, GOLD].map((clanTag) => ({ clanTag, language: null })) });
    expect((await call(getSettings, { token: admin })).body.result.kinds).toContainEqual({ kind: 'war', enabled: false, autoPublish: [MAIN, RED, GOLD].map((clanTag) => ({ clanTag, language: null })) });
    // The others stay as they are.
    expect(changed.body.result.kinds.filter((k: { enabled: boolean }) => !k.enabled)).toHaveLength(1);

    const invalid = await call(putSettings, { method: 'PUT', token: admin, body: { kinds: [{ kind: 'nope', enabled: true }] } });
    expect(invalid.status).toBe(400);
  });

  it('prepares no drafts of a kind turned off, nor later the periods closed while it was off', async () => {
    await syncAnnouncementDrafts(T0);
    await updateAnnouncementSettings([{ kind: 'month', enabled: false }], 'admin', OFF_AT);
    await closePeriod('month:2026-10', new Date('2026-11-15T00:00:00Z'));
    await closePeriod('cwl:2026-11', new Date('2026-11-15T00:00:00Z'));
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([`cwl:2026-11@${MAIN}`]);

    await updateAnnouncementSettings([{ kind: 'month', enabled: true }], 'admin', ON_AT);
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([]);
    await closePeriod('month:2026-11', LATER);
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([`month:2026-11@${MAIN}`]);
  });

  it('records beaten while off become the starting point', async () => {
    await records(MAIN);
    await syncAnnouncementDrafts(T0);
    await updateAnnouncementSettings([{ kind: 'record', enabled: false }], 'admin', OFF_AT);
    await records(MAIN, { warWinStreak: 51 });
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([]);

    await updateAnnouncementSettings([{ kind: 'record', enabled: true }], 'admin', ON_AT);
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([]);
    await records(MAIN, { warWinStreak: 52 });
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([`record:warWinStreak:52@${MAIN}`]);
    expect((await AnnouncementModel.findOne({ kind: 'record' }).lean())!.data).toMatchObject({ value: 52, previous: 51 });
  });

  it('promotions while off are not announced, but the best league follows the player', async () => {
    const promote = (id: number) =>
      PlayerModel.updateOne(
        { tag: '#A' },
        { $set: { tag: '#A', name: 'Anna', inClan: true, clanTag: MAIN, league: { id, name: `League ${id}` } } },
        { upsert: true },
      );
    await promote(105000031);
    await syncAnnouncementDrafts(T0);
    await updateAnnouncementSettings([{ kind: 'promotion', enabled: false }], 'admin', OFF_AT);
    await promote(105000032);
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([]);
    expect((await PlayerLeagueBestModel.findOne({ playerTag: '#A' }).lean())!.leagueId).toBe(105000032);

    await updateAnnouncementSettings([{ kind: 'promotion', enabled: true }], 'admin', ON_AT);
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([]);
  });
});

describe('kinds that publish by themselves', () => {
  const monthKey = (clanTag: string, month = '2026-11') => `month:${month}@${clanTag}`;
  const monthOf = (clanTag: string, month = '2026-11') => `month:${month}${clanTag === MAIN ? '' : `@${clanTag}`}`;

  /** Sets the automatic publication of the months of a clan, as an administrator. */
  const setAuto = (token: string, clanTag: string, language: string | null) =>
    call(putSettings, { method: 'PUT', token, body: { kinds: [{ kind: 'month', enabled: true, autoPublish: [{ clanTag, language }] }] } });
  const autoOf = (res: Awaited<ReturnType<typeof call<any>>>, kind = 'month') =>
    res.body.result.kinds.find((k: { kind: string }) => k.kind === kind).autoPublish;
  const soon = () => new Date(Date.now() + AUTO_PUBLISH_DELAY_MS + 1000);
  const saved = (key: string) => AnnouncementModel.findOne({ key }).lean();

  it('publishes the new drafts of the kind after the delay, only for the clans turned on, in their language', async () => {
    const telegram = mockTelegramApi();
    await TelegramChatModel.create({ chatId: ANNOUNCEMENTS_CHANNEL, title: 'News', type: 'channel', botStatus: 'administrator', canPost: true, purpose: 'announcements' });
    const admin = await adminToken();
    await syncAnnouncementDrafts(T0);
    expect((await setAuto(admin, RED, 'es-ES')).status).toBe(200);
    expect(autoOf(await call(getSettings, { token: admin }))).toEqual([
      { clanTag: MAIN, language: null },
      { clanTag: RED, language: 'es-ES' },
      { clanTag: GOLD, language: null },
    ]);
    // A setting of the site: it outlives whoever turned it on.
    await UserModel.updateMany({}, { $set: { roles: [UserRole.USER] } });

    await closePeriod(monthOf(MAIN), LATER);
    await closePeriod(monthOf(RED), LATER);
    await closePeriod(`cwl:2026-11@${RED}`, LATER);
    await syncAnnouncementDrafts(LATER);
    expect(await publishDueAnnouncements()).toEqual([]);
    expect(await publishDueAnnouncements(soon())).toHaveLength(1);

    expect(await saved(monthKey(RED))).toMatchObject({ state: 'published', language: 'es-ES', schedule: null });
    // The other clans and the other kinds still wait for an administrator.
    expect(await saved(monthKey(MAIN))).toMatchObject({ state: 'draft', schedule: null });
    expect(await saved(`cwl:2026-11@${RED}`)).toMatchObject({ state: 'draft', schedule: null });
    expect(telegram.of('sendPhoto').length + telegram.of('sendMediaGroup').length).toBe(1);
  });

  it('leaves the drafts already prepared to an administrator', async () => {
    await syncAnnouncementDrafts(T0);
    await closePeriod(monthOf(MAIN), LATER);
    await syncAnnouncementDrafts(LATER);
    await setAuto(await adminToken(), MAIN, 'it-IT');
    await syncAnnouncementDrafts(LATER);
    expect((await saved(monthKey(MAIN)))!.schedule).toBeNull();
  });

  it('turned off for a clan, stops its scheduled drafts: not those set by hand, nor the other clans', async () => {
    const admin = await adminToken();
    await syncAnnouncementDrafts(T0);
    await setAuto(admin, MAIN, 'it-IT');
    await setAuto(admin, RED, 'it-IT');
    await closePeriod(monthOf(MAIN, '2026-10'), LATER);
    await closePeriod(monthOf(MAIN), LATER);
    await closePeriod(monthOf(RED), LATER);
    await syncAnnouncementDrafts(LATER);
    const byHand = { at: soon(), language: 'it-IT', by: 'x' };
    await AnnouncementModel.updateOne({ key: monthKey(MAIN, '2026-10') }, { $set: { schedule: byHand } });

    const off = await setAuto(admin, MAIN, null);
    expect(autoOf(off)).toContainEqual({ clanTag: MAIN, language: null });
    expect(autoOf(off)).toContainEqual({ clanTag: RED, language: 'it-IT' });
    expect((await saved(monthKey(MAIN)))!.schedule).toBeNull();
    expect((await saved(monthKey(MAIN, '2026-10')))!.schedule).toMatchObject(byHand);
    expect((await saved(monthKey(RED)))!.schedule).toMatchObject({ automatic: true });
  });

  it('does not move the start of a kind: what closed just before is still announced', async () => {
    await syncAnnouncementDrafts(T0);
    await closePeriod(monthOf(MAIN), LATER);
    await setAuto(await adminToken(), MAIN, 'it-IT');
    expect((await syncAnnouncementDrafts(LATER)).created).toEqual([monthKey(MAIN)]);
  });

  it('offers line-ups only for the clans that have one, and refuses a tag that is not one', async () => {
    const admin = await adminToken();
    const lineups = autoOf(await call(getSettings, { token: admin }), 'lineup') as { clanTag: string }[];
    expect(lineups.map((c) => c.clanTag)).toEqual([MAIN, RED]);
    expect((await setAuto(admin, 'by.x', 'it-IT')).status).toBe(400);
  });
});

describe('administration', () => {
  async function draft(honours = 1) {
    await syncAnnouncementDrafts(T0);
    const awards = Array.from({ length: honours }, (_, i) => ({ tag: `#P${i}`, name: `Player ${i}`, type: i % 2 ? 'present' : 'tireless', tier: ['gold', 'silver', 'bronze'][i % 3]! }));
    await closePeriod('month:2026-11', LATER, awards);
    await syncAnnouncementDrafts(LATER);
    return (await AnnouncementModel.findOne({ key: `month:2026-11@${MAIN}` }))!._id.toString();
  }

  /** The draft of {@link draft}, copied for the other clans of the alliance: three drafts. */
  async function drafts() {
    const id = await draft();
    const main = (await AnnouncementModel.findById(id).lean())!;
    for (const [clanTag, clanName] of [[RED, 'Crociata Rossa'], [GOLD, "Crociata d'Oro"]] as const) {
      await AnnouncementModel.create({
        key: `month:2026-11@${clanTag}`,
        kind: main.kind,
        clanTag,
        subject: main.subject,
        data: { ...(main.data as object), clanTag, clanName },
      });
    }
    return (await AnnouncementModel.find({ state: 'draft' }).sort({ _id: 1 })).map((d) => d._id.toString());
  }

  async function announcementsChannel(canPost = true) {
    await TelegramChatModel.create({
      chatId: ANNOUNCEMENTS_CHANNEL,
      title: 'Annunci',
      username: 'crociata_annunci',
      type: 'channel',
      botStatus: 'administrator',
      canPost,
      purpose: 'announcements',
    });
  }

  it('is for administrators only', async () => {
    expect((await call(listAnnouncements, { token: await memberToken() })).status).toBe(403);
  });

  it('lists the drafts as light rows, and gives a whole one with its caption and pictures', async () => {
    const id = await draft();
    const admin = await adminToken();
    const res = await call(listAnnouncements, { token: admin });
    expect(res.status).toBe(200);
    expect(res.body.result).toMatchObject({ total: 1, page: 1, limit: null, summary: { drafts: 1, clans: [{ tag: MAIN, name: 'Crociata Nera' }] } });
    expect(res.body.result.items).toEqual([
      { id, kind: 'month', state: 'draft', clanTag: MAIN, clanName: 'Crociata Nera', subject: '2026-11', value: null, leagueName: null, playerName: null, opponentName: null, warResult: null, createdAt: expect.any(String), captionEdited: false, failed: false, interrupted: false, scheduledAt: null },
    ]);

    const one = await call(getAnnouncement, { token: admin, params: { id } });
    expect(one.status).toBe(200);
    expect(one.body.result).toMatchObject({ id, pages: 2, captionEdited: false });
    expect(one.body.result.caption).toContain('**Crociata Nera · Novembre 2026**');
    expect((await call(getAnnouncement, { token: admin, params: { id: 'nope' } })).status).toBe(404);
  });

  it('filters, sorts and pages the drafts', async () => {
    const id = await draft();
    const admin = await adminToken();
    const path = (query: string) => `/api/v1/admin/announcements${query}`;
    expect((await call(listAnnouncements, { token: admin, path: path('?kind=war') })).body.result.total).toBe(0);
    expect((await call(listAnnouncements, { token: admin, path: path('?title=nera&limit=1&page=1') })).body.result.items[0].id).toBe(id);
    await AnnouncementModel.updateOne({ _id: id }, { $set: { error: 'Bad Request' } });
    const attention = await call(listAnnouncements, { token: admin, path: path('?attention=true') });
    expect(attention.body.result.items).toEqual([expect.objectContaining({ id, failed: true })]);
    expect((await call(listAnnouncements, { token: admin, path: path('?sort=nope') })).status).toBe(400);
  });

  it('changes the caption of a draft, and goes back to the generated one', async () => {
    const id = await draft();
    const admin = await adminToken();
    const edited = await call(updateAnnouncement, { method: 'PATCH', token: admin, params: { id }, body: { caption: '  **Bravi tutti!**  ' } });
    expect(edited.status).toBe(200);
    expect(edited.body.result).toMatchObject({ caption: '**Bravi tutti!**', captionEdited: true });
    const tooLong = await call(updateAnnouncement, { method: 'PATCH', token: admin, params: { id }, body: { caption: 'x'.repeat(1025) } });
    expect(tooLong.status).toBe(400);
    expect(tooLong.body.messages.map((m) => m.key)).toContain('ERROR.CAPTION_IS_TOO_LONG');
    const reset = await call(updateAnnouncement, { method: 'PATCH', token: admin, params: { id }, body: { caption: null } });
    expect(reset.body.result.captionEdited).toBe(false);
    const missing = await call(updateAnnouncement, { method: 'PATCH', token: admin, params: { id: 'nope' }, body: { caption: null } });
    expect(missing.status).toBe(404);
  });

  it('draws the pictures as JPEG', async () => {
    const id = await draft();
    const token = await adminToken();
    const request = (page: string) =>
      getImage(new Request('http://localhost:3001/api/v1/test', { headers: { authorization: `Bearer ${token}`, 'x-forwarded-for': '10.0.0.1' } }), {
        params: Promise.resolve({ id, page }),
      });
    const response = await request('1');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/jpeg');
    const meta = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
    expect(meta).toMatchObject({ format: 'jpeg', width: 1080, height: 1350 });
    expect((await request('3')).status).toBe(404);
  }, 30_000);

  it('refuses to publish without an announcements channel the bot can post in', async () => {
    const id = await draft();
    await announcementsChannel(false);
    const res = await call(publish, { token: await adminToken(), params: { id } });
    expect(res.status).toBe(409);
    expect(res.body.messages[0]!.key).toBe('ERROR.TELEGRAM_NO_ANNOUNCEMENTS_CHAT');
  });

  it('publishes an album with the caption in HTML, once (no button: Telegram allows none on albums)', async () => {
    process.env.APP_URL = 'https://crociatanera.it';
    resetEnvCache();
    const telegram = mockTelegramApi({ sendMediaGroup: () => ({ result: [{ message_id: 41 }, { message_id: 42 }] }) });
    const id = await draft();
    await announcementsChannel();
    const admin = await adminToken();
    await call(updateAnnouncement, { method: 'PATCH', token: admin, params: { id }, body: { caption: '**Ottobre** <ok>' } });

    const res = await call(publish, { token: admin, params: { id } });
    expect(res.status).toBe(200);
    expect(res.body.result).toMatchObject({ state: 'published', postUrl: 'https://t.me/crociata_annunci/41' });
    const [sent] = telegram.of('sendMediaGroup');
    expect(sent!.params['chat_id']).toBe(String(ANNOUNCEMENTS_CHANNEL));
    const media = JSON.parse(sent!.params['media'] as string) as { media: string; caption?: string; parse_mode?: string }[];
    expect(media).toEqual([
      { type: 'photo', media: 'attach://page0', caption: '<b>Ottobre</b> &lt;ok&gt;', parse_mode: 'HTML' },
      { type: 'photo', media: 'attach://page1' },
    ]);
    expect(sent!.params['page1']).toBeInstanceOf(Blob);
    expect(sent!.params['reply_markup']).toBeUndefined();
    expect((await AnnouncementModel.findById(id).lean())!.messageIds).toEqual([41, 42]);

    const again = await call(publish, { token: admin, params: { id } });
    expect(again.status).toBe(409);
    expect(again.body.messages[0]!.key).toBe('ERROR.ANNOUNCEMENT_NOT_DRAFT');
  }, 30_000);

  it('publishes a single picture with sendPhoto and the button to the site, and settles the record', async () => {
    process.env.APP_URL = 'https://crociatanera.it';
    resetEnvCache();
    const telegram = mockTelegramApi();
    await records(MAIN);
    await syncAnnouncementDrafts(T0);
    await records(MAIN, { localRank: 20 });
    await syncAnnouncementDrafts(LATER);
    await announcementsChannel();
    const id = (await AnnouncementModel.findOne({ subject: 'localRank' }))!._id.toString();
    const res = await call(publish, { token: await adminToken(), params: { id } });
    expect(res.status).toBe(200);
    expect(telegram.of('sendPhoto')).toHaveLength(1);
    expect(String(telegram.of('sendPhoto')[0]!.params['caption'])).toContain('<b>20° posto</b>');
    expect(String(telegram.of('sendPhoto')[0]!.params['caption'])).toContain('<a href="https://crociatanera.it/">crociatanera.it</a>');
    expect(JSON.parse(String(telegram.of('sendPhoto')[0]!.params['reply_markup']))).toEqual({
      inline_keyboard: [[{ text: '🌐 Apri sul sito', url: 'https://crociatanera.it/' }]],
    });
    const baseline = await AnnouncementBaselineModel.findOne({ clanTag: MAIN }).lean();
    expect((baseline!.records as Record<string, number>)['localRank']).toBe(20);
  });

  it('keeps the draft with the error when Telegram refuses', async () => {
    mockTelegramApi({ sendMediaGroup: () => ({ error: 400, description: 'Bad Request: too many photos' }) });
    const id = await draft();
    await announcementsChannel();
    const res = await call(publish, { token: await adminToken(), params: { id } });
    expect(res.status).toBe(502);
    const saved = await AnnouncementModel.findById(id).lean();
    expect(saved).toMatchObject({ state: 'draft', error: 'Bad Request: too many photos' });
  }, 30_000);

  it('a publication interrupted goes back to draft, flagged to be checked', async () => {
    const id = await draft();
    await AnnouncementModel.collection.updateOne(
      { _id: new (await import('mongoose')).Types.ObjectId(id) },
      { $set: { state: 'publishing', updatedAt: new Date('2026-12-01T05:00:00Z') } },
    );
    await syncAnnouncementDrafts(new Date('2026-12-01T05:11:00Z'));
    const res = await call(listAnnouncements, { token: await adminToken() });
    expect(res.body.result.items[0]).toMatchObject({ state: 'draft', interrupted: true });
  });

  it('writes the captions in the language asked, and publishes in it; a published one keeps its language', async () => {
    const telegram = mockTelegramApi({ sendMediaGroup: () => ({ result: [{ message_id: 7 }, { message_id: 8 }] }) });
    const id = await draft();
    await announcementsChannel();
    const admin = await adminToken();
    const path = (lang: string) => `/api/v1/admin/announcements/${id}?lang=${lang}`;
    const open = (lang: string) => call(getAnnouncement, { token: admin, params: { id }, path: path(lang) });

    const english = await open('en-US');
    expect(english.body.result).toMatchObject({ language: 'en-US' });
    expect(english.body.result.caption).toContain('**Crociata Nera · November 2026**');
    expect(english.body.result.caption).toContain('Commendations');
    const wrong = await open('fr-FR');
    expect(wrong.status).toBe(400);

    const published = await call(publish, { token: admin, params: { id }, path: `/api/v1/admin/announcements/${id}/publish?lang=es-ES` });
    expect(published.status).toBe(200);
    const media = JSON.parse(telegram.of('sendMediaGroup')[0]!.params['media'] as string) as { caption?: string }[];
    expect(media[0]!.caption).toContain('Noviembre de 2026');
    expect(media[0]!.caption).toContain('Encomios');

    const later = await open('it-IT');
    expect(later.body.result).toMatchObject({ state: 'published', language: 'es-ES' });
    expect(later.body.result.caption).toContain('Noviembre de 2026');
    expect((await call(listAnnouncements, { token: admin })).body.result.total).toBe(0);
    const history = await call(getHistory, { token: admin, path: '/api/v1/admin/announcements/history?state=published' });
    expect(history.body.result.items).toEqual([
      expect.objectContaining({ id, state: 'published', language: 'es-ES', decidedBy: 'boss', postUrl: 'https://t.me/crociata_annunci/7' }),
    ]);
  }, 30_000);

  it('names the leagues in the language asked', () => {
    const data = {
      kind: 'promotion',
      clanTag: MAIN,
      clanName: 'Crociata Nera',
      playerTag: '#P',
      playerName: 'Mik',
      league: { id: 105000035, name: 'Legend League II' },
      previousLeague: null,
    } as PromotionData;
    expect(generatedCaption(data, 'it-IT')).toContain('**Mik** sale in **Lega Leggende II**!');
    expect(generatedCaption(data, 'en-US')).toContain('**Mik** reaches **Legend League II**!');
    expect(generatedCaption(data, 'es-ES')).toContain('¡**Mik** sube a **Liga Leyenda II**!');
  });

  it('discards a draft, which then cannot be published', async () => {
    const id = await draft();
    const admin = await adminToken();
    const res = await call(discard, { token: admin, params: { id } });
    expect(res.status).toBe(200);
    expect(res.body.result.state).toBe('discarded');
    expect((await call(discard, { token: admin, params: { id } })).status).toBe(409);
  });

  it('discards several drafts at once, leaving out those no longer drafts', async () => {
    const ids = await drafts();
    const admin = await adminToken();
    await call(discard, { token: admin, params: { id: ids[0]! } });

    const res = await call(discardMany, { token: admin, body: { ids: [...ids, ids[1], 'nope', '6740a1b2c3d4e5f6a7b8c9d0'] } });
    expect(res.status).toBe(200);
    expect(res.body.result.discarded).toEqual(ids.slice(1));
    expect(res.body.messages).toEqual([{ key: 'SUCCESS.ANNOUNCEMENTS_DISCARDED', params: { n: ids.length - 1 } }]);
    expect(await AnnouncementModel.countDocuments({ state: 'draft' })).toBe(0);

    expect((await call(discardMany, { token: admin, body: { ids: [] } })).status).toBe(400);
    expect((await call(discardMany, { token: await memberToken(), body: { ids } })).status).toBe(403);
  });

  it('lists the history apart from the drafts: filtered, sorted and paged, without pictures', async () => {
    await drafts();
    const admin = await adminToken();
    const all3 = await AnnouncementModel.find({ state: 'draft' }).sort({ _id: 1 });
    const [main] = all3.filter((d) => d.clanTag === MAIN);
    const others = all3.filter((d) => d.clanTag !== MAIN);
    await call(discard, { token: admin, params: { id: main!._id.toString() } });
    for (const doc of others) await AnnouncementModel.updateOne({ _id: doc._id }, { $set: { state: 'discarded', decidedBy: 'gone' } });

    expect((await call(listAnnouncements, { token: admin })).body.result).toMatchObject({ total: 0, summary: { drafts: 0, clans: [] } });

    const path = (query = '') => `/api/v1/admin/announcements/history${query}`;
    const all = await call(getHistory, { token: admin, path: path() });
    expect(all.status).toBe(200);
    expect(all.body.result.total).toBe(3);
    expect(all.body.result.limit).toBeNull();
    expect(all.body.result.summary.clans.map((c: { tag: string }) => c.tag)).toEqual(expect.arrayContaining([MAIN, ...others.map((d) => d.clanTag)]));
    expect(all.body.result.items[0]).toMatchObject({ kind: 'month', state: 'discarded', subject: '2026-11', language: null, postUrl: null });

    const mine = await call(getHistory, { token: admin, path: path(`?clan=${encodeURIComponent(MAIN)}`) });
    expect(mine.body.result.items).toEqual([expect.objectContaining({ id: main!._id.toString(), clanName: 'Crociata Nera', decidedBy: 'boss' })]);
    const byText = await call(getHistory, { token: admin, path: path('?title=nera&decidedBy=boss') });
    expect(byText.body.result.total).toBe(1);
    const unknownAdmin = await call(getHistory, { token: admin, path: path(`?clan=${encodeURIComponent(others[0]!.clanTag)}`) });
    expect(unknownAdmin.body.result.items[0].decidedBy).toBeNull();

    const paged = await call(getHistory, { token: admin, path: path('?limit=1&page=2&sort=clan&order=asc') });
    expect(paged.body.result).toMatchObject({ page: 2, limit: 1, total: 3 });
    expect(paged.body.result.items[0].clanName).toBe('Crociata Nera');
    expect(paged.body.result.items).toHaveLength(1);

    expect((await call(getHistory, { token: admin, path: path('?state=draft') })).status).toBe(400);
    expect((await call(getHistory, { token: await memberToken(), path: path() })).status).toBe(403);
  });
});
