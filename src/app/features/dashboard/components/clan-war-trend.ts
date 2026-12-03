import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '@ngx-translate/core';
import type { ChartData } from 'chart.js';
import { AllianceClan } from '../../../core/config/alliance-clans';
import { LanguageService } from '../../../core/i18n/language.service';
import { WarService } from '../../../core/services/war.service';
import { ThemeService } from '../../../core/theme/theme.service';
import { clanTrend } from '../../../core/utils/war-stats';
import { ChartCanvas } from '../../../shared/charts/chart-canvas';
import {
  barSeries,
  baseChartOptions,
  chartChrome,
  lineSeries,
  shortDateLabel,
} from '../../../shared/charts/chart-theme';
import { LoadState } from '../../../shared/components/load-state/load-state';

/** Number of wars shown in the trend charts. */
const CHART_WARS = 15;

/**
 * Trend of the last wars of a clan of the alliance (stars, attacks used, destruction): the clan
 * chosen on the dashboard.
 */
@Component({
  selector: 'crn-clan-war-trend',
  imports: [TranslatePipe, ChartCanvas, LoadState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './clan-war-trend.html',
  styleUrl: './clan-war-trend.scss',
})
export class ClanWarTrend {
  private readonly wars = inject(WarService);
  private readonly language = inject(LanguageService);
  private readonly theme = inject(ThemeService);

  readonly clan = input.required<AllianceClan>();

  protected readonly history = rxResource({
    params: () => this.clan().tag,
    stream: ({ params }) => this.wars.getHistory(params),
  });

  protected readonly trend = computed(() =>
    clanTrend(this.history.hasValue() ? this.history.value().slice(0, CHART_WARS) : []),
  );
  private readonly labels = computed(() =>
    this.trend().map((p) => `${shortDateLabel(p.date, this.language.current())} · ${p.opponent}`),
  );

  /** Chart colours of the current theme. */
  private readonly chrome = computed(() => chartChrome(this.theme.current()));

  protected readonly starsOptions = computed(() => baseChartOptions(this.chrome(), { min: 0 }));
  protected readonly starsData = computed<ChartData<'line', number[]>>(() => ({
    labels: this.labels(),
    datasets: [
      lineSeries(
        this.language.t('dashboard.seriesStarsEarned'),
        this.trend().map((p) => p.stars),
        this.chrome().series1,
        this.chrome(),
      ),
      lineSeries(
        this.language.t('dashboard.seriesStarsConceded'),
        this.trend().map((p) => p.starsConceded),
        this.chrome().series2,
        this.chrome(),
      ),
    ],
  }));

  protected readonly participationOptions = computed(() =>
    baseChartOptions<'bar'>(this.chrome(), { min: 0, max: 100, suffix: '%', legend: false }),
  );
  protected readonly participationData = computed<ChartData<'bar', number[]>>(() => ({
    labels: this.labels(),
    datasets: [
      barSeries(
        this.language.t('dashboard.seriesAttacksUsed'),
        this.trend().map((p) => p.participation),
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
        this.language.t('dashboard.seriesDestruction'),
        this.trend().map((p) => p.destruction),
        this.chrome().series1,
        this.chrome(),
        this.chrome().series1Fill,
      ),
    ],
  }));
}
