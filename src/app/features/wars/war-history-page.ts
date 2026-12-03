import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatSortModule } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { AllianceClans } from '../../core/clans/alliance-clans';
import { LocalDatePipe, LocalNumberPipe } from '../../core/i18n/locale-pipes';
import { WarHistoryRow } from '../../core/models';
import { WarService } from '../../core/services/war.service';
import { ClanSwitch } from '../../shared/components/clan-switch/clan-switch';
import { injectShownClan } from '../../shared/components/clan-switch/preferred-clan';
import { KpiCard } from '../../shared/components/kpi-card/kpi-card';
import { LoadState } from '../../shared/components/load-state/load-state';
import { PageHeader } from '../../shared/components/page-header/page-header';
import { ResultBadge } from '../../shared/components/result-badge/result-badge';
import { WAR_HISTORY_FILTERS } from '../../shared/components/table/clan-tables';
import { serverTable } from '../../shared/components/table/server-table';
import { Table } from '../../shared/components/table/table';
import { ScrollFade } from '../../shared/directives/scroll-fade';

@Component({
  selector: 'crn-war-history-page',
  imports: [
    LocalDatePipe,
    LocalNumberPipe,
    TranslatePipe,
    RouterLink,
    MatTableModule,
    MatSortModule,
    PageHeader,
    LoadState,
    KpiCard,
    ResultBadge,
    ScrollFade,
    Table,
    ClanSwitch,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page--fill' },
  templateUrl: './war-history-page.html',
  styleUrl: './war-history-page.scss',
})
export class WarHistoryPage {
  private readonly wars = inject(WarService);
  private readonly router = inject(Router);
  private readonly clans = inject(AllianceClans);

  /** Clan of the alliance asked by the address (`?clan=<slug>`; without it, the user's own). */
  readonly clanParam = input<string | undefined>(undefined, { alias: 'clan' });
  /** `undefined` while the user's own clan is worked out: nothing is read before. */
  protected readonly clan = injectShownClan(this.clanParam);
  /** Query parameters of the page of a war of the clan shown. */
  protected readonly warQuery = computed(() => {
    const clan = this.clan();
    return clan ? this.clans.query(clan.tag) : {};
  });

  /** Ended wars of the clan, filtered, sorted and paged by the backend, with the record of every war. */
  protected readonly history = serverTable({
    params: () => this.clan()?.tag,
    load: (query, clanTag) => this.wars.getHistoryTable(query, clanTag),
  });
  protected readonly columns = ['date', 'opponent', 'teamSize', 'result', 'stars', 'destruction'];
  protected readonly filters = WAR_HISTORY_FILTERS;

  protected open(row: WarHistoryRow): void {
    void this.router.navigate(['/wars', row.id], { queryParams: this.warQuery() });
  }
}
