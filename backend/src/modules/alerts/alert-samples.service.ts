import { activeClans, AllianceClan, clanPageParam, primaryClanTag } from '@/lib/coc/alliance-clans';
import { appUrl } from '@/lib/config/app-url';
import { env } from '@/lib/config/env';
import { ApiError, throwException } from '@/lib/http/api-error';
import { MessageKey } from '@/lib/http/message-key';
import { TelegramApiError, telegramApi } from '@/lib/telegram/telegram-client';
import { CwlSeasonModel } from '../cwl/cwl.model';
import { RaidSeasonModel } from '../raids/raid.model';
import { assertConfigured } from '../telegram/telegram-chats.service';
import { TelegramChatModel, TelegramChatPurpose } from '../telegram/telegram-chat.model';
import { War, WarModel } from '../wars/war.model';
import { CocWar, cocWarSchema } from '../wars/wars.schemas';
import {
  AlertContext,
  cwlDayEndText,
  cwlGroupText,
  cwlSeasonEndText,
  cwlStandings,
  raidBoardText,
  raidEndText,
  raidReminderText,
  warBoardText,
  warEndText,
  warPreparationText,
  warReminderText,
} from './alert-messages';
import { alertConfig } from './alert-settings.service';
import { alertTexts } from './alert-texts';
import { RaidMember, RaidView, raidViewSchema } from './alerts.schemas';
import { orient } from './live-alerts.service';

/** Pause between two samples: Telegram allows about 20 messages a minute in a channel. */
let sampleIntervalMs = 1_100;

/** Test helper: no pause between the samples. */
export function setAlertSampleInterval(ms: number): void {
  sampleIntervalMs = ms;
}

const HOUR = 3_600_000;

/**
 * Sends a sample of every kind of live alert to the alerts chat, without sound and headed "🧪 TEST",
 * built from the latest war, CWL season and Raid Weekend saved for the clan (made-up data where none is
 * saved). Development only: in production it does not exist (404). The samples are not recorded, so
 * they never count as alerts already sent. Returns how many went out.
 */
export async function sendAlertSamples(clanTag: string | undefined, now = new Date()): Promise<number> {
  if (env().NODE_ENV === 'production') throwException(404, MessageKey.NOT_FOUND);
  assertConfigured();
  const clan = activeClans().find((c) => c.tag === (clanTag ?? primaryClanTag()));
  if (!clan) throwException(404, MessageKey.CLAN_NOT_FOUND);
  const chat = await TelegramChatModel.findOne({ purpose: TelegramChatPurpose.ALERTS }).select('chatId canPost').lean();
  if (!chat?.canPost) throwException(409, MessageKey.TELEGRAM_NO_ALERTS_CHAT);

  const { language, warReminderHours, raidReminderHours } = await alertConfig();
  const t = alertTexts(language);
  const base = appUrl();
  const ctx = (path: string): AlertContext => ({
    t,
    language,
    clan,
    link: base.startsWith('https://') ? `${base}${path}?clan=${encodeURIComponent(clanPageParam(clan.tag))}` : null,
  });

  const texts = [
    ...(await warSamples(clan, now, warReminderHours, ctx)),
    ...(await cwlSamples(clan, now, warReminderHours, ctx)),
    ...(await raidSamples(clan, now, raidReminderHours, ctx)),
  ];
  let sent = 0;
  try {
    for (const text of texts) {
      if (sent && sampleIntervalMs > 0) await new Promise((resolve) => setTimeout(resolve, sampleIntervalMs));
      await telegramApi('sendMessage', {
        chat_id: chat.chatId,
        text: `${t.sample}\n\n${text}`,
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
        disable_notification: true,
      });
      sent++;
    }
  } catch (error) {
    if (!(error instanceof TelegramApiError)) throw error;
    console.warn(`[alerts] samples stopped after ${sent}: ${error.message}`);
    if (error.status === 403) {
      await TelegramChatModel.updateOne({ chatId: chat.chatId }, { $set: { canPost: false } });
      throw new ApiError(409, [{ key: MessageKey.TELEGRAM_NO_ALERTS_CHAT }]);
    }
    throw new ApiError(502, [{ key: MessageKey.TELEGRAM_API_UNAVAILABLE }]);
  }
  return sent;
}

type Context = (path: string) => AlertContext;

/** A war in a given state, its times around `now` (as if it were happening). */
function at(war: CocWar, state: CocWar['state'], now: Date, endsIn: number): CocWar {
  const endTime = new Date(now.getTime() + endsIn);
  return {
    ...war,
    state,
    endTime,
    startTime: new Date(endTime.getTime() - 24 * HOUR),
    preparationStartTime: new Date(endTime.getTime() - 48 * HOUR),
  };
}

