import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { ScrollFade } from '../../../../shared/directives/scroll-fade';
import { BaseModeration } from './base-moderation';

/**
 * Base proposals (administrators): the bases members proposed, approved into the arsenal (and the
 * Telegram channel of their town hall) or rejected. `?status=approved|rejected` shows those decided.
 */
@Component({
  selector: 'crn-base-proposals-page',
  imports: [TranslatePipe, BaseModeration, PageHeader, ScrollFade],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page--fill' },
  templateUrl: './base-proposals-page.html',
})
export class BaseProposalsPage {
  /** `?status=approved|rejected`, bound by the router. */
  readonly status = input<string>();
}
