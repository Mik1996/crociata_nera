import { AllianceClan } from '@/lib/coc/alliance-clans';
import { escapeHtml } from '@/lib/telegram/telegram-client';
import { CocWar } from '../wars/wars.schemas';
import { hashtagOf } from '../announcements/announcement-caption';
import { raidMedals } from '../announcements/announcement-data';
import { raidsCompleted } from '../raids/raids-completed';
import { AnnouncementLanguage } from '../announcements/announcement-texts';
import { AlertTexts } from './alert-texts';
import { RaidMember, RaidView } from './alerts.schemas';

/**
 * Texts of the live alerts (Telegram HTML). Pure functions of what the API said: the service decides
 * when each one goes out. Every message starts with the clan (colour of its look and name) and ends
 * with its hashtags (`#Guerra #CrociataNera`), so one channel serves every clan of the alliance.
 */

/** Time zone of the times written in the alerts (the clans are Italian). */
export const ALERT_TIME_ZONE = 'Europe/Rome';
/** Attacks listed on a war scoreboard. */
export const BOARD_ATTACKS = 8;
/** Raiders listed on the Raid Weekend scoreboard, and in its result. */
const BOARD_RAIDERS = 5;
const RESULT_RAIDERS = 3;

export interface AlertContext {
  t: AlertTexts;
  language: AnnouncementLanguage;
  clan: Pick<AllianceClan, 'tag' | 'name' | 'look'>;
  /** Page of the site to follow the event on (`null`: no public `https` address). */
  link: string | null;
}

/** Day of a CWL war in its season. */
export interface CwlDay {
  day: number;
  days: number;
}

/** A row of the standings of a CWL group. */
export interface CwlStanding {
  tag: string;
  name: string;
  stars: number;
  destruction: number;
  wins: number;
  rank: number;
}

const LOOK_EMOJI: Record<string, string> = { black: '⚫', red: '🔴', gold: '🟡' };

function clanEmoji(look: string): string {
  return LOOK_EMOJI[look] ?? '🛡️';
}

const html = (text: string) => escapeHtml(text);

function header(ctx: AlertContext, rest = ''): string {
  return `${clanEmoji(ctx.clan.look)} <b>${nameOf(ctx.clan.name)}</b>${rest}`;
}

function footer(ctx: AlertContext, hashtag: string, withLink = true): string {
  const tags = `#${hashtag} #${hashtagOf(ctx.clan.name)}`;
  return withLink && ctx.link ? `🔗 <a href="${html(ctx.link)}">${ctx.t.onSite}</a>\n${tags}` : tags;
}

/** Left-to-right mark: starts every line, so a line whose first letters are Arabic or Hebrew stays left to right. */
const LTR_MARK = '\u200E';

function message(...blocks: (string | null | false | undefined)[]): string {
  return blocks
    .filter((b): b is string => !!b)
    .join('\n\n')
    .split('\n')
    .map((line) => (line ? LTR_MARK + line : line))
    .join('\n');
}

/**
 * A name of the game (player or clan), escaped and isolated (first-strong isolate … pop): written right to
 * left inside when it is Arabic or Hebrew, without turning the numbers and stars around it.
 */
function nameOf(name: string): string {
  return `\u2068${html(name)}\u2069`;
}

/**
 * `Giovedì 10 Dicembre alle ore 19:06` in the language of the alerts (Italian time; weekday and month
 * with a capital, as the clan writes them).
 */
