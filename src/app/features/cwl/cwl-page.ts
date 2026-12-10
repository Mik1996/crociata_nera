import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatTableModule } from '@angular/material/table';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, of } from 'rxjs';
import { CocApiService } from '../../core/api/coc-api';
import { AuthService } from '../../core/backend/auth.service';
import { warLeagueIcon } from '../../core/game/clan-assets';
import { cwlOutcome, warLeagueLabel } from '../../core/game/war-leagues';
import { LanguageService } from '../../core/i18n/language.service';
import { LocalNumberPipe } from '../../core/i18n/locale-pipes';
import { ClanLeague, CwlPlayerStats, CwlRound } from '../../core/models';
import { SiteIdentity } from '../../core/site/site-identity';
import { periodLabel } from '../../core/utils/monthly-history';
import { warResult } from '../../core/utils/war-stats';
import { Altar3d } from '../../shared/altar-3d/altar-3d';
import { ClanSwitch } from '../../shared/components/clan-switch/clan-switch';
import { injectShownClan } from '../../shared/components/clan-switch/preferred-clan';
import { LoadState } from '../../shared/components/load-state/load-state';
import { PageHeader } from '../../shared/components/page-header/page-header';
import { PlayerCell } from '../../shared/components/player-cell/player-cell';
import { ResultBadge } from '../../shared/components/result-badge/result-badge';
import { Select, SelectOption } from '../../shared/components/select/select';
import { StarText } from '../../shared/components/star-text/star-text';
import { CWL_PLAYER_FILTERS } from '../../shared/components/table/clan-tables';
import { serverTable } from '../../shared/components/table/server-table';
import { Table } from '../../shared/components/table/table';
import { Tag } from '../../shared/components/tag/tag';
import { ScrollFade } from '../../shared/directives/scroll-fade';
import { TownHallIcon } from '../../shared/game/town-hall-icon';

/** Players honoured on the podium of the season. */
const PODIUM_SIZE = 3;

/**
 * Clan War League: the league of the season with its trophy on the 3D altar of the welcome page,
 * the clan's place and how the season ended (promoted, demoted, confirmed), the season's champions,
 * the 7 rounds, the group standings and the players' statistics, for a clan of the alliance
 * (`?clan=<slug>`; the user's own clan without it). Seasons are saved by the backend, so past ones stay
 * available; their league is recorded by the backend while they are played.
 */
