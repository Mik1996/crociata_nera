import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { ScrollFade } from '../../../../shared/directives/scroll-fade';
import { TelegramAdminState } from '../telegram-admin-state';
import { AnnouncementChannel } from './announcement-channel';
import { TelegramAnnouncements } from './telegram-announcements';

/**
 * Announcements (administrators): where they go on Telegram (or why they cannot go), then the
 * drafts prepared by the backend, the history, the kinds that get drafts and the live alerts of their
 * own channel (`?view=`).
 */
@Component({
  selector: 'crn-announcements-page',
  imports: [TranslatePipe, AnnouncementChannel, PageHeader, ScrollFade, TelegramAnnouncements],
  providers: [TelegramAdminState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page--fill' },
  templateUrl: './announcements-page.html',
})
export class AnnouncementsPage {
  /** `?view=history|settings|alerts`, bound by the router. */
  readonly view = input<string>();
}