/** The war with the attacks of its last members taken away: the reminder has someone to name. */
function withMissing(war: CocWar): CocWar {
  const members = [...war.clan.members].sort((a, b) => a.mapPosition - b.mapPosition);
  const missing = new Set(members.slice(-2).map((m) => m.tag));
  return { ...war, clan: { ...war.clan, members: war.clan.members.map((m) => (missing.has(m.tag) ? { ...m, attacks: [] } : m)) } };
}

async function warSamples(clan: AllianceClan, now: Date, hours: number, ctx: Context): Promise<string[]> {
  const saved = await WarModel.findOne({ clanTag: clan.tag, state: { $ne: 'preparation' } }).sort({ preparationStartTime: -1 }).lean();
  const war = saved ? fromSaved(saved) : madeUpWar(clan, 2);
  const reminder = at(war, 'inWar', now, hours * HOUR);
  return [
    warPreparationText(ctx('/current-war'), at(war, 'preparation', now, 47 * HOUR)),
    warBoardText(ctx('/current-war'), at(war, 'inWar', now, 5 * HOUR)),
    warReminderText(ctx('/current-war'), reminder, hours) ?? warReminderText(ctx('/current-war'), withMissing(reminder), hours)!,
    warEndText(ctx('/wars'), at(war, 'warEnded', now, -60_000)),
  ];
}

async function cwlSamples(clan: AllianceClan, now: Date, hours: number, ctx: Context): Promise<string[]> {
  const c = ctx('/cwl');
  const season = await CwlSeasonModel.findOne({ clanTag: clan.tag }).sort({ season: -1 }).lean();
  const wars = (season?.wars ?? []).flatMap((w) => {
    const parsed = cocWarSchema.safeParse(w.war);
    return parsed.success ? [{ warTag: w.warTag, war: { ...parsed.data, attacksPerMember: 1 } }] : [];
  });
  const own = wars.find((w) => w.war.state !== 'preparation' && (w.war.clan.tag === clan.tag || w.war.opponent.tag === clan.tag));
  let war: CocWar;
  let clans: { tag: string; name: string; clanLevel?: number }[];
  let day: number;
  let month: string;
  let groupWars: CocWar[];
  if (season && own) {
    war = orient(own.war, clan.tag);
    clans = (season.clans as { tag: string; name: string; clanLevel?: number }[]).map((x) => ({ tag: x.tag, name: x.name, clanLevel: x.clanLevel }));
    day = Math.max(1, season.rounds.findIndex((r) => r.warTags.includes(own.warTag)) + 1);
    month = season.season;
    groupWars = wars.map((w) => w.war);
  } else {
    war = madeUpWar(clan, 1);
    clans = [
      { tag: clan.tag, name: clan.name, clanLevel: war.clan.clanLevel },
      ...Array.from({ length: 7 }, (_, i) => ({ tag: `#SAMPLE${i}`, name: i ? `Clan ${i + 1}` : war.opponent.name, clanLevel: 10 + i })),
    ];
    clans[1]!.tag = war.opponent.tag;
    day = 1;
    month = now.toISOString().slice(0, 7);
    groupWars = [at(war, 'warEnded', now, -60_000)];
  }
  const days = season?.rounds.length || 7;
  const standings = cwlStandings(clans, groupWars);
  // Wars the clan has played in the group, as the real alert counts them (not the day of the sample).
  const played = groupWars.filter((w) => w.state === 'warEnded' && (w.clan.tag === clan.tag || w.opponent.tag === clan.tag)).length;
  const reminder = at(war, 'inWar', now, hours * HOUR);
  return [
    cwlGroupText(c, month, clans),
    warBoardText(c, at(war, 'inWar', now, 5 * HOUR), { day, days }),
    warReminderText(c, reminder, hours, { day, days }) ?? warReminderText(c, withMissing(reminder), hours, { day, days })!,
    cwlDayEndText(c, at(war, 'warEnded', now, -60_000), { day, days }, standings),
    cwlSeasonEndText(c, month, standings, played),
  ];
}

async function raidSamples(clan: AllianceClan, now: Date, hours: number, ctx: Context): Promise<string[]> {
  const c = ctx('/raids');
  const saved = await RaidSeasonModel.findOne({ clanTag: clan.tag }).sort({ startTime: -1 }).lean();
  const parsed = raidViewSchema.safeParse(saved?.season);
  const raid: RaidView = parsed.success && parsed.data.members?.length ? parsed.data : madeUpRaid();
  const members = raid.members ?? [];
  const ongoing = { ...raid, state: 'ongoing', endTime: new Date(now.getTime() + 20 * HOUR) };
  const missing = members
    .map((m) => ({ name: m.name, left: m.attackLimit + m.bonusAttackLimit - m.attacks }))
    .filter((m) => m.left > 0);
  return [
    raidBoardText(c, ongoing, members.length + 3),
    raidReminderText(c, missing.length ? missing : [{ name: 'Membro 6', left: 5 }, { name: 'Membro 7', left: 2 }], hours)!,
    raidEndText(c, { ...raid, state: 'ended' }, members, null),
  ];
}

