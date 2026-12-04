import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { PendingPublications } from '../../../core/backend/pending-publications';
import { TelegramAdminService } from '../../../core/backend/telegram-admin.service';
import { Icon } from '../../../shared/components/icon/icon';
import { IconName } from '../../../shared/components/icon/icon-names';
import { PageHeader } from '../../../shared/components/page-header/page-header';
import { ScrollFade } from '../../../shared/directives/scroll-fade';
import { ANNOUNCEMENTS_PURPOSE } from '../publishing/telegram-admin-state';

/** Something waiting for an administrator: a link to the page where it is done. */
export interface AdminTask {
  id:
    | 'bases'
    | 'announcements'
    | 'telegramOff'
    | 'noAnnouncementsChannel'
    | 'failedPosts'
    | 'waitingPosts';
  path: string;
  icon: IconName;
  /** Count shown big (absent for a state such as "Telegram is off"). */
  count?: number;
  /** Parameters of the texts `adminOverview.task.<id>.title|text`. */
  params?: Record<string, unknown>;
  tone: 'action' | 'warning';
}

/** The pages of the administration, beside what waits (same order as the menu). */
const SECTIONS: readonly { id: string; path: string; icon: IconName }[] = [
  { id: 'users', path: '/admin/users', icon: 'manage_accounts' },
  { id: 'clans', path: '/admin/clans', icon: 'diversity_3' },
  { id: 'site', path: '/admin/site', icon: 'web' },
  { id: 'bases', path: '/admin/bases', icon: 'castle' },
  { id: 'announcements', path: '/admin/announcements', icon: 'campaign' },
  { id: 'telegram', path: '/admin/telegram', icon: 'send' },
];

/**
 * Administration home ("To do"): what waits for a decision (base proposals, announcement drafts)
 * and what needs fixing on Telegram, each a link to its page; "all done" when nothing does. Below,
 * every page of the administration with what it is for.
 */
@Component({
  selector: 'crn-admin-overview-page',
  imports: [RouterLink, TranslatePipe, Icon, PageHeader, ScrollFade],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page--fill' },
  templateUrl: './admin-overview-page.html',
  styleUrl: './admin-overview-page.scss',
})
export class AdminOverviewPage {
  private readonly pending = inject(PendingPublications);
  private readonly telegramService = inject(TelegramAdminService);
  private readonly telegram = rxResource({ stream: () => this.telegramService.status() });
  protected readonly sections = SECTIONS;

  constructor() {
    // Others may have reviewed meanwhile.
    this.pending.refresh();
  }

  protected readonly tasks = computed<AdminTask[]>(() => {
    const { bases, announcements } = this.pending.counts();
    const tasks: AdminTask[] = [];
    if (bases) {
      tasks.push({
        id: 'bases',
        path: '/admin/bases',
        icon: 'castle',
        count: bases,
        tone: 'action',
      });
    }
    if (announcements) {
      tasks.push({
        id: 'announcements',
        path: '/admin/announcements',
        icon: 'campaign',
        count: announcements,
        tone: 'action',
      });
    }
    const status = this.telegram.hasValue() ? this.telegram.value() : null;
    if (status && !status.configured) {
      tasks.push({ id: 'telegramOff', path: '/admin/telegram', icon: 'send', tone: 'warning' });
    } else if (status) {
      if (!status.chats.some((c) => c.purpose === ANNOUNCEMENTS_PURPOSE)) {
        tasks.push({
          id: 'noAnnouncementsChannel',
          path: '/admin/telegram',
          icon: 'campaign',
          tone: 'warning',
        });
      }
      const failed = status.basePosts.failed.length;
      if (failed) {
        tasks.push({
          id: 'failedPosts',
          path: '/admin/telegram',
          icon: 'error',
          count: failed,
          tone: 'warning',
        });
      }
      const waiting = status.basePosts.waiting.reduce((sum, w) => sum + w.bases, 0);
      if (waiting) {
        tasks.push({
          id: 'waitingPosts',
          path: '/admin/telegram',
          icon: 'schedule',
          count: waiting,
          params: {
            levels: status.basePosts.waiting.map((w) => `TH${w.townHallLevel}`).join(', '),
          },
          tone: 'warning',
        });
      }
    }
    return tasks;
  });

  /** Still reading what waits: no "all done" yet. */
  protected readonly loading = computed(() => this.telegram.isLoading());
  /** Telegram could not be read: "all done" would be a guess. */
  protected readonly telegramError = computed(() => !!this.telegram.error());
}
