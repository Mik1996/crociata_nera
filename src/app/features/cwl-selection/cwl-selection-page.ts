import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { Busy } from '../../shared/directives/busy';
import { Toaster } from '../../shared/components/toaster/toaster';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import {
  CwlExclusion,
  CwlLineupPlace,
  CwlScoreBreakdown,
  CwlSelection,
  CwlSelectionGroup,
  CwlSelectionPlayer,
  CwlSelectionRules,
  CwlSelectionStatus,
  CwlSquad,
} from '../../core/backend/backend-api.types';
import { DEFAULT_CWL_RULES, maxPointsByPart } from '../../core/utils/cwl-selection-rules';
import { backendErrors } from '../../core/backend/backend-errors';
import { CwlSelectionService } from '../../core/backend/cwl-selection.service';
import { AllianceClans } from '../../core/clans/alliance-clans';
import { SiteClan } from '../../core/clans/site-clan';
import { ClanLook } from '../../shared/directives/clan-look';
import { APP_CONFIG } from '../../core/config/app-config';
import { LanguageService } from '../../core/i18n/language.service';
import { formatLocalDate, LocalDatePipe, LocalNumberPipe } from '../../core/i18n/locale-pipes';
import { ClanRole } from '../../core/models';
import { periodLabel } from '../../core/utils/monthly-history';
import { Icon } from '../../shared/components/icon/icon';
import { LoadState } from '../../shared/components/load-state/load-state';
import { Meter, MeterSegment } from '../../shared/components/meter/meter';
import { PageHeader } from '../../shared/components/page-header/page-header';
import { PdfButton } from '../../shared/components/pdf-button/pdf-button';
import { PlayerCell } from '../../shared/components/player-cell/player-cell';
import { Select, SelectOption } from '../../shared/components/select/select';
import { StarText } from '../../shared/components/star-text/star-text';
import { selectionFilters } from '../../shared/components/table/clan-tables';
import { serverTable, TableSource } from '../../shared/components/table/server-table';
import { TableFilters } from '../../shared/components/table/table-filters';
import { inSelectionGroup } from '../../core/utils/cwl-lineups';
import { Table } from '../../shared/components/table/table';
import { Tag, TagTone } from '../../shared/components/tag/tag';
import { ScrollFade } from '../../shared/directives/scroll-fade';
import { CommendationMedal } from '../../shared/game/commendation-medal';
import { TownHallIcon } from '../../shared/game/town-hall-icon';
import { roleKey } from '../../shared/labels';
import { PdfAccentColors, TablePdf } from '../../shared/pdf/table-pdf';
import { cssColor } from '../../shared/styles/css-color';
import { ExcludePlayerDialog, ExcludePlayerDialogData } from './components/exclude-player-dialog';
import {
  SelectionDecisionData,
  SelectionDecisionDialog,
} from './components/selection-decision-dialog';
import { cwlLineupPdf } from './cwl-lineup-pdf';
import {
  lineupSummary,
  OverflowLineupText,
  rulesExplanation,
  townHallList,
} from './rules/rules-text';

/** Roles as returned by the Clash of Clans API (`admin` is the elder). */
/** A table of the page: a line-up, or the players out of both. */
interface SelectionTable {
  group: CwlSelectionGroup;
  source: TableSource<CwlSelectionPlayer>;
  caption: string;
  /** The clan of a line-up, for the colours of its card. */
  look: SiteClan | undefined;
  filters: TableFilters<CwlSelectionPlayer>;
}

const ROLES: Record<string, ClanRole> = {
  leader: 'leader',
  coLeader: 'coLeader',
  admin: 'elder',
  member: 'member',
};

