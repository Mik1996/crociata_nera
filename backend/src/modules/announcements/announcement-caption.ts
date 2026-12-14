import { clanWithRole } from '@/lib/coc/alliance-clans';
import { ClanRole } from '@/modules/clans/clan.model';
import { escapeHtml } from '@/lib/telegram/telegram-client';
import { siteDomain } from '@/modules/site/site.service';
import {
  AnnouncementData,
  ClanLevelData,
  clanName,
  CwlData,
  DonationsData,
  Honour,
  LegendSeasonData,
  LineupData,
  MonthData,
  PromotionData,
  RaidData,
  raidMedals,
  RecordData,
  WarCallData,
  WarData,
} from './announcement-data';
import {
  AnnouncementLanguage,
  AnnouncementTexts,
  announcementTexts,
  commendationLabel,
  SITE_PLACEHOLDER,
} from './announcement-texts';

/**
 * Captions of the announcements. They are plain text, where `**text**` is bold: what the
 * administrators edit on the site, turned into Telegram HTML when published ({@link captionToHtml}).
 */

/** Telegram's limit for the caption of a picture (visible characters). */
export const ANNOUNCEMENT_CAPTION_LIMIT = 1024;

/** Names listed in the caption under each commendation (the pictures list them all). */
const MAX_NAMES = 6;
/** Legend League I: the top of the game. */
const TOP_LEAGUE = 105000036;
/** Legend League III and up. */
const LEGEND_LEAGUES = 105000034;

/**
 * The caption of an announcement in a language (Italian, the channel's, by default), ending with
 * its hashtags.
 */
export function generatedCaption(data: AnnouncementData, language?: AnnouncementLanguage): string {
  const t = announcementTexts(language);
  return `${captionBody(t, data)}\n\n${hashtags(t, data)}`;
}

function captionBody(t: AnnouncementTexts, data: AnnouncementData): string {
  switch (data.kind) {
    case 'month':
      return monthCaption(t, data);
    case 'cwl':
      return cwlCaption(t, data);
    case 'donations':
      return donationsCaption(t, data);
    case 'record':
      return recordCaption(t, data);
    case 'promotion':
      return promotionCaption(t, data);
    case 'legendSeason':
      return legendSeasonCaption(t, data);
    case 'war':
      return warCaption(t, data);
    case 'raid':
      return raidCaption(t, data);
    case 'lineup':
      return lineupCaption(t, data);
    case 'clanLevel':
      return clanLevelCaption(t, data);
    case 'warCall':
      return warCallCaption(t, data);
  }
}

function warCallCaption(t: AnnouncementTexts, data: WarCallData): string {
  const c = t.caption.warCall;
  const lines = [
    c.title(data.warType, data.clanName),
    '',
    c.when(t.weekday(data.startsAt), t.time(data.startsAt)),
  ];
  if (data.opponent) lines.push(c.opponent(data.opponent));
  if (data.message) lines.push('', data.message);
  lines.push('', withSite(c.footer));
  return lines.join('\n');
}

function clanLevelCaption(t: AnnouncementTexts, data: ClanLevelData): string {
  const c = t.caption.clanLevel;
  return [
    c.title(data.clanName, data.level),
    '',
    c.rise(data.level),
    '',
    c.thanks(data.clanName),
    '',
    withSite(c.footer),
  ].join('\n');
}

/**
 * How a line-up caption lists the players, from the fullest down: `full` one line each with town hall
 * and clan, `compact` without the town hall, `inline` the names of each part on one line (players of another clan after its name), `short` the
 * same without the intro, `minimal` without the line of the reserves left out either (the footer links
 * the site). The first one that fits in Telegram's caption is used (30 starters do not fit
 * in `full`); the picture always lists them all.
 */
const LINEUP_LAYOUTS = ['full', 'compact', 'inline', 'short', 'minimal'] as const;
type LineupLayout = (typeof LINEUP_LAYOUTS)[number];

