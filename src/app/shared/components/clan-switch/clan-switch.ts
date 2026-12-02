import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { APP_CONFIG } from '../../../core/config/app-config';
import { CrusadeClan, CrusadeOrder, crusadeClans } from '../../../core/config/sister-clans';
import { SegmentedControl, SegmentOption } from '../segmented-control/segmented-control';

/** The clans of the Crusade, the main one first. Call in an injection context. */
export function injectCrusadeClans(): CrusadeClan[] {
  const config = inject(APP_CONFIG);
  return crusadeClans({ tag: config.clanTag, name: config.clanName });
}

/**
 * Choice of the clan of the Crusade a clan page shows (dashboard, current war, war history, CWL,
 * Raid Weekends), in the colours of the clans. The choice lives in the address
 * (`?clan=black|red|gold`; without it, the user's own clan: `PreferredClan`), so it survives a
 * reload and can be shared; changing clan drops the other parameters of the page (season,
 * weekend…), which belong to the previous clan. The page reads it with an input bound to the query
 * parameter (`input(undefined, { alias: 'clan' })`) and `injectShownClan`.
 */
@Component({
  selector: 'crn-clan-switch',
  imports: [SegmentedControl, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './clan-switch.html',
  styleUrl: './clan-switch.scss',
})
export class ClanSwitch {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly clans = injectCrusadeClans();

  /** The clan shown now. */
  readonly clan = input.required<CrusadeClan>();

  protected readonly options: SegmentOption<CrusadeOrder>[] = this.clans.map((c) => ({
    value: c.order,
    label: c.name,
    // "Rossa", "d'Oro": the clans' own word, on phones.
    shortLabel: c.name.replace(/^Crociata\s+/i, ''),
    tone: `clan-${c.order}`,
  }));
  protected readonly value = computed(() => this.clan().order);

  protected choose(order: CrusadeOrder | undefined): void {
    if (!order || order === this.clan().order) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      // Always explicit: without it the page would show the user's own clan.
      queryParams: { clan: order },
    });
  }
}
