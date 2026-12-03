import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatTableModule } from '@angular/material/table';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import type { ChartData } from 'chart.js';
import { APP_CONFIG } from '../../../core/config/app-config';
import { allianceClanQuery } from '../../../core/config/alliance-clans';
import { GAME_ICONS } from '../../../core/game/game-assets';
import { LanguageService } from '../../../core/i18n/language.service';
import { LocalDatePipe, LocalNumberPipe } from '../../../core/i18n/locale-pipes';
import { PlayerStats } from '../../../core/models';
import { PlayerService } from '../../../core/services/player.service';
import { ThemeService } from '../../../core/theme/theme.service';
import { efficiency } from '../../../core/utils/war-stats';
import {
    barSeries,
    baseChartOptions,
    chartChrome,
    lineSeries,
    shortDateLabel,
} from '../../../shared/charts/chart-theme';
import { ChartCanvas } from '../../../shared/charts/chart-canvas';
import { KpiCard } from '../../../shared/components/kpi-card/kpi-card';
import { ResultBadge } from '../../../shared/components/result-badge/result-badge';
import { allianceClanNames, playerWarsFilters } from '../../../shared/components/table/clan-tables';
import { allianceTagTone, Tag } from '../../../shared/components/tag/tag';
import { serverTable } from '../../../shared/components/table/server-table';
import { Table } from '../../../shared/components/table/table';

/** War performance of a player: KPIs, charts and war-by-war table (from the archived wars). */

@Component({
  selector: 'crn-player-war-stats',
  imports: [
    Table,
    LocalDatePipe,
    LocalNumberPipe,
    TranslatePipe,
    RouterLink,
    MatTableModule,
    ChartCanvas,
    KpiCard,
    ResultBadge,
    Tag,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './player-war-stats.html',
  styleUrl: './player-war-stats.scss',
})
export class PlayerWarStats {
  protected readonly GAME_ICONS = GAME_ICONS;

  private readonly language = inject(LanguageService);
  private readonly theme = inject(ThemeService);

  /** War stats of the player over the analysed window. */
  readonly stats = input.required<PlayerStats>();

  protected readonly efficiency = computed(() => efficiency(this.stats()));

  protected readonly columns = [
    'date',
    'clan',
    'opponent',
    'result',
    'mapPosition',
    'attacks',
    'stars',
    'averageDestruction',
  ];
  private readonly config = inject(APP_CONFIG);
  /** Names of the clans of the alliance by tag: the wars may be of any of them. */
  protected readonly clanNames = allianceClanNames({
    tag: this.config.clanTag,
    name: this.config.clanName,
  });
  protected readonly filters = playerWarsFilters(this.clanNames);
  protected readonly clanTone = allianceTagTone;
  /** Query parameters of the page of a war of a clan of the alliance. */
  protected readonly clanQuery = allianceClanQuery;
  private readonly players = inject(PlayerService);
  /** The player's wars, most recent first, filtered, sorted and paged by the backend. */
  protected readonly wars = serverTable({
    params: () => this.stats().tag,
    load: (query, tag) => this.players.getPlayerWarsTable(tag, query),
  });

  private readonly labels = computed(() =>
    this.stats().history.map(
      (p) => `${shortDateLabel(p.date, this.language.current())} · ${p.opponent}`,
    ),
  );

  /** Chart colours of the current theme. */
  private readonly chrome = computed(() => chartChrome(this.theme.current()));

  protected readonly starsOptions = computed(() =>
    baseChartOptions<'bar'>(this.chrome(), { min: 0, max: 6, legend: false }),
  );
  protected readonly starsData = computed<ChartData<'bar', number[]>>(() => ({
    labels: this.labels(),
    datasets: [
      barSeries(
        this.language.t('player.seriesStars'),
        this.stats().history.map((p) => p.stars),
        this.chrome().series1,
        this.chrome(),
      ),
    ],
  }));

  protected readonly destructionOptions = computed(() =>
    baseChartOptions(this.chrome(), { min: 0, max: 100, suffix: '%', legend: false }),
  );
  protected readonly destructionData = computed<ChartData<'line', number[]>>(() => ({
    labels: this.labels(),
    datasets: [
      lineSeries(
        this.language.t('player.seriesDestruction'),
        this.stats().history.map((p) => p.averageDestruction),
        this.chrome().series1,
        this.chrome(),
        this.chrome().series1Fill,
      ),
    ],
  }));
}
