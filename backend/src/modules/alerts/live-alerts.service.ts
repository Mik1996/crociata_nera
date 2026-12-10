import { activeClans, AllianceClan, clanPageParam } from '@/lib/coc/alliance-clans';
import { CocApiError, fetchLeagueGroup, fetchLeagueWar } from '@/lib/coc/coc-client';
import { cachedRead } from '@/lib/coc/live-cache';
import { liveClan, liveCurrentWar, liveRaidSeasons } from '@/lib/coc/live-coc';
import { appUrl } from '@/lib/config/app-url';
import { isTelegramConfigured, TelegramApiError } from '@/lib/telegram/telegram-client';
import { RaidSeasonModel } from '../raids/raid.model';
import { TelegramChatModel, TelegramChatPurpose } from '../telegram/telegram-chat.model';
import { CocWar, cocWarSchema } from '../wars/wars.schemas';
import { AlertKind } from './alert.model';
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
import { AlertSender } from './alert-sender';
import { AlertConfig, alertConfig } from './alert-settings.service';
import { alertTexts } from './alert-texts';
import { clanMembersSchema, LeagueGroup, leagueGroupSchema, RaidMember, raidViewSchema } from './alerts.schemas';

/** Every this often the wars, CWL and Raid Weekends of the clans are read for the alerts. */
export const LIVE_ALERTS_EVERY_MS = 60_000;
/** A reminder later than this before the end is no use. */
const LATEST_REMINDER_MS = 5 * 60_000;
/** An end seen this long after it happened is still announced, even if the event was not followed. */
const RECENT_WAR_END_MS = 2 * 3_600_000;
const RECENT_RAID_END_MS = 6 * 3_600_000;
/** The result of a CWL day waits for the other wars of its round, at most this long. */
const ROUND_END_WAIT_MS = 10 * 60_000;
/** The league group is read this often (it changes once a day). */
const LEAGUE_GROUP_TTL_MS = 5 * 60_000;
/** A CWL war in progress is read this often. */
const LEAGUE_WAR_TTL_MS = 30_000;
/** Attacks of a Raid Weekend for a member who has not attacked yet. */
const RAID_ATTACKS = 5;
/** Ended CWL wars kept in memory, at most (a season: 28 per clan). */
const MAX_ENDED_WARS = 300;
/** Placeholder of the API for CWL wars not scheduled yet. */
const UNSCHEDULED = '#0';

export interface LiveAlertsReport {
  sent: string[];
  edited: string[];
}

interface ClanRun {
  clan: AllianceClan;
  config: AlertConfig;
  sender: AlertSender;
  now: Date;
}

// Ended CWL wars never change: kept in memory (at most `MAX_ENDED_WARS`).
const globalState = globalThis as typeof globalThis & {
  __liveAlerts?: { endedWars: Map<string, unknown>; ownWarTags: Map<string, string>; lastErrors: Map<string, string> };
};
const memory = (globalState.__liveAlerts ??= { endedWars: new Map(), ownWarTags: new Map(), lastErrors: new Map() });

/** Test helper: forget the CWL wars read. */
export function resetLiveAlerts(): void {
  memory.endedWars.clear();
  memory.ownWarTags.clear();
  memory.lastErrors.clear();
}

/**
 * Reads the war, the CWL and the Raid Weekend of every active clan and sends the alerts due to the
 * alerts chat (`TelegramChats.purpose: alerts`): `null` when Telegram is off or there is no chat the
 * bot can write in. A clan whose read fails is skipped (logged once until it changes); Telegram
 * throttling (429) stops the run, the next one goes on from there.
 */