function lineupCaption(t: AnnouncementTexts, data: LineupData): string {
  // The hashtags follow the body: they count too.
  const room = ANNOUNCEMENT_CAPTION_LIMIT - captionLength(hashtags(t, data)) - 2;
  let caption = '';
  for (const layout of LINEUP_LAYOUTS) {
    caption = lineupLayout(t, data, layout);
    if (captionLength(caption) <= room) break;
  }
  return caption;
}

function lineupLayout(t: AnnouncementTexts, data: LineupData, layout: LineupLayout): string {
  const c = t.caption.lineup;
  const clanOf = (tag: string) => (tag === data.clanTag ? null : clanName(tag));
  const lines = [c.title(data.clanName, t.month(data.season))];
  const bare = layout === 'short' || layout === 'minimal';
  if (!bare) lines.push('', c.intro);
  const list = (label: string, icon: string, players: LineupData['starters'], first: number) => {
    if (!players.length) return;
    lines.push('', `${icon} **${label}**`);
    if (layout === 'full' || layout === 'compact') {
      players.forEach((p, i) =>
        lines.push(
          c.player(
            first + i,
            p.name,
            layout === 'full' ? p.townHallLevel : null,
            clanOf(p.clanTag),
          ),
        ),
      );
    } else {
      // The clan of the CWL first, then each other clan named once before its players.
      const groups = new Map<string | null, string[]>();
      for (const p of players)
        groups.set(clanOf(p.clanTag), [...(groups.get(clanOf(p.clanTag)) ?? []), p.name]);
      const main = groups.get(null) ?? [];
      groups.delete(null);
      lines.push(
        [main.join(', '), ...[...groups].map(([clan, names]) => `${clan}: ${names.join(', ')}`)]
          .filter(Boolean)
          .join(' · '),
      );
    }
  };
  list(c.starters, '⚔️', data.starters, 1);
  list(c.reserves, '🪑', data.reserves, data.starters.length + 1);
  if (data.moreReserves && layout !== 'minimal') {
    lines.push(withSite(c.moreReserves(data.moreReserves)));
  }
  lines.push('');
  if ([...data.starters, ...data.reserves].some((p) => p.clanTag !== data.clanTag))
    lines.push(c.move);
  // Who was not picked plays the CWL in the clan with that role, when there is one (not in its own line-up).
  const others = clanWithRole(ClanRole.CWL_OVERFLOW);
  if (others && others !== data.clanTag) lines.push(c.others(clanName(others)), '');
  lines.push(withSite(c.footer));
  return lines.join('\n');
}

function warCaption(t: AnnouncementTexts, data: WarData): string {
  const c = t.caption.war;
  const lines = [
    c.title(data.result, data.opponent.name),
    '',
    c.score(
      data.clan.stars,
      data.opponent.stars,
      percent(t, data.clan.destruction),
      percent(t, data.opponent.destruction),
    ),
    c.attacks(data.clan.attacks, data.teamSize * data.attacksPerMember),
  ];
  if (data.bestAttackers.length) {
    lines.push('', `👑 ${c.best}`);
    const medals = ['🥇', '🥈', '🥉'];
    data.bestAttackers.forEach((a, i) =>
      lines.push(
        `${medals[i]} ${c.attacker(a.name, a.stars, t.number(a.destruction, 0), attackTime(a.averageTime))}`,
      ),
    );
  }
  lines.push('', withSite(c.footer));
  return lines.join('\n');
}