/** Parts of the score, in the order of the explanation; the first seven fill the score bar. */
const BREAKDOWN_PARTS: readonly (keyof CwlScoreBreakdown)[] = [
  'cwlCommendations',
  'cwlPerformance',
  'commendations',
  'war',
  'heroes',
  'townHall',
  'league',
  'missedAttacks',
  'activity',
];
const BAR_PARTS = BREAKDOWN_PARTS.slice(0, 7);
/** Colour of each part in the score bar (the tooltip uses the same ones). */
const BAR_COLORS: Partial<Record<keyof CwlScoreBreakdown, string>> = {
  cwlCommendations: 'var(--cn-gold)',
  cwlPerformance: 'var(--cn-gold-dark)',
  commendations: 'var(--cn-score-commendations)',
  war: 'var(--cn-red-mid)',
  heroes: 'var(--cn-chart-series-2)',
  townHall: 'var(--cn-text-muted)',
  league: 'var(--cn-score-league)',
};
/** Parts that come from the last CWL, left out for who was not in its line-up. */
const CWL_PARTS: readonly (keyof CwlScoreBreakdown)[] = ['cwlCommendations', 'cwlPerformance'];
/** Highest points of each part of the bar with the rules (the wars depend on the player: `war.maxPoints`). */
function partMaxPoints(rules: CwlSelectionRules): Partial<Record<keyof CwlScoreBreakdown, number>> {
  const max = maxPointsByPart(rules);
  const { striker } = rules.cwl;
  return {
    cwlCommendations: rules.cwl.allAttacks + Math.max(striker.bronze, striker.silver, striker.gold),
    cwlPerformance: rules.cwl.performance,
    commendations: max.commendations,
    heroes: max.heroes,
    townHall: max.townHall,
    league: max.league,
  };
}

/**
 * Ranking of the members of the clans of the alliance for the CWL
 * line-up, read by every member of the clans (their own accounts highlighted): always
 * sorted from the best, the 15 starters glow blue and the 3 reserves green. The backend computes
 * the scores; the page explains the rules. Administrators and the leader of the main clan can exclude
 * players, who stay in the ranking marked as excluded; leaders and co-leaders also export the line-up.
 * One selection per CWL season: the open one counts down to the sign-ups (first day of its month)
 * until an administrator or the leader of the main clan closes it (or its CWL starts), then its
 * ranking is frozen and the next season opens; the selector shows the closed ones.
 */
/** Colour of the line-up status tags (excluded players get their own, with the reason). */
const STATUS_TONES: Record<CwlSelectionStatus, TagTone> = {
  starter: 'starter',
  reserve: 'reserve',
  bench: 'neutral',
  ineligible: 'neutral',
  excluded: 'danger',
};