@Component({
  selector: 'crn-cwl-page',
  imports: [
    Altar3d,
    StarText,
    Table,
    TranslatePipe,
    LocalNumberPipe,
    MatTableModule,
    PageHeader,
    LoadState,
    ResultBadge,
    ScrollFade,
    TownHallIcon,
    Tag,
    Select,
    PlayerCell,
    ClanSwitch,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page--fill' },
  templateUrl: './cwl-page.html',
  styleUrl: './cwl-page.scss',
})
export class CwlPage {
  private readonly api = inject(CocApiService);
  private readonly language = inject(LanguageService);
  /** Clan of the alliance asked by the address (`?clan=<slug>`; without it, the user's own). */
  readonly clanParam = input<string | undefined>(undefined, { alias: 'clan' });
  /** `undefined` while the user's own clan is worked out: nothing is read before. */
  protected readonly clan = injectShownClan(this.clanParam);
  /** Tag of the signed-in user's player: their row is highlighted. */
  protected readonly isMine = inject(AuthService).isMyPlayer;
  /** The main clan's badge when the season record has none or it fails to load. */
  protected readonly crestUrl = inject(SiteIdentity).crest.src;

  /** Badge URLs that failed to load: our clan falls back to its logo, the others are left out. */
  protected readonly failedBadges = signal<ReadonlySet<string>>(new Set());

  protected badgeFailed(url: string): void {
    this.failedBadges.update((failed) => new Set(failed).add(url));
  }

  protected readonly seasons = rxResource({
    params: () => this.clan()?.tag,
    stream: ({ params }) => this.api.getCwlSeasons(params),
  });
  protected readonly seasonList = computed(() =>
    this.seasons.hasValue() ? this.seasons.value() : [],
  );
  protected readonly seasonOptions = computed<SelectOption<string>[]>(() =>
    this.seasonList().map((s) => ({
      value: s.season,
      label: `${this.periodLabel(s.season)} · ${this.leagueText(s.league) ?? this.language.t('cwl.state.' + s.state)}`,
      image: warLeagueIcon(s.league?.name) ?? undefined,
    })),
  );

  /**
   * The clan as the game shows it now: its league is the one of the season in progress (when the
   * backend has not recorded it yet) and the one reached after the latest season. Optional: without
   * it the page simply does not tell those.
   */
  private readonly liveClan = rxResource({
    params: () => this.clan()?.tag,
    stream: ({ params }) => this.api.getClan(params).pipe(catchError(() => of(null))),
  });
  private readonly liveLeague = computed(() =>
    this.liveClan.hasValue() ? (this.liveClan.value()?.warLeague ?? null) : null,
  );

  /** Season asked by the address (`?season=2026-11`, links of the Telegram announcements). */
  readonly seasonParam = input<string | undefined>(undefined, { alias: 'season' });
  /**
   * Season chosen in the selector (forgotten when the clan changes); until the user picks one, the
   * season of the address (when the clan played it), otherwise the most recent one.
   */
  private readonly chosen = linkedSignal<string | undefined, string | null>({
    source: () => this.clan()?.tag,
    computation: () => null,
  });
  protected readonly selected = computed(() => {
    const asked = this.seasonParam();
    const list = this.seasonList();
    return this.chosen() ?? list.find((s) => s.season === asked)?.season ?? list[0]?.season;
  });

  protected readonly data = rxResource({
    params: () => {
      const season = this.selected();
      const clanTag = this.clan()?.tag;
      return season && clanTag ? { season, clanTag } : undefined;
    },
    stream: ({ params }) => this.api.getCwlSeason(params.season, params.clanTag),
  });
  protected readonly season = computed(() => (this.data.hasValue() ? this.data.value() : null));

  /** Position of the shown season in the list (0: the most recent). */
  private readonly seasonIndex = computed(() => {
    const s = this.season();
    return s ? this.seasonList().findIndex((item) => item.season === s.season) : -1;
  });

  /** League of the shown season: as recorded, or the clan's league now for the season in progress. */
  protected readonly league = computed<ClanLeague | null>(() => {
    const s = this.season();
    if (!s) return null;
    if (s.league) return s.league;
    return s.state !== 'ended' && this.seasonIndex() === 0 ? this.liveLeague() : null;
  });

  /** Promoted, demoted or confirmed, and in which league: from the league of the season after it. */
  protected readonly outcome = computed(() => {
    const s = this.season();
    const index = this.seasonIndex();
    if (!s || s.state !== 'ended' || index < 0) return null;
    const next = index > 0 ? this.seasonList()[index - 1].league : this.liveLeague();
    const kind = cwlOutcome(this.league(), next);
    return kind && next ? { kind, league: this.leagueText(next) ?? next.name } : null;
  });

  protected readonly leagueName = computed(() => this.leagueText(this.league()));
  /** Trophy of the league; `null` (no altar) when the league is unknown or has none (Titan, Legend). */
  protected readonly trophy = computed(() => warLeagueIcon(this.league()?.name));
  /** The 3D altar is on screen: the flat trophy steps aside (shown again while another one loads). */
  protected readonly altarReady = linkedSignal({ source: this.trophy, computation: () => false });

  /** The clan's season at a glance: place, wins, stars, attacks used. */
  protected readonly summary = computed(() => {
    const s = this.season();
    const own = s?.standings.find((row) => row.isOwn);
    if (!s || !own) return null;
    const played = s.rounds.filter((r) => r.war && r.war.state !== 'preparation').length;
    const attacks = s.players.reduce((sum, p) => sum + p.attacks, 0);
    const available = s.players.reduce((sum, p) => sum + p.wars, 0);
    return {
      rank: own.rank,
      clans: s.standings.length,
      wins: own.wins,
      played,
      rounds: s.rounds.length,
      stars: own.stars,
      destruction: own.destruction,
      attacksUsed: available ? Math.round((attacks / available) * 100) : null,
    };
  });

  /** The best players of the season by stars (then average stars), shown on the podium. */
  protected readonly champions = computed<CwlPlayerStats[]>(() =>
    (this.season()?.players ?? []).filter((p) => p.attacks > 0).slice(0, PODIUM_SIZE),
  );

  protected readonly standingColumns = ['rank', 'clan', 'wins', 'stars', 'destruction'];
  protected readonly playerColumns = [
    'index',
    'townHall',
    'name',
    'attacks',
    'stars',
    'averageStars',
    'threeStars',
    'destruction',
  ];

  protected readonly playerFilters = CWL_PLAYER_FILTERS;
  /** The clan's players in the season, filtered and paged by the backend. */
  protected readonly players = serverTable({
    params: () => {
      const season = this.selected();
      const clanTag = this.clan()?.tag;
      return season && clanTag ? { season, clanTag } : undefined;
    },
    load: (query, { season, clanTag }) => this.api.getCwlPlayersTable(season, query, clanTag),
  });

  protected readonly periodLabel = (season: string) => periodLabel(season, this.language.current());
  protected readonly result = (round: CwlRound) => (round.war ? warResult(round.war) : 'ongoing');

  /** League name in the language of the page (the API writes it in English). */
  private leagueText(league: ClanLeague | null | undefined): string | null {
    if (!league) return null;
    this.language.current();
    const label = warLeagueLabel(league.name);
    return label ? this.language.t(label.key, { division: label.division }).trim() : league.name;
  }

  protected changeSeason(season: string): void {
    this.chosen.set(season);
  }

  protected reload(): void {
    this.seasons.reload();
    this.data.reload();
  }
}
