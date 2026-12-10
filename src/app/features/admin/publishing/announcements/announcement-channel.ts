import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Alert } from '../../../../shared/components/alert/alert';
import { Icon } from '../../../../shared/components/icon/icon';
import { Tag } from '../../../../shared/components/tag/tag';
import { TelegramAdminState } from '../telegram-admin-state';

/**
 * Where the announcements (or the live alerts) go, at the top of the announcements page (read only:
 * the channel is chosen on the Telegram page), or a warning when no channel gets them.
 */
@Component({
  selector: 'crn-announcement-channel',
  imports: [MatTooltipModule, RouterLink, TranslatePipe, Alert, Icon, Tag],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './announcement-channel.html',
  styleUrl: './announcement-channel.scss',
})
export class AnnouncementChannel {
  protected readonly state = inject(TelegramAdminState);
  /** Which channel: the announcements one (default) or the alerts one. */
  readonly purpose = input<'announcements' | 'alerts'>('announcements');
  protected readonly current = computed(() =>
    this.purpose() === 'alerts' ? this.state.alertsChat() : this.state.announcementsChat(),
  );
  /** Prefix of the texts: `telegramAdmin.announcementsChat` or `telegramAdmin.alertsChat`. */
  protected readonly texts = computed(() => `telegramAdmin.${this.purpose()}Chat`);
}
