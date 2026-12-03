import { computed, inject, Injectable, Signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { CocApiService } from '../../../core/api/coc-api';
import { AuthService } from '../../../core/backend/auth.service';
import { AllianceClan } from '../../../core/config/alliance-clans';
import { injectAllianceClans } from './clan-switch';

/**
 * The clan of the alliance the clan pages show when the address does not ask for one: the first of
 * Crociata Nera, Rossa and d'Oro (in this order) where the signed-in user has a verified account;
 * Crociata Nera for everybody else (guests, administrators without accounts in the clans, the demo).
 * The accounts' clans come from `GET /auth/me/memberships`, read once per set of linked accounts.
 */
@Injectable({ providedIn: 'root' })
export class PreferredClan {
  private readonly auth = inject(AuthService);
  private readonly api = inject(CocApiService);
  private readonly clans = injectAllianceClans();

  private readonly memberships = rxResource({
    params: () => {
      const tags = [...this.auth.playerTags()].sort();
      return tags.length ? tags.join(',') : undefined;
    },
    // A failure leaves the main clan: the pages must not wait for ever.
    stream: () => this.api.getMemberships().pipe(catchError(() => of([]))),
  });

  /** `undefined` while the clans of the user's accounts are being read. */
  readonly clan: Signal<AllianceClan | undefined> = computed(() => {
    if (this.auth.playerTags().size === 0) return this.clans[0];
    if (!this.memberships.hasValue()) return undefined;
    const inClans = new Set(this.memberships.value().map((m) => m.clanTag));
    return this.clans.find((c) => inClans.has(c.tag)) ?? this.clans[0];
  });
}

/**
 * The clan a clan page shows: the one asked by the address (`?clan=black|red|gold`), otherwise the
 * user's {@link PreferredClan} — `undefined` while it is being worked out, so the page waits instead
 * of loading another clan first. Call in an injection context with the page's `clan` input.
 */
export function injectShownClan(asked: () => string | undefined): Signal<AllianceClan | undefined> {
  const clans = injectAllianceClans();
  const preferred = inject(PreferredClan);
  return computed(() => clans.find((c) => c.look === asked()) ?? preferred.clan());
}
