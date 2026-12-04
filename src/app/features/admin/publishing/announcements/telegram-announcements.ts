import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatTabsModule } from '@angular/material/tabs';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { PendingPublications } from '../../../../core/backend/pending-publications';
import { Icon } from '../../../../shared/components/icon/icon';
import { IconName } from '../../../../shared/components/icon/icon-names';
import { SwipeTabs } from '../../../../shared/directives/swipe-tabs';
import { AnnouncementDrafts } from './announcement-drafts';
import { AnnouncementHistory } from './announcement-history';
import { AnnouncementSettingsForm } from './announcement-settings-form';

export type AnnouncementsView = 'drafts' | 'history' | 'settings';

/** The views, by their name in the URL (`?view=history`); the first one is the default. */
export const ANNOUNCEMENTS_VIEWS: readonly { id: AnnouncementsView; icon: IconName }[] = [
  { id: 'drafts', icon: 'inbox' },
  { id: 'history', icon: 'history_edu' },
  { id: 'settings', icon: 'settings' },
];

/**
 * The announcements page (administrators), in three views so that none grows
 * with the others: the drafts waiting for a decision (looked at, captions changed, published or
 * discarded), the history of those published or discarded (a table paged by the backend), and the
 * kinds that get drafts. The view is in the URL (`?view=history`).
 */
@Component({
  selector: 'crn-telegram-announcements',
  imports: [
    MatTabsModule,
    RouterLink,
    SwipeTabs,
    TranslatePipe,
    AnnouncementDrafts,
    AnnouncementHistory,
    AnnouncementSettingsForm,
    Icon,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './telegram-announcements.html',
  styleUrl: './telegram-announcements.scss',
})
export class TelegramAnnouncements {
  protected readonly pending = inject(PendingPublications);
  protected readonly views = ANNOUNCEMENTS_VIEWS;

  /** `drafts` (default), `history` or `settings`: `?view=` of the page. */
  readonly view = input<string>();
  protected readonly current = computed<AnnouncementsView>(
    () => (ANNOUNCEMENTS_VIEWS.find((v) => v.id === this.view()) ?? ANNOUNCEMENTS_VIEWS[0]).id,
  );
}
