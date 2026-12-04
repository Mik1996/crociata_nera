import { computed, inject, Injectable, Signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { CocApiService } from '../../../core/api/coc-api';
import { AuthService } from '../../../core/backend/auth.service';
import { AllianceClans } from '../../../core/clans/alliance-clans';
import { SiteClan } from '../../../core/clans/site-clan';
import { wearShownClan } from '../../../core/theme/clan-theme';

/**
 * The clan of the alliance the clan pages show when the address does not ask for one: the first
 * clan followed now (in the order of the alliance, the main one first) where the signed-in user has
 * a verified account; the main clan for everybody else (guests, administrators without accounts in
 * the clans, the demo). The accounts' clans come from `GET /auth/me/memberships`, read once per set
 * of linked accounts.
 */
@Injectable({ providedIn: 'root' })
export class PreferredClan {
  private readonly auth = inject(AuthService);
  private readonly api = inject(CocApiService);
  private readonly clans = inject(AllianceClans);

  private readonly memberships = rxResource({
    params: () => {
      const tags = [...this.auth.playerTags()].sort();
      return tags.length ? tags.join(',') : undefined;
    },
    // A failure leaves the main clan: the pages must not wait for ever.
    stream: () => this.api.getMemberships().pipe(catchError(() => of([]))),
  });

  /** `undefined` while the clans of the alliance or of the user's accounts are being read. */
  readonly clan: Signal<SiteClan | undefined> = computed(() => {
    if (!this.clans.loaded()) return undefined;
    if (this.auth.playerTags().size === 0) return this.clans.main();
    if (!this.memberships.hasValue()) return undefined;
    const inClans = new Set(this.memberships.value().map((m) => m.clanTag));
    return this.clans.active().find((c) => inClans.has(c.tag)) ?? this.clans.main();
  });
}

/**
 * The clan a clan page shows: the one asked by the address (`?clan=<slug>`, archived clans too),
 * otherwise the user's {@link PreferredClan} — `undefined` while it is being worked out, so the page
 * waits instead of loading another clan first. The site wears its colours while the page lives
 * ({@link wearShownClan}). Call in an injection context with the page's `clan` input.
 */
export function injectShownClan(asked: () => string | undefined): Signal<SiteClan | undefined> {
  const clans = inject(AllianceClans);
  const preferred = inject(PreferredClan);
  const shown = computed(() => {
    const slug = asked();
    if (slug && !clans.loaded()) return undefined;
    return clans.bySlug(slug) ?? preferred.clan();
  });
  wearShownClan(shown);
  return shown;
}
