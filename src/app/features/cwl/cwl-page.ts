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
import { CocApiService } from '../../core/api/coc-api';
import { AuthService } from '../../core/backend/auth.service';
import { LanguageService } from '../../core/i18n/language.service';
import { LocalNumberPipe } from '../../core/i18n/locale-pipes';
import { CwlRound } from '../../core/models';
import { periodLabel } from '../../core/utils/monthly-history';
import { warResult } from '../../core/utils/war-stats';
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
import { SiteIdentity } from '../../core/site/site-identity';

/**
 * Clan War League: group standings, the clan's 7 rounds and the players' statistics of a
 * season, for a clan of the alliance (`?clan=<slug>`; the main clan without it). Seasons are
 * saved by the backend, so past ones stay available.
 */

@Component({
  selector: 'crn-cwl-page',
  imports: [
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
      label: `${this.periodLabel(s.season)} · ${this.language.t('cwl.state.' + s.state)}`,
    })),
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

  protected changeSeason(season: string): void {
    this.chosen.set(season);
  }

  protected reload(): void {
    this.seasons.reload();
    this.data.reload();
  }
}
