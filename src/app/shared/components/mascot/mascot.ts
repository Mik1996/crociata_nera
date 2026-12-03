import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ClanLook } from '../../../core/config/alliance-clans';

/**
 * Poses of the main mascot, the clan's mascot (pictures in `public/images/crusader/`). The Red
 * and the Gold mascots of the allied clans only have `stand`.
 */
export type MascotPose = 'stand' | 'guard' | 'heart' | 'fist' | 'oath';

/** Widths of the pictures (1024 × 1536 originals, 2:3). */
const WIDTHS = [360, 640, 1024] as const;

/** Picture of a pose at a given width (`crusader-stand-640`, `crusader-red-stand-640`…). */
export function mascotImage(pose: MascotPose, width: (typeof WIDTHS)[number] = 640, look: ClanLook = 'black'): string {
  const name = look === 'black' ? pose : `${look}-${pose}`;
  return `images/crusader/crusader-${name}-${width}.webp`;
}

/**
 * The main mascot ("Crociato Nero"), the clan's own character, in one of his poses: a glow
 * behind him (colour from `--mascot-glow`), a slow breathing and a fog veil at his feet.
 *
 * The parent places and sizes the host (2:3 box) and drives the entrance with `--mascot-in`
 * (0 hidden in the fog, 1 fully visible), usually from the act's progress. Decorative: no alt text.
 */
@Component({
  selector: 'crn-mascot',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './mascot.html',
  styleUrl: './mascot.scss',
  host: { 'aria-hidden': 'true', '[attr.data-pose]': 'pose()', '[attr.data-look]': 'look()' },
})
export class Mascot {
  readonly pose = input.required<MascotPose>();
  /** main mascot (Crociata Nera) or the mascot of an allied clan. */
  readonly look = input<ClanLook>('black');
  /** Displayed width, for the browser's choice among the picture sizes. */
  readonly sizes = input('min(60vh, 70vw)');
  /** First picture on screen: loaded at once instead of lazily. */
  readonly priority = input(false);

  protected readonly src = computed(() => mascotImage(this.pose(), 640, this.look()));
  protected readonly srcset = computed(() =>
    WIDTHS.map((w) => `${mascotImage(this.pose(), w, this.look())} ${w}w`).join(', '),
  );
}
