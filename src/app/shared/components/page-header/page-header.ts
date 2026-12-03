import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { mascotPicture } from '../../../core/clans/site-clan';
import { ShownClans } from '../../../core/theme/clan-theme';
import { Mascot, MascotPose } from '../mascot/mascot';

/**
 * Scenes behind a page header, taken from the acts of the welcome page:
 * - `dusk`: ruins at dusk (the default);
 * - `war`: battlefield in flames;
 * - `army`: the warriors at sunset;
 * - `capital`: the sky above the clouds;
 * - `hall`: stone hall lit by torches;
 * - `candle`: candlelit room.
 */
export type PageScene = 'dusk' | 'war' | 'army' | 'capital' | 'hall' | 'candle';

/**
 * Scenic page header: a scene reaching the edges of the content area, with a kicker, the page
 * title in gold letters, a tagline and optional actions (projected content). A larger block can be
 * projected below the title with the `pageHero` attribute (e.g. the scoreboard of a battle).
 * The scenes are lit in the colours of the clan the site wears (`ClanTheme`: embers, glows, a
 * tint of the sky), and the mascot is that clan's (the main clan's when it has none).
 */
@Component({
  selector: 'crn-page-header',
  imports: [Mascot],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[attr.data-scene]': 'scene()',
    '[class.page-header--flush]': 'flush()',
    '[class.page-header--compact]': 'compact()',
  },
  templateUrl: './page-header.html',
  styleUrl: './page-header.scss',
})
export class PageHeader {
  readonly title = input.required<string>();
  readonly subtitle = input<string>();
  /** Short line above the title ("Cronache del fronte"). */
  readonly kicker = input<string>();
  readonly scene = input<PageScene>('dusk');
  /** Pose of the mascot standing on the right of the scene (wide headers only). */
  readonly mascot = input<MascotPose>();
  /**
   * The header already reaches the edges of its container (e.g. inside a `.page__scroll--bleed`
   * area), so it does not undo the paddings of the content area.
   */
  readonly flush = input(false, { transform: booleanAttribute });
  /**
   * Slim header for the pages people open to check something (dashboard, current war, CWL): smaller
   * title, no tagline and no mascot, so the data starts higher. The scene stays.
   */
  readonly compact = input(false, { transform: booleanAttribute });

  private readonly shown = inject(ShownClans);
  /** The clan of the mascot: the one the site wears, if it has a mascot; `null` = the main clan. */
  protected readonly mascotClan = computed(() => {
    const clan = this.shown.worn();
    const pose = this.mascot();
    return clan && pose && mascotPicture(clan, pose) ? clan : null;
  });
}
