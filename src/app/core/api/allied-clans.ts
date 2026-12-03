import { computed, inject, Signal } from '@angular/core';
import { AllianceClans } from '../clans/alliance-clans';
import { SiteClan } from '../clans/site-clan';
import { Clan } from '../models';
import { injectPublicClans } from './public-clans';

/** An allied clan (a clan of the alliance other than the main one) with its data from the game. */
export interface LoadedAlliedClan {
  allied: SiteClan;
  clan: Clan;
}

/**
 * The allied clans followed now, in their order, read so far (from the public data of the clans):
 * a clan that cannot be read is simply left out. Call in an injection context (e.g. a component
 * field).
 */
export function injectAlliedClans(): Signal<LoadedAlliedClan[]> {
  const publicClans = injectPublicClans();
  const clans = inject(AllianceClans);
  return computed(() => {
    const alliedClans = publicClans.hasValue() ? publicClans.value().alliedClans : [];
    return clans
      .active()
      .filter((allied) => !allied.main)
      .flatMap((allied) => {
        const clan = alliedClans.find((c) => c.tag === allied.tag);
        return clan ? [{ allied, clan }] : [];
      });
  });
}
