/** Colour of a clan of the alliance: its mascot and the tones of its act on the welcome page. */
export type ClanLook = 'black' | 'red' | 'gold';

/** An allied clan of Crociata Nera, presented on the welcome page. */
export interface AlliedClan {
  tag: string;
  /** Shown while the clan is loading and in the mock data; the page uses the name from the API. */
  name: string;
  look: Exclude<ClanLook, 'black'>;
}

/** Colour of a clan of the alliance by tag: an allied clan's own, Crociata Nera's otherwise. */
export function clanLookOf(tag: string): ClanLook {
  return ALLIED_CLANS.find((c) => c.tag === tag)?.look ?? 'black';
}

/** Allied clans, in display order: the second CWL, then the parallel wars during the CWL. */
export const ALLIED_CLANS: readonly AlliedClan[] = [
  { tag: '#2JU8RPR2G', name: 'Crociata Rossa', look: 'red' },
  { tag: '#2RRYUGQYJ', name: "Crociata d'Oro", look: 'gold' },
];

/** A clan of the alliance: Crociata Nera (the main clan, `AppConfig.clanTag`) or an allied clan. */
export interface AllianceClan {
  tag: string;
  name: string;
  look: ClanLook;
}

/** The clans of the alliance in display order: the main one, then the allied clans. */
export function allianceClans(main: { tag: string; name: string }): AllianceClan[] {
  return [{ tag: main.tag, name: main.name, look: 'black' }, ...ALLIED_CLANS];
}

/**
 * The clan of the alliance asked by the address (`?clan=black|red|gold`, the colour of the clan);
 * the main clan when left out or unknown (the war detail: a war without `clan` is Crociata Nera's;
 * the other clan pages default to the user's own clan, `injectShownClan`).
 */
export function allianceClanOf(clans: readonly AllianceClan[], look: string | undefined): AllianceClan {
  return clans.find((c) => c.look === look) ?? clans[0]!;
}

/**
 * Query parameters of a clan page for a clan of the alliance (`?clan=black|red|gold`): always
 * explicit, as a page without them shows the user's own clan.
 */
export function allianceClanQuery(clanTag: string): Record<string, string> {
  return { clan: clanLookOf(clanTag) };
}
