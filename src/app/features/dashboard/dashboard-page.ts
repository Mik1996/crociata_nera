import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LocalNumberPipe } from '../../core/i18n/locale-pipes';
import { MemberStatsRow } from '../../core/models';
import { PlayerService } from '../../core/services/player.service';
import { efficiency, rankPerformers } from '../../core/utils/war-stats';
import { ClanSwitch } from '../../shared/components/clan-switch/clan-switch';
import { injectShownClan } from '../../shared/components/clan-switch/preferred-clan';
import { Icon } from '../../shared/components/icon/icon';
import { LoadState } from '../../shared/components/load-state/load-state';
import { PageHeader } from '../../shared/components/page-header/page-header';
import { ScrollFade } from '../../shared/directives/scroll-fade';
import { ClanLatestWar } from './components/clan-latest-war';
import { ClanWarTrend } from './components/clan-war-trend';

/** Number of players in each ranking. */
const RANKING_SIZE = 5;

/**
 * Overview of a clan of the alliance (`?clan=black|red|gold`; without it, the user's own): its latest war
 * with the KPIs, the best and worst performers among its members, the trend of its last wars.
 */
@Component({
  selector: 'crn-dashboard-page',
  imports: [
    LocalNumberPipe,
    TranslatePipe,
    RouterLink,
    MatButtonModule,
    Icon,
    PageHeader,
    LoadState,
    ScrollFade,
    ClanSwitch,
    ClanLatestWar,
    ClanWarTrend,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page--fill' },
  templateUrl: './dashboard-page.html',
  styleUrl: './dashboard-page.scss',
})
export class DashboardPage {
  private readonly players = inject(PlayerService);
  /** Clan of the alliance asked by the address (`?clan=black|red|gold`; without it, the user's own). */
  readonly clanParam = input<string | undefined>(undefined, { alias: 'clan' });
  /** `undefined` while the user's own clan is worked out: its sections wait. */
  protected readonly clan = injectShownClan(this.clanParam);

  // Each section has its own resource: an error in one does not block the others.
  protected readonly members = rxResource({
    stream: () => this.players.getAllianceMembersStats(),
  });

  // --- Ranking (members of the clan chosen) ---------------------------------
  // The members of the three clans are read once: changing clan filters them.
  private readonly ranking = computed(() => {
    const clanTag = this.clan()?.tag;
    const members = this.members.hasValue() ? this.members.value() : [];
    return rankPerformers(members.filter((m) => m.clanTag === clanTag));
  });
  protected readonly best = computed(() => this.ranking().slice(0, RANKING_SIZE));
  protected readonly worst = computed(() => this.ranking().slice(-RANKING_SIZE).reverse());
  protected readonly efficiency = (s: MemberStatsRow) => efficiency(s);
  protected readonly rankings = computed(() => [
    {
      title: 'dashboard.best',
      icon: 'emoji_events' as const,
      entries: this.best(),
      modifier: 'top',
    },
    {
      title: 'dashboard.worst',
      icon: 'trending_down' as const,
      entries: this.worst(),
      modifier: 'flop',
    },
  ]);
}