export async function runLiveAlerts(now = new Date()): Promise<LiveAlertsReport | null> {
  if (!isTelegramConfigured()) return null;
  const chat = await TelegramChatModel.findOne({ purpose: TelegramChatPurpose.ALERTS }).select('chatId canPost').lean();
  if (!chat?.canPost) return null;
  const config = await alertConfig();
  const sender = new AlertSender(chat.chatId, now);
  for (const clan of activeClans()) {
    if (!config.anyFor(clan.tag)) continue;
    const run: ClanRun = { clan, config, sender, now };
    for (const [part, step] of [
      ['cwl', cwlAndWarAlerts],
      ['raid', raidAlerts],
    ] as const) {
      try {
        await step(run);
        memory.lastErrors.delete(`${clan.tag}:${part}`);
      } catch (error) {
        if (error instanceof TelegramApiError && (error.status === 429 || error.status === 403)) {
          if (error.status === 403) await TelegramChatModel.updateOne({ chatId: chat.chatId }, { $set: { canPost: false } });
          console.warn(`[alerts] stopped: ${error.message}`);
          return { sent: sender.sent, edited: sender.edited };
        }
        logOnce(`${clan.tag}:${part}`, error);
      }
    }
  }
  if (sender.sent.length) console.info(`[alerts] sent: ${sender.sent.join(', ')}`);
  return { sent: sender.sent, edited: sender.edited };
}

function logOnce(key: string, error: unknown): void {
  const text = error instanceof CocApiError ? `${error.status} ${error.reason}` : (error as Error)?.message ?? String(error);
  if (memory.lastErrors.get(key) === text) return;
  memory.lastErrors.set(key, text);
  console.warn(`[alerts] ${key}: ${text}`);
}

function context(run: ClanRun, path: string): AlertContext {
  const base = appUrl();
  return {
    t: alertTexts(run.config.language),
    language: run.config.language,
    clan: run.clan,
    link: base.startsWith('https://') ? `${base}${path}?clan=${encodeURIComponent(clanPageParam(run.clan.tag))}` : null,
  };
}

/** Hours left, as the reminder says them (at least 1). */
function hoursLeft(end: Date, now: Date): number {
  return Math.max(1, Math.round((end.getTime() - now.getTime()) / 3_600_000));
}

function reminderDue(end: Date, hours: number, now: Date): boolean {
  const left = end.getTime() - now.getTime();
  return left > LATEST_REMINDER_MS && left <= hours * 3_600_000;
}

// --- Regular wars ---------------------------------------------------------------------------------

async function cwlAndWarAlerts(run: ClanRun): Promise<void> {
  const group = await readLeagueGroup(run.clan.tag);
  if (group) await cwlAlerts(run, group);
  // No regular war while the clan plays its CWL.
  if (group?.state === 'preparation' || group?.state === 'inWar') return;
  await warAlerts(run);
}

async function warAlerts(run: ClanRun): Promise<void> {
  const { clan, config, sender, now } = run;
  const war = await liveCurrentWar(clan.tag);
  if (!war) return;
  const id = `${clan.tag}:${war.preparationStartTime.toISOString()}`;
  const keys = { prep: `warPreparation:${id}`, board: `warBattle:${id}`, reminder: `warReminder:${id}`, end: `warEnd:${id}` };
  const on = (kind: AlertKind) => config.enabled(kind, clan.tag);

  if (war.state === 'preparation' && on(AlertKind.WAR_PREPARATION)) {
    await sender.send(keys.prep, AlertKind.WAR_PREPARATION, clan.tag, warPreparationText(context(run, '/current-war'), war));
  }
  if (war.state !== 'preparation' && on(AlertKind.WAR_BATTLE)) {
    const text = warBoardText(context(run, '/current-war'), war);
    if (war.state === 'inWar') await sender.board(keys.board, AlertKind.WAR_BATTLE, clan.tag, text, { replyTo: [keys.prep] });
    else await sender.edit(keys.board, text);
  }
  if (war.state === 'inWar' && on(AlertKind.WAR_REMINDER) && reminderDue(war.endTime, config.warReminderHours, now) && !(await sender.has(keys.reminder))) {
    const text = warReminderText(context(run, '/current-war'), war, hoursLeft(war.endTime, now));
    await sender.send(keys.reminder, AlertKind.WAR_REMINDER, clan.tag, text, { replyTo: [keys.board, keys.prep] });
  }
  if (war.state === 'warEnded' && on(AlertKind.WAR_END) && !(await sender.has(keys.end))) {
    const followed = await sender.anySent([keys.prep, keys.board]);
    if (followed || now.getTime() - war.endTime.getTime() < RECENT_WAR_END_MS) {
      await sender.send(keys.end, AlertKind.WAR_END, clan.tag, warEndText(context(run, '/wars'), war), { replyTo: [keys.board, keys.prep] });
    }
  }
}

