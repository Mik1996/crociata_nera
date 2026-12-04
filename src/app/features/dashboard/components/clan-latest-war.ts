import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { AllianceClans } from '../../../core/clans/alliance-clans';
import { SiteClan } from '../../../core/clans/site-clan';
import { GAME_ICONS } from '../../../core/game/game-assets';
import { LocalNumberPipe } from '../../../core/i18n/locale-pipes';
import { WarService } from '../../../core/services/war.service';
import { computeWarKpi } from '../../../core/utils/war-stats';
import { Icon } from '../../../shared/components/icon/icon';
import { KpiCard } from '../../../shared/components/kpi-card/kpi-card';
import { LoadState } from '../../../shared/components/load-state/load-state';
import { WarSummary } from '../../wars/components/war-summary';

/**
 * The war in progress of a clan of the alliance, or its last ended one, with its KPIs (the clan
 * chosen on the dashboard).
 */
@Component({
  selector: 'crn-clan-latest-war',
  imports: [
    LocalNumberPipe,
    TranslatePipe,
    RouterLink,
    MatButtonModule,
    Icon,
    KpiCard,
    LoadState,
    WarSummary,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './clan-latest-war.html',
  styleUrl: './clan-latest-war.scss',
})
export class ClanLatestWar {
  protected readonly GAME_ICONS = GAME_ICONS;

  private readonly wars = inject(WarService);

  readonly clan = input.required<SiteClan>();

  protected readonly latest = rxResource({
    params: () => this.clan().tag,
    stream: ({ params }) => this.wars.getLatestWar(params),
  });
  protected readonly war = computed(() => (this.latest.hasValue() ? this.latest.value() : null));
  /** A war in preparation or on its battle day (without a war, the title speaks of the latest). */
  protected readonly inProgress = computed(() => {
    const w = this.war();
    return !!w && w.state !== 'ended';
  });
  protected readonly kpi = computed(() => {
    const w = this.war();
    return w?.hasDetails ? computeWarKpi(w) : null;
  });
  /** Query parameters of the clan pages for this clan. */
  protected readonly clanQuery = computed(() => this.clans.query(this.clan().tag));
  private readonly clans = inject(AllianceClans);
}
