import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { BUILD_LOGO_URL } from '../../../core/site/site-info';
import { SiteIdentity } from '../../../core/site/site-identity';
import { Mascot, MascotPose } from '../../../shared/components/mascot/mascot';

/**
 * Game-style panel that frames the account forms (sign in, sign up, password, email check), with the
 * main mascot in poses chosen by the page: one on each side of the panel on wide screens (the
 * right one mirrored, both facing it), only the first rising behind its banner (in place of the
 * crest) on narrow ones.
 */
@Component({
  selector: 'crn-auth-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './auth-panel.html',
  styleUrl: './auth-panel.scss',
  imports: [Mascot],
})
export class AuthPanel {
  readonly heading = input.required<string>();
  readonly subtitle = input<string>();
  /** Pose of the mascot standing by the panel; none without it. */
  readonly pose = input<MascotPose>();
  /** Pose of the mascot on the right of the panel (wide screens only); the same as `pose` without it. */
  readonly sidePose = input<MascotPose>();

  protected readonly rightPose = computed(() => this.sidePose() ?? this.pose());

  /** The logo of the site on the banner (the build's crowned helmet without one). */
  protected readonly crest = computed(() => {
    const logo = this.site.logo();
    return logo
      ? { src: logo.src, srcset: logo.srcset, width: logo.width, height: logo.height }
      : { src: BUILD_LOGO_URL, srcset: null, width: 351, height: 512 };
  });
  private readonly site = inject(SiteIdentity);
}
