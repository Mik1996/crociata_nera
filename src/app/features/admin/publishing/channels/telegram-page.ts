import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { TranslatePipe } from '@ngx-translate/core';
import { Alert } from '../../../../shared/components/alert/alert';
import { Icon } from '../../../../shared/components/icon/icon';
import { LoadState } from '../../../../shared/components/load-state/load-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { ScrollFade } from '../../../../shared/directives/scroll-fade';
import { BasePosts } from '../bases/base-posts';
import { TelegramAdminState } from '../telegram-admin-state';
import { TelegramBot } from './telegram-bot';

/**
 * Telegram (administrators): the channels and what each one receives, how the posts of the bases
 * stand, and the technical details of the bot (folded away). When the server has no bot, says so
 * once, in plain words.
 */
@Component({
  selector: 'crn-telegram-page',
  imports: [
    MatButtonModule,
    TranslatePipe,
    Alert,
    BasePosts,
    Icon,
    LoadState,
    PageHeader,
    ScrollFade,
    TelegramBot,
  ],
  providers: [TelegramAdminState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page--fill' },
  templateUrl: './telegram-page.html',
  styleUrl: './telegram-page.scss',
})
export class TelegramPage {
  protected readonly state = inject(TelegramAdminState);
}
