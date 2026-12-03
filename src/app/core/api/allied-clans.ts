import { computed, Signal } from '@angular/core';
import { ALLIED_CLANS, AlliedClan } from '../config/alliance-clans';
import { Clan } from '../models';
import { injectPublicClans } from './public-clans';

/** An allied clan with its data from the Clash of Clans API. */
export interface LoadedAlliedClan {
  allied: AlliedClan;
  clan: Clan;
}

/**
 * The allied clans read so far, in display order (from the public data of the clans): a clan
 * that cannot be read is simply left out. Call in an injection context (e.g. a component field).
 */
export function injectAlliedClans(): Signal<LoadedAlliedClan[]> {
  const publicClans = injectPublicClans();
  return computed(() => {
    const alliedClans = publicClans.hasValue() ? publicClans.value().alliedClans : [];
    return ALLIED_CLANS.flatMap((allied) => {
      const clan = alliedClans.find((c) => c.tag === allied.tag);
      return clan ? [{ allied, clan }] : [];
    });
  });
}
