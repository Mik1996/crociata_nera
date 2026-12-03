import { computed, Directive, input } from '@angular/core';
import { SiteClan } from '../../core/clans/site-clan';

/** What a clan's colours are made of. */
export type ClanColors = Pick<SiteClan, 'look' | 'colors'>;

/** Relative luminance of `#rrggbb` (0 black, 1 white). */
function luminance(color: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(color.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/**
 * Classes of a clan's look (`src/styles/_color-palette.scss`, `clan-looks`): `cn-look--<look>`, and
 * `cn-look--light` for a custom look with a light base (dark words on it). `null`, or a custom look
 * without colours: the main clan's preset (black).
 */
export function clanLookClasses(clan: ClanColors | null | undefined): string {
  if (!clan || (clan.look === 'custom' && !clan.colors)) return 'cn-look--black';
  const light = clan.look === 'custom' && luminance(clan.colors!.base) > 0.4 ? ' cn-look--light' : '';
  return `cn-look--${clan.look}${light}`;
}

/** The two colours of a custom look, for `--cn-look-base` and `--cn-look-accent`; `null` for presets. */
export function clanLookColors(clan: ClanColors | null | undefined): SiteClan['colors'] {
  return clan?.look === 'custom' ? clan.colors : null;
}

/**
 * Dresses an element in the colours of a clan: the `--cn-look-*` tokens of its look for everything
 * inside it (see {@link clanLookClasses}); a `custom` look gets the clan's two colours
 * (`--cn-look-base`, `--cn-look-accent`). `null`: the main clan's preset (black).
 */
@Directive({
  selector: '[crnClanLook]',
  host: {
    '[class]': 'classes()',
    '[style.--cn-look-base]': 'colors()?.base ?? null',
    '[style.--cn-look-accent]': 'colors()?.accent ?? null',
  },
})
export class ClanLook {
  readonly crnClanLook = input<ClanColors | null | undefined>(null);

  protected readonly colors = computed(() => clanLookColors(this.crnClanLook()));
  protected readonly classes = computed(() => clanLookClasses(this.crnClanLook()));
}
