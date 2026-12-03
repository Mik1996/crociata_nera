import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { AllianceClans } from '../../../core/clans/alliance-clans';
import { mascotPicture, MascotPose, SiteClan } from '../../../core/clans/site-clan';

export type { MascotPose } from '../../../core/clans/site-clan';

/**
 * A clan's mascot (the main clan's by default: the site's own character) in one of its poses, from
 * the pictures of the clan (`GET /clans`; a missing pose shows the standing one, a clan without a
 * mascot shows nothing): a glow behind it (colour from `--mascot-glow`), a slow breathing and a fog
 * veil at its feet.
 *
 * The parent places and sizes the host (2:3 box) and drives the entrance with `--mascot-in`
 * (0 hidden in the fog, 1 fully visible), usually from the act's progress. Decorative: no alt text.
 */
@Component({
  selector: 'crn-mascot',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './mascot.html',
  styleUrl: './mascot.scss',
  host: { 'aria-hidden': 'true', '[attr.data-pose]': 'pose()' },
})
export class Mascot {
  private readonly clans = inject(AllianceClans);

  readonly pose = input.required<MascotPose>();
  /** The clan whose mascot is drawn; the main clan without it. */
  readonly clan = input<SiteClan | null>(null);
  /** Displayed width, for the browser's choice among the picture sizes. */
  readonly sizes = input('min(60vh, 70vw)');
  /** First picture on screen: loaded at once instead of lazily. */
  readonly priority = input(false);

  protected readonly picture = computed(() =>
    mascotPicture(this.clan() ?? this.clans.main(), this.pose()),
  );
}
