import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LoadedAlliedClan } from '../../../../core/api/allied-clans';
import { Clan } from '../../../../core/models';
import { SiteIdentity } from '../../../../core/site/site-identity';
import { ScrollyAct } from '../../../../shared/scrolly/scrolly-act';
import { RecruitmentBanner } from '../../../recruitment/recruitment-banner';
import { ActHeading } from '../act-heading/act-heading';

/**
 * Last act, the call: the three mascots (Gold, Black and Red) under rays of light, then the
 * recruitment banner with the in-game links to join the main clan and its allied clans.
 */
@Component({
  selector: 'crn-act-call',
  imports: [TranslatePipe, ActHeading, RecruitmentBanner],
  changeDetection: ChangeDetectionStrategy.OnPush,
  hostDirectives: [{ directive: ScrollyAct, inputs: ['actId', 'actLabel', 'actLength'] }],
  templateUrl: './act-call.html',
  styleUrl: './act-call.scss',
})
export class ActCall {
  protected readonly site = inject(SiteIdentity);
  readonly clan = input.required<Clan>();
  /** Allied clans, recruiting next to the main clan. */
  readonly alliedClans = input<readonly LoadedAlliedClan[]>([]);
}
