import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CLAN_CREST_URL } from '../../../core/api/clan-badge';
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

  protected readonly crest = CLAN_CREST_URL;
}
