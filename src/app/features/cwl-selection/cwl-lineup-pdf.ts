import { CwlSelection, CwlSelectionPlayer } from '../../core/backend/backend-api.types';
import { OverflowLineupText, rulesExplanation, townHallList } from './rules/rules-text';
import { leagueTierImage, townHallImage } from '../../core/game/units';
import { formatLocalNumber } from '../../core/i18n/locale-pipes';
import { fileNamePart } from '../../shared/pdf/file-name';
import { PdfAccent, PdfAccentColors, PdfFact, TablePdf } from '../../shared/pdf/table-pdf';

/** What the PDF of the line-up needs from the page: translations and names. */
export interface CwlLineupPdfContext {
  t(key: string, params?: Record<string, unknown>): string;
  locale: string;
  clanName(tag: string): string;
  /** Name of the main clan, whose line-up it is (the name of the file). */
  mainClan: string;
  /** Translation key of the role of a player, `null` when unknown. */
  roleKey(role: string | null): string | null;
  /** Last CWL season as a month (`Ottobre 2026`), `null` when none. */
  cwlSeason: string | null;
  /** The overflow clan's line-up, for its own pages; `null` when there is none. */
  overflow?: OverflowLineupText | null;
  /**
   * Colours of each line-up's clan (as the rows of the page); left out: the theme's starter and
   * reserve accents. Starters get the clan's band and a tinted heading, reserves the band on a plain
   * heading.
   */
  squadColors?: Record<'main' | 'overflow', PdfAccentColors | null>;
  /** The plain heading fill of the reserves' groups with clan colours (the iron stripe). */
  plainTint?: string;
}

/** Side of the town hall and league pictures in the table, in points. */
const PICTURE_SIZE = 20;

/** Month of the CWL the line-up is for: the season of the selection. */
export function lineupMonth(selection: CwlSelection): Date {
  const [year, month] = selection.season.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, 1));
}

/** `selezioni-cwl-crociata-nera-dicembre`: the main clan and the month of the CWL, in Italian like the name. */
export function lineupFileName(selection: CwlSelection, mainClan: string): string {
  const month = new Intl.DateTimeFormat('it-IT', { month: 'long', timeZone: 'UTC' })
    .format(lineupMonth(selection))
    .toLowerCase();
  return `selezioni-cwl-${fileNamePart(mainClan)}-${month}`;
}

/**
 * The CWL line-up as a PDF: the starters (15, or 30 picked by hand) first and the reserves on a page
 * of their own (none: no page) (numbered in
 * line-up order, with league and town hall pictures, clan, score, wars and heroes), then the same
 * pages for the overflow clan's line-up when there is one, the rules of the ranking last, each page
 * with its own title. Excluded, bench and ineligible players are left out.
 */
