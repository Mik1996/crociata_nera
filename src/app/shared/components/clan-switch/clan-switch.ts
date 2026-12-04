import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { AllianceClans } from '../../../core/clans/alliance-clans';
import { SiteClan } from '../../../core/clans/site-clan';
import { SegmentedControl, SegmentOption } from '../segmented-control/segmented-control';

/**
 * Short names of clans for narrow screens: their names without the words they all begin with
 * ("Crociata Nera", "Crociata Rossa" → "Nera", "Rossa"); a name made only of those words keeps them.
 */
export function shortClanNames(names: readonly string[]): string[] {
  const words = names.map((name) => name.trim().split(/\s+/));
  if (words.length < 2) return [...names];
  let common = 0;
  while (
    words.every((w) => common < w.length - 1 && w[common]!.toLowerCase() === words[0]![common]!.toLowerCase())
  ) {
    common++;
  }
  return words.map((w) => w.slice(common).join(' '));
}

/**
 * Choice of the clan of the alliance a clan page shows (dashboard, current war, war history, CWL,
 * Raid Weekends), in the colours of the clans: the clans followed now, and the shown one when it is
 * archived. The choice lives in the address (`?clan=<slug>`; without it, the user's own clan:
 * `PreferredClan`), so it survives a reload and can be shared; changing clan drops the other
 * parameters of the page (season, weekend…), which belong to the previous clan. The page reads it
 * with an input bound to the query parameter (`input(undefined, { alias: 'clan' })`) and
 * `injectShownClan`.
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
  private readonly clans = inject(AllianceClans);

  /** The clan shown now. */
  readonly clan = input.required<SiteClan>();

  protected readonly options = computed<SegmentOption<string>[]>(() => {
    const shown = this.clan();
    const offered = this.clans.active();
    const clans = offered.some((c) => c.tag === shown.tag) ? offered : [...offered, shown];
    const short = shortClanNames(clans.map((c) => c.name));
    return clans.map((c, i) => ({
      value: c.slug,
      label: c.name,
      // "Rossa", "d'Oro": the clans' own word, on phones.
      shortLabel: short[i] === c.name ? undefined : short[i],
      look: c,
    }));
  });
  protected readonly value = computed(() => this.clan().slug);

  protected choose(slug: string | undefined): void {
    if (!slug || slug === this.clan().slug) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      // Always explicit: without it the page would show the user's own clan.
      queryParams: { clan: slug },
    });
  }
}