// --- Clan War League ------------------------------------------------------------------------------

/** The clan's CWL group, `null` outside the CWL days. */
async function readLeagueGroup(clanTag: string): Promise<LeagueGroup | null> {
  try {
    const raw = await cachedRead(`alerts:leaguegroup:${clanTag}`, LEAGUE_GROUP_TTL_MS, () => fetchLeagueGroup(clanTag));
    const group = leagueGroupSchema.safeParse(raw);
    if (!group.success || group.data.state === 'notInWar' || group.data.state === 'groupNotFound') return null;
    return group.data;
  } catch (error) {
    if (error instanceof CocApiError && error.status === 404) return null;
    throw error;
  }
}

/** A CWL war as the API returns it; ended wars are read once. */
async function readLeagueWar(warTag: string): Promise<CocWar | null> {
  const ended = memory.endedWars.get(warTag);
  const raw = ended ?? (await cachedRead(`alerts:cwlwar:${warTag}`, LEAGUE_WAR_TTL_MS, () => fetchLeagueWar(warTag)));
  const war = cocWarSchema.safeParse(raw);
  if (!war.success) return null;
  if (war.data.state === 'warEnded' && !ended) {
    // A season of every clan is far below this: older seasons go.
    if (memory.endedWars.size >= MAX_ENDED_WARS) memory.endedWars.clear();
    memory.endedWars.set(warTag, raw);
  }
  // One attack per member in the CWL (the API leaves the field out).
  return { ...war.data, attacksPerMember: 1 };
}

/** Puts the clan on the `clan` side (in a CWL war it can be either side). */
export function orient(war: CocWar, clanTag: string): CocWar {
  return war.opponent.tag === clanTag ? { ...war, clan: war.opponent, opponent: war.clan } : war;
}

/** The clan's war in a round of the group (from the wars of the round, the one it plays). */
async function ownWar(clanTag: string, season: string, round: number, warTags: string[]): Promise<CocWar | null> {
  const memoKey = `${clanTag}:${season}:${round}`;
  const known = memory.ownWarTags.get(memoKey);
  for (const tag of known ? [known] : warTags.filter((t) => t !== UNSCHEDULED)) {
    const war = await readLeagueWar(tag);
    if (!war || (war.clan.tag !== clanTag && war.opponent.tag !== clanTag)) continue;
    memory.ownWarTags.set(memoKey, tag);
    return orient(war, clanTag);
  }
  return null;
}

/** The wars of the first `rounds` rounds of the group, with their round. */
async function roundWars(group: LeagueGroup, rounds: number): Promise<{ round: number; war: CocWar }[]> {
  const wars: { round: number; war: CocWar }[] = [];
  for (const [index, { warTags }] of group.rounds.slice(0, rounds).entries()) {
    for (const tag of warTags.filter((t) => t !== UNSCHEDULED)) {
      const war = await readLeagueWar(tag);
      if (war) wars.push({ round: index + 1, war });
    }
  }
  return wars;
}