export function cwlLineupPdf(
  selection: CwlSelection,
  ctx: CwlLineupPdfContext,
): TablePdf<CwlSelectionPlayer> {
  const overflow = selection.overflow && ctx.overflow ? ctx.overflow : null;
  const of = (squad: 'main' | 'overflow', status: string) =>
    selection.players.filter(
      (p) => p.status === status && (p.squad ?? 'main') === squad,
    );
  const starters = of('main', 'starter');
  const reserves = of('main', 'reserve');
  const overflowStarters = overflow ? of('overflow', 'starter') : [];
  const overflowReserves = overflow ? of('overflow', 'reserve') : [];
  // Each line-up numbered on its own.
  const position = new Map([
    ...[...starters, ...reserves].map((p, i) => [p.tag, i + 1] as const),
    ...[...overflowStarters, ...overflowReserves].map((p, i) => [p.tag, i + 1] as const),
  ]);
  /** The accent of a group: its clan's colours (reserves on a plain heading), else the theme's. */
  const accent = (squad: 'main' | 'overflow', status: 'starter' | 'reserve'): PdfAccent => {
    const colors = ctx.squadColors?.[squad];
    if (!colors) return status;
    return status === 'starter' ? colors : { color: colors.color, tint: ctx.plainTint ?? colors.tint };
  };
  /** "Crociata Rossa · Titolari: 15/15" with two line-ups. */
  const titled = (clan: string, title: string) => (overflow ? `${clan} · ${title}` : title);
  const number = (value: number, digits: string) => formatLocalNumber(value, ctx.locale, digits);

  const facts: PdfFact[] = [
    {
      label: ctx.t('cwlSelection.facts.townHall'),
      value: overflow
        ? `${overflow.mainClan} ${townHallList(selection.rules.eligibility.townHalls)} · ${overflow.clan} ${townHallList(selection.rules.overflow.townHalls)}`
        : townHallList(selection.rules.eligibility.townHalls),
    },
    {
      label: ctx.t('cwlSelection.facts.lastCwl'),
      value: ctx.cwlSeason ?? ctx.t('cwlSelection.facts.noSeasons'),
    },
    {
      label: ctx.t('cwlSelection.facts.wars'),
      value: ctx.t('cwlSelection.facts.warsValue', {
        days: selection.warWindow.days,
        n: selection.warWindow.wars,
      }),
    },
    {
      label: ctx.t('cwlSelection.pdf.lineup'),
      value: [
        titled(
          overflow?.mainClan ?? '',
          ctx.t('cwlSelection.pdf.lineupValue', {
            starters: starters.length,
            reserves: reserves.length,
          }),
        ),
        ...(overflow
          ? [
              titled(
                overflow.clan,
                ctx.t('cwlSelection.pdf.lineupValue', {
                  starters: overflowStarters.length,
                  reserves: overflowReserves.length,
                }),
              ),
            ]
          : []),
      ].join(' · '),
    },
  ];

  return {
    fileName: lineupFileName(selection, ctx.mainClan),
    title: ctx.t('cwlSelection.pdf.title'),
    subtitle: ctx.t(
      selection.reserves ? 'cwlSelection.pdf.subtitle' : 'cwlSelection.pdf.subtitleNoReserves',
      { starters: selection.starters, reserves: selection.reserves },
    ),
    facts,
    columns: [
      { header: '#', width: 18, align: 'right', cell: (p) => position.get(p.tag) ?? '' },
      {
        header: ctx.t('cwlSelection.pdf.league'),
        width: 'auto',
        align: 'center',
        cell: (p) => ({ image: leagueTierImage(p.league?.id), size: PICTURE_SIZE, fallback: '—' }),
      },
      {
        header: ctx.t('common.th'),
        width: 28,
        align: 'center',
        cell: (p) => ({
          image: p.townHallLevel === null ? null : (townHallImage(p.townHallLevel) ?? null),
          size: PICTURE_SIZE,
          fallback: p.townHallLevel === null ? '—' : String(p.townHallLevel),
        }),
      },
      {
        header: ctx.t('common.player'),
        cell: (p) => {
          const role = ctx.roleKey(p.role);
          const clan = ctx.clanName(p.clanTag);
          return {
            text: p.name,
            emphasis: 'strong',
            note: role ? `${clan} · ${ctx.t(role)}` : clan,
          };
        },
      },
      {
        header: ctx.t('cwlSelection.score'),
        width: 'auto',
        align: 'right',
        cell: (p) => ({ text: number(p.score, '1.1-1'), emphasis: 'strong' }),
      },
      {
        header: ctx.t('cwlSelection.pdf.cwl'),
        width: 'auto',
        align: 'right',
        cell: (p) =>
          p.cwl
            ? {
                text: number(p.cwl.averageStarsPerAttack, '1.2-2'),
                note: ctx.t('cwlSelection.pdf.cwlAttacks', {
                  attacks: p.cwl.attacks,
                  wars: p.cwl.wars,
                }),
              }
            : { text: ctx.t('cwlSelection.noCwl'), emphasis: 'muted' },
      },
      {
        header: ctx.t('cwlSelection.pdf.war'),
        width: 'auto',
        align: 'right',
        cell: (p) =>
          p.war.wars
            ? {
                text: number(p.war.averageStarsPerAttack, '1.2-2'),
                note: ctx.t('cwlSelection.attacks', {
                  used: p.war.attacksUsed,
                  available: p.war.attacksAvailable,
                }),
              }
            : { text: ctx.t('cwlSelection.noWars'), emphasis: 'muted' },
      },
      {
        header: ctx.t('cwlSelection.heroes'),
        width: 'auto',
        align: 'right',
        cell: (p) =>
          p.heroes
            ? {
                text: `${number(p.heroes.levels, '1.0-0')}%`,
                note: ctx.t('cwlSelection.equipment', { n: number(p.heroes.equipment, '1.0-0') }),
              }
            : { text: ctx.t('cwlSelection.noHeroes'), emphasis: 'muted' },
      },
    ],
    groups: [
      {
        title: titled(
          overflow?.mainClan ?? '',
          ctx.t('cwlSelection.legend.starter', { n: starters.length, max: selection.starters }),
        ),
        accent: accent('main', 'starter'),
        rows: starters,
        pageTitle: overflow
          ? ctx.t('cwlSelection.pdf.squadStartersTitle', { clan: overflow.mainClan })
          : ctx.t('cwlSelection.pdf.startersTitle'),
      },
      // A line-up picked by hand may have no reserves: no page for them.
      ...(reserves.length
        ? [
            {
              title: titled(
                overflow?.mainClan ?? '',
                ctx.t('cwlSelection.legend.reserve', {
                  n: reserves.length,
                  max: selection.reserves,
                }),
              ),
              accent: accent('main', 'reserve'),
              rows: reserves,
              pageBreakBefore: true,
              pageTitle: overflow
                ? ctx.t('cwlSelection.pdf.squadReservesTitle', { clan: overflow.mainClan })
                : ctx.t('cwlSelection.pdf.reservesTitle'),
            },
          ]
        : []),
      // The overflow clan's line-up on pages of its own.
      ...(overflow
        ? [
            {
              title: titled(
                overflow.clan,
                ctx.t('cwlSelection.legend.starter', {
                  n: overflowStarters.length,
                  max: overflow.starters,
                }),
              ),
              accent: accent('overflow', 'starter'),
              rows: overflowStarters,
              pageBreakBefore: true,
              pageTitle: ctx.t('cwlSelection.pdf.squadStartersTitle', { clan: overflow.clan }),
            },
            ...(overflowReserves.length
              ? [
                  {
                    title: titled(
                      overflow.clan,
                      ctx.t('cwlSelection.legend.reserve', {
                        n: overflowReserves.length,
                        max: overflow.reserves,
                      }),
                    ),
                    accent: accent('overflow', 'reserve'),
                    rows: overflowReserves,
                    pageBreakBefore: true,
                    pageTitle: ctx.t('cwlSelection.pdf.squadReservesTitle', { clan: overflow.clan }),
                  },
                ]
              : []),
          ]
        : []),
    ],
    emptyText: ctx.t('cwlSelection.empty'),
    notes: {
      title: ctx.t('cwlSelection.rules.title'),
      // The rules of the selection (as the page explains them), then exclusions and ties.
      sections: rulesExplanation(
        selection.rules,
        { starters: selection.starters, reserves: selection.reserves },
        ctx.t,
        overflow,
      ),
      pageBreakBefore: true,
      pageTitle: ctx.t('cwlSelection.pdf.rankingTitle'),
    },
  };
}