@Component({
  selector: 'crn-cwl-selection-page',
  imports: [
    Table,
    TranslatePipe,
    MatButtonModule,
    MatTableModule,
    MatTooltipModule,
    MatMenuModule,
    Busy,
    LocalNumberPipe,
    LocalDatePipe,
    PageHeader,
    LoadState,
    ScrollFade,
    StarText,
    CommendationMedal,
    Icon,
    TownHallIcon,
    Tag,
    ClanLook,
    Meter,
    PlayerCell,
    PdfButton,
    Select,
    RouterLink,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page--fill' },
  templateUrl: './cwl-selection-page.html',
  styleUrl: './cwl-selection-page.scss',
})
export class CwlSelectionPage {
  private readonly service = inject(CwlSelectionService);
  private readonly dialog = inject(MatDialog);
  private readonly toaster = inject(Toaster);
  private readonly language = inject(LanguageService);
  private readonly config = inject(APP_CONFIG);
  /** The signed-in user's own accounts, highlighted in the ranking. */

  /** Season picked in the selector; `null`: the open one. */
  private readonly chosenSeason = signal<string | null>(null);
  protected readonly resource = rxResource({
    params: () => ({ season: this.chosenSeason() }),
    stream: ({ params }) => this.service.get(params.season ?? undefined),
  });
  protected readonly selection = computed(() =>
    this.resource.hasValue() ? this.resource.value() : null,
  );
  protected readonly isOpen = computed(() => this.selection()?.state === 'open');
  /**
   * Every member reads the page; the backend says who may do more (and refuses the others anyway):
   * close, reopen and exclude (administrators and the leader of the main clan), download and share
   * the line-up (administrators, leaders and co-leaders). Everything with mock data (demo).
   */
  protected readonly canManage = computed(() => this.selection()?.permissions.manage ?? false);
  protected readonly canExport = computed(() => this.selection()?.permissions.export ?? false);
  /** Exclusions only in the open selection (a closed one is frozen). */
  protected readonly canExclude = computed(() => this.canManage() && this.isOpen());
  /**
   * Line-ups of the closed selection shown that the caller may pick again: allowed to them (both for
   * who manages, the overflow clan's for its leader) and their clan's CWL not started.
   */
  protected readonly editableLineups = computed<CwlSquad[]>(() => {
    const selection = this.selection();
    if (!selection || selection.state !== 'closed') return [];
    return selection.editableLineups.filter((squad) =>
      selection.permissions.lineups.includes(squad),
    );
  });

  /** The overflow clan's line-up of the selection shown, for the texts; `null` when there is none. */
  protected readonly overflowText = computed<OverflowLineupText | null>(() => {
    const overflow = this.selection()?.overflow;
    if (!overflow) return null;
    return {
      clan: this.clanName(overflow.clanTag),
      mainClan: this.clans.main().name,
      starters: overflow.starters,
      reserves: overflow.reserves,
    };
  });

  protected readonly seasonLabel = (season: string) => periodLabel(season, this.language.current());
  protected readonly seasonOptions = computed<SelectOption<string>[]>(() =>
    (this.selection()?.seasons ?? []).map((s) => ({
      value: s.season,
      label: `${this.seasonLabel(s.season)} · ${this.language.t('cwlSelection.state.' + s.state)}`,
    })),
  );

  /** Now, every 30 seconds: the countdown to the CWL sign-ups. */
  private readonly now = signal(Date.now());
  /** Time left before the sign-ups of the open selection's CWL; `null` once they opened. */
  protected readonly countdown = computed(() => {
    const selection = this.selection();
    if (!selection || selection.state !== 'open') return null;
    const left = new Date(selection.signupStart).getTime() - this.now();
    if (left <= 0) return null;
    const minutes = Math.floor(left / 60_000);
    return {
      days: Math.floor(minutes / 1440),
      hours: Math.floor((minutes % 1440) / 60),
      minutes: minutes % 60,
    };
  });

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), 30_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
  protected readonly rows = computed(() => this.selection()?.players ?? []);
  protected readonly counts = computed(() => {
    const counts: Record<CwlSelectionStatus, number> = {
      starter: 0,
      reserve: 0,
      bench: 0,
      ineligible: 0,
      excluded: 0,
    };
    for (const row of this.rows()) counts[row.status] += 1;
    return counts;
  });
  /** Starters and reserves of each line-up, with their most. */
  protected readonly squadCounts = computed(() => {
    const selection = this.selection();
    if (!selection) return [];
    const squads: { squad: CwlSquad; name: string; starters: number; reserves: number }[] = [
      { squad: 'main', name: this.clans.main().name, starters: selection.starters, reserves: selection.reserves },
    ];
    if (selection.overflow) {
      squads.push({
        squad: 'overflow',
        name: this.clanName(selection.overflow.clanTag),
        starters: selection.overflow.starters,
        reserves: selection.overflow.reserves,
      });
    }
    return squads.map((s) => {
      const rows = this.rows().filter((row) => row.squad === s.squad);
      return {
        ...s,
        starter: rows.filter((row) => row.status === 'starter').length,
        reserve: rows.filter((row) => row.status === 'reserve').length,
      };
    });
  });
  /** Worst rank among the overflow clan's starters: a main reserve above it would start there. */
  private readonly overflowCutoff = computed(() =>
    Math.max(
      0,
      ...this.rows()
        .filter((row) => row.squad === 'overflow' && row.status === 'starter')
        .map((row) => row.rank),
    ),
  );
  /** Players a closed selection's line-up moved by hand from the place the ranking gave them. */
  protected readonly movedByHand = computed(
    () => this.rows().filter((row) => row.automaticStatus).length,
  );
  /**
   * Starters and reserves of the selection shown (the original 15 and 3 until it loads), for the
   * texts; set in the settings, or picked by hand at the closing.
   */
  protected readonly lineupSize = computed(() => ({
    starters: this.selection()?.starters ?? DEFAULT_CWL_RULES.lineup.starters,
    reserves: this.selection()?.reserves ?? DEFAULT_CWL_RULES.lineup.reserves,
  }));
  /** "15 titolari e 3 riserve". */
  protected readonly lineupSummary = computed(() => {
    const t = (key: string, params?: Record<string, unknown>) => this.language.t(key, params);
    const main = lineupSummary(this.lineupSize(), t);
    const overflow = this.overflowText();
    if (!overflow) return main;
    return t('cwlSelection.lineupTwo', {
      main: overflow.mainClan,
      mainLineup: main,
      clan: overflow.clan,
      lineup: lineupSummary(overflow, t),
    });
  });
  /** Tag of the player whose exclusion is being removed. */
  protected readonly readmitting = signal<string | null>(null);

  private readonly baseColumns = [
    'rank',
    'townHall',
    'name',
    'status',
    'score',
    'cwl',
    'war',
    'heroes',
  ];
  protected readonly columns = computed(() =>
    this.canExclude() ? [...this.baseColumns, 'actions'] : this.baseColumns,
  );

  /** The ranking in parts, each a table filtered, sorted and paged by the backend. */
  private readonly mainPlayers = this.groupTable('main');
  private readonly overflowPlayers = this.groupTable('overflow');
  private readonly outPlayers = this.groupTable('out');

  /**
   * The tables of the page: one per line-up (its starters, then its reserves, in its clan's colours),
   * then the players out of both with why. The rank stays the common one.
   */
  protected readonly tables = computed<SelectionTable[]>(() => {
    const t = (key: string, params?: Record<string, unknown>) => this.language.t(key, params);
    const clanName = (tag: string) => this.clanName(tag);
    const lineups = this.squadCounts().map<SelectionTable>((squad) => ({
      group: squad.squad,
      source: squad.squad === 'main' ? this.mainPlayers : this.overflowPlayers,
      caption: t('cwlSelection.tables.lineup', {
        clan: squad.name,
        starter: squad.starter,
        starters: squad.starters,
        reserve: squad.reserve,
        reserves: squad.reserves,
      }),
      look: this.squadLook(squad.squad),
      filters: selectionFilters(clanName, ['starter', 'reserve']),
    }));
    const out = this.rows().filter((row) => inSelectionGroup(row, 'out')).length;
    return [
      ...lineups,
      {
        group: 'out',
        source: this.outPlayers,
        caption: t('cwlSelection.tables.out', { n: out }),
        look: undefined,
        filters: selectionFilters(clanName, ['bench', 'ineligible', 'excluded']),
      },
    ];
  });

  /** Tag of the first reserve of a line-up's table: a line parts it from the starters. */
  protected firstReserve(table: SelectionTable): string | undefined {
    return table.group === 'out'
      ? undefined
      : table.source.rows().find((row) => row.status === 'reserve')?.tag;
  }

  private groupTable(group: CwlSelectionGroup) {
    return serverTable({
      params: () => ({ season: this.chosenSeason(), group }),
      load: (query, params) =>
        this.service.getPlayersTable(query, params.season ?? undefined, params.group),
    });
  }

  /** "How the ranking is computed", from the rules of the selection shown. */
  protected readonly ruleSections = computed(() => {
    const rules = this.selection()?.rules;
    return rules
      ? rulesExplanation(
          rules,
          this.lineupSize(),
          (key, params) => this.language.t(key, params),
          this.overflowText(),
        )
      : [];
  });
  /** The eligible town halls (`TH 19–18`; with the overflow line-up, each clan's). */
  protected readonly townHalls = computed(() => {
    const rules = this.selection()?.rules;
    const main = townHallList(rules?.eligibility.townHalls ?? []);
    const overflow = this.overflowText();
    if (!rules || !overflow) return main;
    return `${overflow.mainClan} ${main} · ${overflow.clan} ${townHallList(rules.overflow.townHalls)}`;
  });

  /** The last CWL season, as month name (`ott 2026`); `null` if none. */
  protected readonly cwlSeasonLabel = computed(() => {
    const season = this.selection()?.cwlSeason;
    if (!season) return null;
    const label = new Intl.DateTimeFormat(this.language.current(), {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${season}-01`));
    // Italian and Spanish month names are lowercase ("novembre 2026"): a label starts capitalised.
    return label.charAt(0).toLocaleUpperCase(this.language.current()) + label.slice(1);
  });

  /** The 15 starters and the 3 reserves as a PDF (`null` until the ranking loads). */
  protected readonly lineupPdf = computed<TablePdf<CwlSelectionPlayer> | null>(() => {
    const selection = this.selection();
    if (!selection) return null;
    return cwlLineupPdf(selection, {
      t: (key, params) => this.language.t(key, params),
      locale: this.language.current(),
      clanName: (tag) => this.clanName(tag),
      mainClan: this.clans.main().name,
      roleKey: (role) => this.roleLabel(role),
      cwlSeason: this.cwlSeasonLabel(),
      overflow: this.overflowText(),
      squadColors: { main: this.pdfColors('main'), overflow: this.pdfColors('overflow') },
      plainTint: cssColor('--cn-pdf-iron-stripe'),
    });
  });

  /**
   * The PDF colours of a line-up's clan: its preset's `--cn-pdf-clan-*` tokens, a custom look's base
   * colour; `null` (the theme's accents) when the palette is not readable.
   */
  private pdfColors(squad: CwlSquad): PdfAccentColors | null {
    const clan = this.squadLook(squad);
    const look = clan?.look ?? 'black';
    if (look === 'custom' && clan?.colors) {
      return { color: clan.colors.base, tint: cssColor('--cn-pdf-iron-stripe') };
    }
    const preset = look === 'custom' ? 'black' : look;
    const color = cssColor(`--cn-pdf-clan-${preset}`);
    const tint = cssColor(`--cn-pdf-clan-${preset}-tint`);
    return color && tint ? { color, tint } : null;
  }

  /** Names of the clans of the alliance: the clan of each player and of their last CWL. */
  private readonly clans = inject(AllianceClans);

  protected clanName(tag: string): string {
    return this.clans.names().get(tag) ?? tag;
  }

  /** Tag of the clan of a line-up. */
  protected squadClan(squad: CwlSquad): string {
    return squad === 'overflow'
      ? (this.selection()?.overflow?.clanTag ?? this.clans.main().tag)
      : this.clans.main().tag;
  }

  /** The clan of a line-up, for its colours (`[crnClanLook]`: rows and tags of its players). */
  protected squadLook(squad: CwlSquad | null): SiteClan | undefined {
    return squad ? this.clans.byTag(this.squadClan(squad)) : undefined;
  }

  /** Name of the clan of a line-up. */
  protected squadName(squad: CwlSquad): string {
    return this.clanName(this.squadClan(squad));
  }

  /** A starter or reserve who is in another clan now: to be moved before the sign-ups. */
  protected mustMove(row: CwlSelectionPlayer): boolean {
    return !!row.squad && !!this.selection()?.overflow && row.clanTag !== this.squadClan(row.squad);
  }

  /** A main reserve who would start in the overflow clan's line-up (ranked above its last starter). */
  protected wouldStartInOverflow(row: CwlSelectionPlayer): boolean {
    return (
      row.squad === 'main' &&
      row.status === 'reserve' &&
      row.squads.includes('overflow') &&
      row.rank < this.overflowCutoff()
    );
  }

  /** On the bench although eligible: only for the main line-up, whose slots are taken. */
  protected onlyMainOnBench(row: CwlSelectionPlayer): boolean {
    return (
      row.status === 'bench' &&
      !!this.selection()?.overflow &&
      row.squads.length === 1 &&
      row.squads[0] === 'main'
    );
  }

  protected roleLabel(role: string | null): string | null {
    const clanRole = role ? ROLES[role] : undefined;
    return clanRole ? roleKey(clanRole) : null;
  }

  /** The parts of the score, one per line (tooltip of the score). */
  protected breakdownText(row: CwlSelectionPlayer): string {
    const number = new Intl.NumberFormat(this.language.current(), {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
    const rules = this.selection()?.rules;
    const maxPoints: Partial<Record<keyof CwlScoreBreakdown, number>> = {
      ...(rules ? partMaxPoints(rules) : {}),
      war: row.war.maxPoints,
    };
    return (
      BREAKDOWN_PARTS
        // Not in the last CWL: its parts are 0 (and its points moved to the wars).
        .filter((part) => row.cwl || !CWL_PARTS.includes(part))
        // Parts worth nothing with the rules, and penalties, only when there are any.
        .filter((part) => !!maxPoints[part] || row.breakdown[part] !== 0)
        .map((part) => {
          const label = this.language.t(`cwlSelection.parts.${part}`);
          const max = maxPoints[part];
          const total = max === undefined ? '' : ` / ${max}`;
          return `${label}: ${number.format(row.breakdown[part])}${total}`;
        })
        .join('\n')
    );
  }

  /** Tooltip of the "excluded" label: reason, who, and for how long. */
  protected exclusionText(exclusion: CwlExclusion): string {
    const by = this.language.t('cwlSelection.excludedBy', { name: exclusion.excludedBy });
    const lasting = this.language.t(
      exclusion.untilRevoked ? 'cwlSelection.untilRevoked' : 'cwlSelection.thisSeason',
    );
    return [exclusion.reason, by, lasting].filter(Boolean).join('\n');
  }

  /** The day the CWL sign-ups of a season open (`1 dicembre`). */
  protected signupDay(selection: CwlSelection): string {
    return formatLocalDate(selection.signupStart, 'd LLLL', this.language.current());
  }

  protected changeSeason(season: string): void {
    this.chosenSeason.set(season);
  }

  /** Closes the open selection, or opens a closed one again (`canManage`), after a confirmation. */
  protected decide(selection: CwlSelection, action: SelectionDecisionData['action']): void {
    this.dialog
      .open<SelectionDecisionDialog, SelectionDecisionData, CwlSelection>(SelectionDecisionDialog, {
        // Closing shows the board of the line-ups to change by hand: wide with two of them.
        width: action === 'close' ? (selection.overflow ? '92rem' : '60rem') : '30rem',
        maxWidth: 'calc(100vw - 2rem)',
        data: {
          season: selection.season,
          label: this.seasonLabel(selection.season),
          action,
          players: action === 'close' ? selection.players : undefined,
          starters: selection.starters,
          overflow: selection.overflow,
        },
      })
      .afterClosed()
      .subscribe((result) => {
        if (!result) return;
        // The page stays on the season just closed or opened again.
        this.chosenSeason.set(result.season);
        this.reload();
        this.notify(
          action === 'close' ? 'SUCCESS.CWL_SELECTION_CLOSED' : 'SUCCESS.CWL_SELECTION_REOPENED',
        );
      });
  }

  /** Picks again one line-up of the closed selection (`editableLineups`). */
  protected editLineup(selection: CwlSelection, squad: CwlSquad): void {
    this.dialog
      .open<SelectionDecisionDialog, SelectionDecisionData, CwlSelection>(SelectionDecisionDialog, {
        width: '60rem',
        maxWidth: 'calc(100vw - 2rem)',
        data: {
          season: selection.season,
          label: this.seasonLabel(selection.season),
          action: 'lineup',
          squad,
          players: selection.players,
          starters: selection.starters,
          overflow: selection.overflow,
        },
      })
      .afterClosed()
      .subscribe((result) => {
        if (!result) return;
        this.reload();
        this.notify('SUCCESS.CWL_LINEUP_SAVED');
      });
  }

  protected exclude(row: CwlSelectionPlayer): void {
    this.dialog
      .open<ExcludePlayerDialog, ExcludePlayerDialogData, CwlExclusion>(ExcludePlayerDialog, {
        width: '30rem',
        maxWidth: 'calc(100vw - 2rem)',
        data: {
          tag: row.tag,
          name: row.name,
          reason: row.exclusion?.reason ?? null,
          untilRevoked: row.exclusion?.untilRevoked ?? false,
        },
      })
      .afterClosed()
      .subscribe((exclusion) => {
        if (!exclusion) return;
        this.reload();
        this.notify('SUCCESS.PLAYER_EXCLUDED');
      });
  }

  /**
   * The places a player can be forced into ("Move"): starter and reserve of each line-up of the rules
   * (no reserves when it has none), but the one they are in. None for an ineligible player.
   */
  protected placesFor(row: CwlSelectionPlayer): CwlLineupPlace[] {
    if (row.ineligibleReason) return [];
    return this.squadCounts()
      .flatMap((s) => [
        { squad: s.squad, status: 'starter' as const, most: s.starters },
        { squad: s.squad, status: 'reserve' as const, most: s.reserves },
      ])
      .filter((p) => p.most > 0 && !(row.squad === p.squad && row.status === p.status))
      .map(({ squad, status }) => ({ squad, status }));
  }

  /** "Titolare in Crociata Rossa" (`lower`: "titolare in Crociata Rossa", inside a sentence). */
  protected placeLabel(place: CwlLineupPlace, lower = false): string {
    const key = lower ? 'cwlSelection.placeText.' : 'cwlSelection.places.';
    return this.language.t(key + place.status, { clan: this.squadName(place.squad) });
  }

  /** Whether the ranking gave a forced player their place (not when it has no room left, or no line-up). */
  protected forcedHeld(row: CwlSelectionPlayer): boolean {
    return !!row.forced && row.squad === row.forced.squad && row.status === row.forced.status;
  }

  /** Tooltip of a forced place: the place, the reason, who, and for how long. */
  protected forcedText(row: CwlSelectionPlayer): string {
    const forced = row.forced!;
    const by = this.language.t('cwlSelection.forcedBy', { name: forced.excludedBy });
    const lasting = this.language.t(
      forced.untilRevoked ? 'cwlSelection.untilRevoked' : 'cwlSelection.thisSeason',
    );
    return [this.placeLabel(forced), forced.reason, by, lasting].filter(Boolean).join('\n');
  }

  /** Forces a player into a place of a line-up, with a reason and a duration as an exclusion. */
  protected force(row: CwlSelectionPlayer, place: CwlLineupPlace): void {
    this.dialog
      .open<ExcludePlayerDialog, ExcludePlayerDialogData, CwlExclusion>(ExcludePlayerDialog, {
        width: '30rem',
        maxWidth: 'calc(100vw - 2rem)',
        data: {
          tag: row.tag,
          name: row.name,
          reason: row.forced?.reason ?? row.exclusion?.reason ?? null,
          untilRevoked: row.forced?.untilRevoked ?? row.exclusion?.untilRevoked ?? false,
          place,
          placeText: this.placeLabel(place, true),
        },
      })
      .afterClosed()
      .subscribe((forced) => {
        if (!forced) return;
        this.reload();
        this.notify('SUCCESS.PLAYER_PLACED');
      });
  }

  /** Takes back an exclusion or a forced place: the ranking places the player again. */
  protected readmit(row: CwlSelectionPlayer): void {
    if (this.readmitting()) return;
    this.readmitting.set(row.tag);
    const excluded = !!row.exclusion;
    (excluded ? this.service.readmit(row.tag) : this.service.unplace(row.tag)).subscribe({
      next: () => {
        this.readmitting.set(null);
        this.reload();
        this.notify(excluded ? 'SUCCESS.PLAYER_READMITTED' : 'SUCCESS.PLAYER_PLACEMENT_REMOVED');
      },
      error: (error: unknown) => {
        this.readmitting.set(null);
        this.showError(error);
      },
    });
  }

  /** The ranking changed (an exclusion): summary and table again. */
  private reload(): void {
    this.resource.reload();
    for (const table of [this.mainPlayers, this.overflowPlayers, this.outPlayers]) table.reload();
  }

  /** The first error of the backend, in a toast. */
  private showError(error: unknown): void {
    const { fields, general } = backendErrors(error);
    const [first] = [...general, ...fields];
    if (first)
      this.toaster.error(this.language.t(first.key, first.params));
  }

  private notify(messageKey: string): void {
    this.toaster.success(this.language.t(messageKey));
  }

  /** Tooltip of a player moved by hand at the closing: the place the ranking gave. */
  protected movedText(row: CwlSelectionPlayer): string {
    let place = this.language.t(`cwlSelection.statuses.${row.automaticStatus}`);
    if (row.automaticSquad && this.selection()?.overflow) {
      place = `${place} · ${this.squadName(row.automaticSquad)}`;
    }
    return this.language.t('cwlSelection.movedByHand', { place });
  }

  /** Colour of a line-up status tag. */
  protected statusTone(status: CwlSelectionStatus): TagTone {
    return STATUS_TONES[status];
  }

  /** Parts of the score bar, out of 100 (penalties excluded). */
  protected scoreSegments(row: CwlSelectionPlayer): MeterSegment[] {
    return BAR_PARTS.map((part) => ({ value: row.breakdown[part], color: BAR_COLORS[part]! }));
  }
}
