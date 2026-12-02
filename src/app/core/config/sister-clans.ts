/** Colour of a clan of the Crusade: its Crusader and the tones of its act on the welcome page. */
export type CrusadeOrder = 'black' | 'red' | 'gold';

/** A sister clan of Crociata Nera, presented on the welcome page. */
export interface SisterClan {
  tag: string;
  /** Shown while the clan is loading and in the mock data; the page uses the name from the API. */
  name: string;
  order: Exclude<CrusadeOrder, 'black'>;
}

/** Colour of a clan of the Crusade by tag: a sister clan's own, Crociata Nera's otherwise. */
export function crusadeOrderOf(tag: string): CrusadeOrder {
  return SISTER_CLANS.find((c) => c.tag === tag)?.order ?? 'black';
}

/** Sister clans, in display order: the second CWL, then the parallel wars during the CWL. */
export const SISTER_CLANS: readonly SisterClan[] = [
  { tag: '#2JU8RPR2G', name: 'Crociata Rossa', order: 'red' },
  { tag: '#2RRYUGQYJ', name: "Crociata d'Oro", order: 'gold' },
];

/** A clan of the Crusade: Crociata Nera (the main clan, `AppConfig.clanTag`) or a sister clan. */
export interface CrusadeClan {
  tag: string;
  name: string;
  order: CrusadeOrder;
}

/** The clans of the Crusade in display order: the main one, then the sister clans. */
export function crusadeClans(main: { tag: string; name: string }): CrusadeClan[] {
  return [{ tag: main.tag, name: main.name, order: 'black' }, ...SISTER_CLANS];
}

/**
 * The clan of the Crusade asked by the address (`?clan=black|red|gold`, the colour of the clan);
 * the main clan when left out or unknown (the war detail: a war without `clan` is Crociata Nera's;
 * the other clan pages default to the user's own clan, `injectShownClan`).
 */
export function crusadeClanOf(clans: readonly CrusadeClan[], order: string | undefined): CrusadeClan {
  return clans.find((c) => c.order === order) ?? clans[0]!;
}

/**
 * Query parameters of a clan page for a clan of the Crusade (`?clan=black|red|gold`): always
 * explicit, as a page without them shows the user's own clan.
 */
export function crusadeClanQuery(clanTag: string): Record<string, string> {
  return { clan: crusadeOrderOf(clanTag) };
}