/** A war saved by the war sync, in the format of the API. */
function fromSaved(war: War): CocWar {
  const side = (s: War['clan']): CocWar['clan'] => ({
    tag: s.tag,
    name: s.name,
    clanLevel: s.clanLevel,
    attacks: s.attacks ?? 0,
    stars: s.stars,
    destructionPercentage: s.destructionPercentage,
    members: s.members.map((m) => ({
      tag: m.tag,
      name: m.name,
      townhallLevel: m.townhallLevel,
      mapPosition: m.mapPosition,
      opponentAttacks: m.opponentAttacks ?? 0,
      attacks: m.attacks.map((a) => ({
        attackerTag: a.attackerTag,
        defenderTag: a.defenderTag,
        stars: a.stars,
        destructionPercentage: a.destructionPercentage,
        order: a.order,
      })),
    })),
  });
  return {
    state: war.state as CocWar['state'],
    teamSize: war.teamSize,
    attacksPerMember: war.attacksPerMember,
    battleModifier: war.battleModifier === 'hardMode' ? 'hardMode' : 'none',
    preparationStartTime: war.preparationStartTime,
    startTime: war.startTime,
    endTime: war.endTime,
    clan: side(war.clan),
    opponent: side(war.opponent),
  };
}

/** A made-up war of five against five, for a clan with no war saved. */
function madeUpWar(clan: AllianceClan, perMember: number): CocWar {
  const stars = [3, 2, 3, 1, 2];
  const side = (tag: string, name: string, prefix: string, attacking: boolean): CocWar['clan'] => ({
    tag,
    name,
    clanLevel: 12,
    attacks: attacking ? 4 : 3,
    stars: attacking ? 11 : 8,
    destructionPercentage: attacking ? 81.4 : 67.2,
    members: Array.from({ length: 5 }, (_, i) => ({
      tag: `${tag}${i}`,
      name: `${prefix} ${i + 1}`,
      townhallLevel: 17 - Math.floor(i / 2),
      mapPosition: i + 1,
      opponentAttacks: 1,
      attacks:
        i < (attacking ? 4 : 3)
          ? [{ attackerTag: `${tag}${i}`, defenderTag: `${attacking ? '#SAMPLEOPP' : '#SAMPLEOWN'}${i}`, stars: stars[i]!, destructionPercentage: 60 + i * 8, order: i * 2 + (attacking ? 1 : 2) }]
          : [],
    })),
  });
  return {
    state: 'inWar',
    teamSize: 5,
    attacksPerMember: perMember,
    battleModifier: 'none',
    preparationStartTime: new Date(),
    startTime: new Date(),
    endTime: new Date(),
    clan: side('#SAMPLEOWN', clan.name, 'Membro', true),
    opponent: side('#SAMPLEOPP', 'Clan avversario', 'Rivale', false),
  };
}

/** A made-up Raid Weekend, for a clan with none saved. */
function madeUpRaid(): RaidView {
  const members: RaidMember[] = [
    { tag: '#S1', name: 'Membro 1', attacks: 6, attackLimit: 5, bonusAttackLimit: 1, capitalResourcesLooted: 28_450 },
    { tag: '#S2', name: 'Membro 2', attacks: 6, attackLimit: 5, bonusAttackLimit: 1, capitalResourcesLooted: 24_100 },
    { tag: '#S3', name: 'Membro 3', attacks: 5, attackLimit: 5, bonusAttackLimit: 0, capitalResourcesLooted: 19_870 },
    { tag: '#S4', name: 'Membro 4', attacks: 3, attackLimit: 5, bonusAttackLimit: 0, capitalResourcesLooted: 9_300 },
  ];
  return {
    state: 'ended',
    startTime: new Date(),
    endTime: new Date(),
    capitalTotalLoot: 81_720,
    totalAttacks: 20,
    enemyDistrictsDestroyed: 14,
    offensiveReward: 102,
    defensiveReward: 280,
    attackLog: [
      { districtCount: 9, districtsDestroyed: 9 },
      { districtCount: 9, districtsDestroyed: 9 },
      { districtCount: 8, districtsDestroyed: 4 },
    ],
    members,
  };
}