export function formatWhen(date: Date, ctx: Pick<AlertContext, 'language' | 't'>): string {
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(ctx.language, { ...options, timeZone: ALERT_TIME_ZONE }).format(date);
  const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
  const time = part({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return `${capital(part({ weekday: 'long' }))} ${part({ day: 'numeric' })} ${capital(part({ month: 'long' }))} ${ctx.t.at} ${time}`;
}

function formatNumber(value: number, language: AnnouncementLanguage, digits = 0): string {
  return new Intl.NumberFormat(language, { maximumFractionDigits: digits }).format(value);
}

function percent(value: number, language: AnnouncementLanguage): string {
  return `${formatNumber(value, language, 1)}%`;
}

function starsOf(stars: number): string {
  return '★'.repeat(stars) + '☆'.repeat(3 - stars);
}

/** `Dicembre 2026` for `2026-12`. */
export function monthName(season: string, language: AnnouncementLanguage): string {
  const [year = 2000, month = 1] = season.split('-').map(Number);
  const name = new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** Attacks a member has not made yet. */
function attacksLeft(member: CocWar['clan']['members'][number], perMember: number): number {
  return Math.max(0, perMember - (member.attacks?.length ?? 0));
}

/** The outcome of a war for the clan, by stars then destruction. */
export function warOutcome(war: CocWar): 'win' | 'lose' | 'tie' {
  const diff = war.clan.stars - war.opponent.stars || war.clan.destructionPercentage - war.opponent.destructionPercentage;
  return diff > 0 ? 'win' : diff < 0 ? 'lose' : 'tie';
}

// --- Regular wars and CWL battle days --------------------------------------------------------------

export function warPreparationText(ctx: AlertContext, war: CocWar): string {
  const { t } = ctx;
  return message(
    header(ctx),
    [
      t.war.found(war.teamSize),
      t.war.opponent(nameOf(war.opponent.name), war.opponent.clanLevel),
      t.war.battleAt(formatWhen(war.startTime, ctx)),
    ].join('\n'),
    footer(ctx, t.hashtags.war, false),
  );
}

/**
 * The scoreboard of a war (regular, or a CWL battle day with `day`): stars, destruction and attacks
 * of both sides, then the latest attacks. Edited at every read until the war is over.
 */
export function warBoardText(ctx: AlertContext, war: CocWar, day: CwlDay | null = null): string {
  const { t, language } = ctx;
  const perMember = day ? 1 : war.attacksPerMember;
  const total = war.teamSize * perMember;
  const ended = war.state === 'warEnded';
  const score = [
    `⭐ <b>${war.clan.stars}</b> – <b>${war.opponent.stars}</b>`,
    `💥 ${percent(war.clan.destructionPercentage, language)} – ${percent(war.opponent.destructionPercentage, language)}`,
    `🗡️ ${t.war.attacks} ${war.clan.attacks}/${total} – ${war.opponent.attacks}/${total}`,
  ].join('\n');
  return message(
    header(ctx, ` vs <b>${nameOf(war.opponent.name)}</b>`),
    [day ? t.cwl.day(day.day, day.days) : null, ended ? t.war.over : t.war.inProgress, ended ? null : t.endsAt(formatWhen(war.endTime, ctx))]
      .filter(Boolean)
      .join('\n'),
    score,
    latestAttacks(ctx, war),
    footer(ctx, day ? t.hashtags.cwl : t.hashtags.war),
  );
}

/** A war member as the board names them: map position and name (the tag when the member is unknown). */
function warName(member: { mapPosition: number; name: string } | undefined, tag: string): string {
  return member ? `${member.mapPosition}. ${nameOf(member.name)}` : nameOf(tag);
}

function latestAttacks(ctx: AlertContext, war: CocWar): string {
  const members = new Map([...war.clan.members, ...war.opponent.members].map((m) => [m.tag, m]));
  const ours = new Set(war.clan.members.map((m) => m.tag));
  const attacks = [...war.clan.members, ...war.opponent.members]
    .flatMap((m) => m.attacks ?? [])
    .sort((a, b) => b.order - a.order)
    .slice(0, BOARD_ATTACKS);
  if (!attacks.length) return `<i>${ctx.t.war.noAttacksYet}</i>`;
  const lines = attacks.map((a) => {
    const attacker = members.get(a.attackerTag);
    const defender = members.get(a.defenderTag);
    const side = ours.has(a.attackerTag) ? '🗡️' : '🛡️';
    const hall = attacker ? ` (TH${attacker.townhallLevel})` : '';
    return `${side} ${warName(attacker, a.attackerTag)}${hall} → ${warName(defender, a.defenderTag)} ${starsOf(a.stars)} ${percent(a.destructionPercentage, ctx.language)}`;
  });
  return `<b>${ctx.t.war.latest}</b>\n${lines.join('\n')}`;
}

/**
 * Reminder near the end of a war with who has attacks left; `null` when everybody attacked (nothing
 * to remind).
 */
export function warReminderText(ctx: AlertContext, war: CocWar, hours: number, day: CwlDay | null = null): string | null {
  const { t } = ctx;
  const perMember = day ? 1 : war.attacksPerMember;
  const missing = [...war.clan.members]
    .filter((m) => attacksLeft(m, perMember) > 0)
    .sort((a, b) => a.mapPosition - b.mapPosition);
  if (!missing.length) return null;
  const lines = missing.map((m) => `• ${m.mapPosition}. ${nameOf(m.name)}${perMember > 1 ? ` (${attacksLeft(m, perMember)})` : ''}`);
  return message(
    header(ctx, ` · ${t.war.reminder(hours)}`),
    `<b>${t.war.missing}</b>\n${lines.join('\n')}`,
    footer(ctx, day ? t.hashtags.cwl : t.hashtags.war),
  );
}

/** Result lines shared by the end of a war and the end of a CWL day: outcome, score, best player, attacks unused. */
function resultLines(ctx: AlertContext, war: CocWar, perMember: number): string {
  const { t, language } = ctx;
  const outcome = warOutcome(war);
  const lines = [
    outcome === 'win' ? t.war.win : outcome === 'lose' ? t.war.lose : t.war.tie,
    `⭐ ${war.clan.stars} – ${war.opponent.stars} · 💥 ${percent(war.clan.destructionPercentage, language)} – ${percent(war.opponent.destructionPercentage, language)}`,
  ];
  const best = [...war.clan.members]
    .filter((m) => m.attacks?.length)
    .map((m) => ({
      m,
      stars: m.attacks!.reduce((sum, a) => sum + a.stars, 0),
      destruction: m.attacks!.reduce((sum, a) => sum + a.destructionPercentage, 0),
    }))
    .sort((a, b) => b.stars - a.stars || b.destruction - a.destruction || a.m.mapPosition - b.m.mapPosition)[0];
  if (best) lines.push(t.war.best(nameOf(best.m.name), best.stars, best.m.attacks!.length));
  const unused = war.clan.members.reduce((sum, m) => sum + attacksLeft(m, perMember), 0);
  if (unused) lines.push(t.war.unused(unused));
  return lines.join('\n');
}

export function warEndText(ctx: AlertContext, war: CocWar): string {
  return message(
    header(ctx, ` vs <b>${nameOf(war.opponent.name)}</b>`),
    resultLines(ctx, war, war.attacksPerMember),
    footer(ctx, ctx.t.hashtags.war),
  );
}

// --- Clan War League ------------------------------------------------------------------------------

export function cwlGroupText(ctx: AlertContext, season: string, clans: { tag: string; name: string; clanLevel?: number }[]): string {
  const { t, language } = ctx;
  const others = clans
    .filter((c) => c.tag !== ctx.clan.tag)
    .map((c) => `• ${nameOf(c.name)}${c.clanLevel ? ` (${c.clanLevel})` : ''}`);
  return message(
    header(ctx),
    t.cwl.group(monthName(season, language)),
    `<b>${t.cwl.opponents}</b>\n${others.join('\n')}`,
    footer(ctx, t.hashtags.cwl),
  );
}

/**
 * Standings of a CWL group from its wars (any side): stars plus 10 for every war won, then the
 * destruction of every base (the war's percentage times its bases), as in the game.
 */
export function cwlStandings(clans: { tag: string; name: string }[], wars: CocWar[]): CwlStanding[] {
  const rows = new Map(clans.map((c) => [c.tag, { tag: c.tag, name: c.name, stars: 0, destruction: 0, wins: 0 }]));
  for (const war of wars) {
    if (war.state !== 'warEnded') continue;
    const outcome = warOutcome(war);
    for (const [side, won] of [
      [war.clan, outcome === 'win'],
      [war.opponent, outcome === 'lose'],
    ] as const) {
      const row = rows.get(side.tag);
      if (!row) continue;
      row.stars += side.stars + (won ? 10 : 0);
      row.destruction += side.destructionPercentage * war.teamSize;
      if (won) row.wins += 1;
    }
  }
  return [...rows.values()]
    .sort((a, b) => b.stars - a.stars || b.destruction - a.destruction)
    .map((row, i) => ({ ...row, rank: i + 1 }));
}

function standingsLines(ctx: AlertContext, standings: CwlStanding[]): string {
  const lines = standings.map((s) => {
    const line = `${s.rank}. ${nameOf(s.name)} · ${s.stars} ⭐`;
    return s.tag === ctx.clan.tag ? `<b>${line}</b>` : line;
  });
  return `<b>${ctx.t.cwl.standings}</b>\n${lines.join('\n')}`;
}

export function cwlDayEndText(ctx: AlertContext, war: CocWar, day: CwlDay, standings: CwlStanding[]): string {
  const { t } = ctx;
  return message(
    header(ctx),
    `${t.cwl.dayResult(day.day, day.days)}\n${t.cwl.against(nameOf(war.opponent.name))}`,
    resultLines(ctx, war, 1),
    standings.length ? standingsLines(ctx, standings) : null,
    footer(ctx, t.hashtags.cwl),
  );
}

export function cwlSeasonEndText(ctx: AlertContext, season: string, standings: CwlStanding[], played: number): string {
  const { t, language } = ctx;
  const own = standings.find((s) => s.tag === ctx.clan.tag);
  const medal = own?.rank === 1 ? '🥇' : own?.rank === 2 ? '🥈' : own?.rank === 3 ? '🥉' : '🎖️';
  return message(
    header(ctx),
    t.cwl.seasonOver(monthName(season, language)),
    own ? [`${medal} ${t.cwl.place(own.rank)}`, t.cwl.wins(own.wins, played), t.cwl.totalStars(own.stars)].join('\n') : null,
    footer(ctx, t.hashtags.cwl),
  );
}

// --- Raid Weekend ---------------------------------------------------------------------------------

function raidersLines(ctx: AlertContext, members: RaidMember[], count: number): string | null {
  const top = [...members]
    .filter((m) => m.capitalResourcesLooted > 0)
    .sort((a, b) => b.capitalResourcesLooted - a.capitalResourcesLooted)
    .slice(0, count);
  if (!top.length) return null;
  const lines = top.map((m, i) => `${i + 1}. ${nameOf(m.name)} · ${formatNumber(m.capitalResourcesLooted, ctx.language)}`);
  return `<b>${ctx.t.raid.top}</b>\n${lines.join('\n')}`;
}

function raidFigures(ctx: AlertContext, raid: RaidView, clanSize: number | null): string {
  const { t, language } = ctx;
  const participants = raid.members?.length ?? 0;
  return [
    `💰 ${t.raid.gold}: <b>${formatNumber(raid.capitalTotalLoot, language)}</b>`,
    `🗡️ ${t.raid.attacks}: ${raid.totalAttacks} · 👥 ${t.raid.participants}: ${participants}${clanSize ? `/${clanSize}` : ''}`,
    `🏚️ ${t.raid.districts}: ${raid.enemyDistrictsDestroyed} · ✅ ${t.raid.raidsCompleted}: ${raidsCompleted(raid.attackLog)}`,
  ].join('\n');
}

/** The scoreboard of a Raid Weekend, edited at every read until the weekend is over. */
export function raidBoardText(ctx: AlertContext, raid: RaidView, clanSize: number | null): string {
  const { t, language } = ctx;
  const status = raid.state === 'ongoing' ? t.endsAt(formatWhen(raid.endTime, ctx)) : t.raid.over;
  return message(
    header(ctx, ` · ${t.raid.weekend}`),
    status,
    raidFigures(ctx, raid, clanSize),
    raidersLines(ctx, raid.members ?? [], BOARD_RAIDERS),
    footer(ctx, t.hashtags.raid),
  );
}

/** A member and the attacks left in the Raid Weekend. */
export interface RaidAttacksLeft {
  name: string;
  left: number;
}

export function raidReminderText(ctx: AlertContext, missing: RaidAttacksLeft[], hours: number): string | null {
  if (!missing.length) return null;
  const { t } = ctx;
  const names = [...missing]
    .sort((a, b) => b.left - a.left || a.name.localeCompare(b.name))
    .map((m) => `${nameOf(m.name)} (${m.left})`);
  return message(header(ctx, ` · ${t.raid.reminder(hours)}`), `<b>${t.raid.missing}</b>\n${names.join(', ')}`, footer(ctx, t.hashtags.raid));
}

export function raidEndText(ctx: AlertContext, raid: RaidView, members: RaidMember[], clanSize: number | null): string {
  const { t, language } = ctx;
  // As the Raid Weekend page: a member who used every attack earns the offensive reward 6 times.
  const medals = raidMedals(raid);
  return message(
    header(ctx, ` · ${t.raid.over}`),
    raidFigures(ctx, { ...raid, members }, clanSize),
    t.raid.medals(formatNumber(medals.offense, language), formatNumber(medals.defense, language)),
    raidersLines(ctx, members, RESULT_RAIDERS),
    footer(ctx, t.hashtags.raid),
  );
}