/** Seconds as minutes and seconds (`125` -> `2:05`); `null` when unknown. */
export function attackTime(seconds: number | null | undefined): string | null {
  if (seconds == null) return null;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** A percentage with at most one decimal and no trailing zero: `100`, `98,7`. */
export function percent(t: AnnouncementTexts, value: number): string {
  return t.number(Math.round(value * 10) / 10);
}

function raidCaption(t: AnnouncementTexts, data: RaidData): string {
  const c = t.caption.raid;
  const lines = [
    c.title(data.clanName, t.weekend(data.startTime)),
    '',
    c.gold(t.number(data.capitalGold), t.number(data.attacks)),
    c.districts(data.districts, data.raids),
    c.medals(t.number(raidMedals(data).total)),
  ];
  if (data.topLooters.length) {
    lines.push('');
    const medals = ['🥇', '🥈', '🥉'];
    data.topLooters.forEach((p, i) =>
      lines.push(`${medals[i]} **${p.name}**: ${t.number(p.gold)}`),
    );
  }
  lines.push(...honourLines(t, data.honours), '', withSite(c.footer));
  return lines.join('\n');
}

/**
 * Hashtags of an announcement: its kind and its clan (`#CWL #CrociataNera`), so the members find
 * them with the search of the channel.
 */
export function hashtags(t: AnnouncementTexts, data: AnnouncementData): string {
  return `#${t.caption.hashtags[data.kind]} #${hashtagOf(data.clanName)}`;
}

/** A name as a hashtag: words joined, each with a capital (`Crociata d'Oro` -> `CrociataDOro`). */
export function hashtagOf(name: string): string {
  return name
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join('');
}

/** Flag emoji of a country (`IT` -> 🇮🇹). */
export function flagEmoji(code: string): string {
  return String.fromCodePoint(
    ...[...code.toUpperCase()].map((char) => 0x1f1e6 + char.charCodeAt(0) - 65),
  );
}

function legendSeasonCaption(t: AnnouncementTexts, data: LegendSeasonData): string {
  const c = t.caption.legendSeason;
  const lines = [
    `👑 ${c.title(data.playerName, t.league('Legend League I'))}`,
    '',
    c.trophies(t.number(data.trophies)),
  ];
  if (data.countryRank !== null && data.countryCode) {
    lines.push(
      `${flagEmoji(data.countryCode)} ${c.country(t.place(data.countryRank), t.country(data.countryCode))}`,
    );
  }
  lines.push(c.world(t.place(data.worldRank)), '', c.closing);
  return lines.join('\n');
}

function promotionCaption(t: AnnouncementTexts, data: PromotionData): string {
  const c = t.caption.promotion;
  const top = data.league.id >= TOP_LEAGUE;
  const legend = data.league.id >= LEGEND_LEAGUES;
  const icon = top ? '👑' : legend ? '🔥' : '⚡';
  return [
    `${icon} ${c.title(data.playerName, t.league(data.league.name))}`,
    '',
    top ? c.top : legend ? c.legend : c.electro,
    '',
    c.congratulations(data.clanName),
  ].join('\n');
}

function monthCaption(t: AnnouncementTexts, data: MonthData): string {
  const c = t.caption.month;
  const lines = [c.title(data.clanName, t.month(data.month)), ''];
  if (data.wars) {
    const w = data.wars;
    lines.push(
      c.wars(w.total, w.victories, w.draws, w.defeats),
      c.stars(t.number(w.averageStars, 2), t.number(w.threeStarRate, 1)),
    );
  }
  if (data.raids) lines.push(c.raids(t.number(data.raids.capitalGold), data.raids.weekends));
  if (data.mvp) lines.push(c.best(data.mvp.name, t.number(data.mvp.averageStars, 2)));
  lines.push(...honourLines(t, data.honours), '', withSite(c.footer));
  return lines.join('\n');
}

function cwlCaption(t: AnnouncementTexts, data: CwlData): string {
  const c = t.caption.cwl;
  const lines = [c.title(data.clanName, t.month(data.season)), ''];
  if (data.rank !== null) lines.push(c.rank(t.place(data.rank), data.clans, data.stars));
  lines.push(c.results(data.wins, data.draws, data.losses));
  const best = data.bestAttackers;
  if (best?.names.length) {
    lines.push(
      c.best(
        best.names.length,
        best.names.map((name) => `**${name}**`).join(', '),
        best.stars,
        best.attacks,
      ),
    );
  }
  lines.push(...honourLines(t, data.honours), '', withSite(c.footer));
  return lines.join('\n');
}

function donationsCaption(t: AnnouncementTexts, data: DonationsData): string {
  const c = t.caption.donations;
  const lines = [c.title(data.clanName, t.month(data.season)), '', c.total(t.number(data.total))];
  const medals = ['🥇', '🥈', '🥉'];
  data.top
    .slice(0, 3)
    .forEach((p, i) => lines.push(`${medals[i]} **${p.name}**: ${t.number(p.donations)}`));
  lines.push(...honourLines(t, data.honours), '', withSite(c.footer));
  return lines.join('\n');
}

function recordCaption(t: AnnouncementTexts, data: RecordData): string {
  const c = t.caption.record;
  const lines = [c.title(data.clanName), ''];
  switch (data.record) {
    case 'perfectWars':
      lines.push(c.perfectWars(t.number(data.value)));
      break;
    case 'warWinStreak':
      lines.push(c.warWinStreak(data.value, data.previous));
      break;
    case 'cwlLeague': {
      const before =
        data.previousLeagueName && data.previousLeagueName !== data.leagueName
          ? t.league(data.previousLeagueName)
          : null;
      lines.push(c.cwlLeague(t.league(data.leagueName ?? ''), before));
      break;
    }
    case 'localRank':
    case 'localCapitalRank':
      lines.push(
        c.ranking(
          t.records[data.record],
          t.place(data.value),
          data.previous ? t.place(data.previous) : null,
        ),
      );
      break;
    case 'capitalPoints':
      lines.push(
        c.capitalPoints(t.number(data.value), data.previous ? t.number(data.previous) : null),
      );
      break;
  }
  lines.push('', withSite(c.footer));
  return lines.join('\n');
}

function honourLines(t: AnnouncementTexts, honours: Honour[]): string[] {
  if (!honours.length) return [];
  const lines = ['', `🎖️ **${t.caption.honours}**`];
  for (const honour of honours) {
    const names = honour.players.map((p) => (p.times > 1 ? `${p.name} ×${p.times}` : p.name));
    const shown = names.slice(0, MAX_NAMES).join(', ');
    const more = names.length > MAX_NAMES ? t.caption.andOthers(names.length - MAX_NAMES) : '';
    lines.push(`• ${commendationLabel(t, honour)}: ${shown}${more}`);
  }
  return lines;
}

/**
 * Length of a caption as Telegram counts it: visible text (the `**` marks are not shown), in UTF-16
 * units (an emoji counts 2).
 */
export function captionLength(caption: string): number {
  return caption.replace(/\*\*(.+?)\*\*/gs, '$1').length;
}

/**
 * Fits a generated caption in Telegram's limit: commendation lines are dropped from the end, then
 * the text is cut.
 */
export function fitCaption(caption: string): string {
  let lines = caption.split('\n');
  while (captionLength(lines.join('\n')) > ANNOUNCEMENT_CAPTION_LIMIT) {
    const last = lines.findLastIndex((line) => line.startsWith('• '));
    if (last < 0) break;
    lines = lines.filter((_, i) => i !== last);
  }
  const fitted = lines.join('\n');
  if (captionLength(fitted) <= ANNOUNCEMENT_CAPTION_LIMIT) return fitted;
  const chars = Array.from(fitted.replace(/\*\*/g, ''));
  while (chars.join('').length > ANNOUNCEMENT_CAPTION_LIMIT - 1) chars.pop();
  return `${chars.join('')}…`;
}

/** A line of a caption (the last one, the reserves left out) with the domain of the site (`APP_URL`) in it. */
function withSite(text: string): string {
  return text.replaceAll(SITE_PLACEHOLDER, siteDomain());
}

/**
 * Caption as Telegram HTML: text escaped, `**text**` in bold, the name of the site a link to `link`
 * (the page of the announcement).
 */
export function captionToHtml(caption: string, link?: string | null): string {
  const html = escapeHtml(caption).replace(/\*\*(.+?)\*\*/gs, '<b>$1</b>');
  const domain = escapeHtml(siteDomain());
  return link
    ? html.replaceAll(
        domain,
        (name) => `<a href="${escapeHtml(link).replace(/"/g, '&quot;')}">${name}</a>`,
      )
    : html;
}