async function cwlAlerts(run: ClanRun, group: LeagueGroup): Promise<void> {
  const { clan, config, sender, now } = run;
  const on = (kind: AlertKind) => config.enabled(kind, clan.tag);
  const season = group.season.slice(0, 7);
  const days = group.rounds.length;
  const ctx = context(run, '/cwl');

  // The wars of the clan worth reading: those not ended yet, and those whose day was not dealt with.
  const own: { day: number; war: CocWar }[] = [];
  for (const [index, round] of group.rounds.entries()) {
    const day = index + 1;
    if (round.warTags.every((t) => t === UNSCHEDULED)) continue;
    if (await sender.has(`cwlDone:${clan.tag}:${season}:${day}`)) continue;
    const war = await ownWar(clan.tag, season, day, round.warTags);
    if (war) own.push({ day, war });
  }

  const groupKey = `cwlGroup:${clan.tag}:${season}`;
  const started = group.state === 'preparation' || group.state === 'inWar';
  // Only at the start of the CWL: round 1 in preparation, round 2 scheduled when day 1 starts.
  const scheduledDays = group.rounds.filter((r) => r.warTags.some((t) => t !== UNSCHEDULED)).length;
  if (on(AlertKind.CWL_GROUP) && started && scheduledDays <= 2 && !(await sender.has(groupKey))) {
    await sender.send(groupKey, AlertKind.CWL_GROUP, clan.tag, cwlGroupText(ctx, season, group.clans));
  }

  for (const { day, war } of own) {
    const id = `${clan.tag}:${season}:${day}`;
    const keys = { board: `cwlBattle:${id}`, reminder: `cwlReminder:${id}`, end: `cwlDayEnd:${id}` };
    const cwlDay = { day, days };
    if (war.state !== 'preparation' && on(AlertKind.CWL_BATTLE)) {
      const text = warBoardText(ctx, war, cwlDay);
      if (war.state === 'inWar') await sender.board(keys.board, AlertKind.CWL_BATTLE, clan.tag, text, { replyTo: [groupKey] });
      else await sender.edit(keys.board, text);
    }
    if (war.state === 'inWar' && on(AlertKind.CWL_REMINDER) && reminderDue(war.endTime, config.warReminderHours, now) && !(await sender.has(keys.reminder))) {
      const text = warReminderText(ctx, war, hoursLeft(war.endTime, now), cwlDay);
      await sender.send(keys.reminder, AlertKind.CWL_REMINDER, clan.tag, text, { replyTo: [keys.board] });
    }
    if (war.state !== 'warEnded') continue;
    // Over: its result once the round is over; a day long past that was not followed is only marked done.
    const doneKey = `cwlDone:${id}`;
    const followed = now.getTime() - war.endTime.getTime() < RECENT_WAR_END_MS || (await sender.anySent([keys.board, keys.reminder]));
    if (!followed || (await dayResults(run, group, day, war, keys, season))) {
      await sender.send(doneKey, AlertKind.CWL_DAY_END, clan.tag, null);
    }
  }
}

/**
 * Result of a CWL day (and of the season after its last day), once the other wars of its round are over
 * (or a while after the end): `true` when done.
 */
async function dayResults(
  run: ClanRun,
  group: LeagueGroup,
  day: number,
  war: CocWar,
  keys: { board: string; end: string },
  season: string,
): Promise<boolean> {
  const { clan, config, sender, now } = run;
  const on = (kind: AlertKind) => config.enabled(kind, clan.tag);
  const wars = await roundWars(group, day);
  const roundOver = wars.filter((w) => w.round === day).every((w) => w.war.state === 'warEnded');
  if (!roundOver && now.getTime() - war.endTime.getTime() < ROUND_END_WAIT_MS) return false;
  const standings = cwlStandings(
    group.clans,
    wars.map((w) => w.war),
  );
  const ctx = context(run, '/cwl');
  if (on(AlertKind.CWL_DAY_END)) {
    await sender.send(keys.end, AlertKind.CWL_DAY_END, clan.tag, cwlDayEndText(ctx, war, { day, days: group.rounds.length }, standings), {
      replyTo: [keys.board],
    });
  }
  if (day === group.rounds.length && on(AlertKind.CWL_SEASON_END)) {
    const played = (await Promise.all(group.rounds.map((r, i) => ownWar(clan.tag, season, i + 1, r.warTags)))).filter(
      (w) => w?.state === 'warEnded',
    ).length;
    await sender.send(`cwlSeasonEnd:${clan.tag}:${season}`, AlertKind.CWL_SEASON_END, clan.tag, cwlSeasonEndText(ctx, season, standings, played));
  }
  return true;
}

// --- Raid Weekend ---------------------------------------------------------------------------------

async function raidAlerts(run: ClanRun): Promise<void> {
  const { clan, config, sender, now } = run;
  const on = (kind: AlertKind) => config.enabled(kind, clan.tag);
  if (![AlertKind.RAID_WEEKEND, AlertKind.RAID_REMINDER, AlertKind.RAID_END].some(on)) return;
  const [latest] = await liveRaidSeasons(clan.tag, 1);
  const parsed = raidViewSchema.safeParse(latest);
  if (!parsed.success) return;
  const raid = parsed.data;
  const id = `${clan.tag}:${raid.startTime.toISOString()}`;
  const keys = { board: `raidWeekend:${id}`, reminder: `raidReminder:${id}`, end: `raidEnd:${id}` };
  const ctx = context(run, '/raids');
  const ongoing = raid.state === 'ongoing';

  if (ongoing) {
    const members = clanMembersSchema.parse(await liveClan(clan.tag));
    const clanSize = members.members ?? members.memberList.length;
    if (on(AlertKind.RAID_WEEKEND)) await sender.board(keys.board, AlertKind.RAID_WEEKEND, clan.tag, raidBoardText(ctx, raid, clanSize || null));
    if (on(AlertKind.RAID_REMINDER) && reminderDue(raid.endTime, config.raidReminderHours, now) && !(await sender.has(keys.reminder))) {
      const raided = new Map((raid.members ?? []).map((m) => [m.tag, m]));
      const missing = [
        ...(raid.members ?? []).map((m) => ({ name: m.name, left: m.attackLimit + m.bonusAttackLimit - m.attacks })),
        ...members.memberList.filter((m) => !raided.has(m.tag)).map((m) => ({ name: m.name, left: RAID_ATTACKS })),
      ].filter((m) => m.left > 0);
      const text = raidReminderText(ctx, missing, hoursLeft(raid.endTime, now));
      await sender.send(keys.reminder, AlertKind.RAID_REMINDER, clan.tag, text, { replyTo: [keys.board] });
    }
    return;
  }

  // Over (the API keeps it until the next weekend): the scoreboard's last edit and the result, once.
  const doneKey = `raidDone:${id}`;
  if (await sender.has(doneKey)) return;
  // The API no longer lists the members: the last ones saved by the raid sync are used.
  const members = raid.members ?? (await savedRaidMembers(clan.tag, raid.startTime));
  if (on(AlertKind.RAID_WEEKEND)) await sender.edit(keys.board, raidBoardText(ctx, { ...raid, members }, null));
  if (on(AlertKind.RAID_END) && !(await sender.has(keys.end))) {
    const followed = await sender.anySent([keys.board, keys.reminder]);
    if (followed || now.getTime() - raid.endTime.getTime() < RECENT_RAID_END_MS) {
      await sender.send(keys.end, AlertKind.RAID_END, clan.tag, raidEndText(ctx, raid, members, null), { replyTo: [keys.board] });
    }
  }
  await sender.send(doneKey, AlertKind.RAID_END, clan.tag, null);
}

async function savedRaidMembers(clanTag: string, startTime: Date): Promise<RaidMember[]> {
  const saved = await RaidSeasonModel.findOne({ clanTag, startTime }).select('season').lean();
  const parsed = raidViewSchema.shape.members.safeParse((saved?.season as { members?: unknown } | undefined)?.members);
  return parsed.success ? (parsed.data ?? []) : [];
}
