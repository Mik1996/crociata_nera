import { Busy } from '../../../shared/directives/busy';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { AdminClan, BackendMessage } from '../../../core/backend/backend-api.types';
import { backendErrors } from '../../../core/backend/backend-errors';
import { ClansAdminService } from '../../../core/backend/clans-admin.service';
import { AllianceClans } from '../../../core/clans/alliance-clans';
import { LocalDatePipe } from '../../../core/i18n/locale-pipes';
import { Alert } from '../../../shared/components/alert/alert';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadState } from '../../../shared/components/load-state/load-state';
import { PageHeader } from '../../../shared/components/page-header/page-header';
import { Tag } from '../../../shared/components/tag/tag';
import { ClanLook } from '../../../shared/directives/clan-look';
import { ScrollFade } from '../../../shared/directives/scroll-fade';
import { ArchiveClanDialog, ArchiveClanDialogData } from './archive-clan-dialog';
import { ClanDialog, ClanDialogData } from './clan-dialog';

const DIALOG_CONFIG = {
  maxWidth: 'calc(100vw - 2rem)',
  autoFocus: 'first-tabbable',
} as const;

/**
 * Clans of the alliance (administrators): the main one (`CLAN_TAG` of the backend, always first and
 * never archived) and the others, added from their tag in the game, ordered, archived (their data
 * stay, nothing new is read) and restored (followed again from now on), each with its `?clan=`,
 * colours, duties and pictures (crest and mascot).
 */
@Component({
  selector: 'crn-clans-page',
  imports: [Busy, 
    Alert,
    ClanLook,
    Icon,
    LoadState,
    LocalDatePipe,
    MatButtonModule,
    MatMenuModule,
    MatTooltipModule,
    PageHeader,
    ScrollFade,
    Tag,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page--fill' },
  templateUrl: './clans-page.html',
  styleUrl: './clans-page.scss',
})
export class ClansPage {
  private readonly service = inject(ClansAdminService);
  private readonly dialog = inject(MatDialog);
  /** The clans as the rest of the site sees them: read again after every change. */
  private readonly alliance = inject(AllianceClans);

  protected readonly list = rxResource({ stream: () => this.service.list() });
  protected readonly clans = computed(() => (this.list.hasValue() ? this.list.value() : []));
  /** The clans the main one is followed with, in their order (archived ones too). */
  private readonly others = computed(() => this.clans().filter((c) => !c.main));

  /** The clan being changed (its buttons are disabled meanwhile), or `order`. */
  protected readonly busy = signal<string | null>(null);
  protected readonly feedback = signal<{
    kind: 'success' | 'error';
    messages: BackendMessage[];
  } | null>(null);

  protected crestUrl(clan: AdminClan): string | null {
    const crest = clan.images.crest;
    return crest ? this.service.imageUrl(crest.key, '128') : clan.badgeUrl;
  }

  /** How many pictures of the mascot the clan has, out of five. */
  protected poses(clan: AdminClan): number {
    return (['stand', 'guard', 'heart', 'fist', 'oath'] as const).filter((p) => clan.images[p])
      .length;
  }

  protected canMove(clan: AdminClan, step: -1 | 1): boolean {
    const others = this.others();
    const index = others.findIndex((c) => c.tag === clan.tag);
    return index >= 0 && index + step >= 0 && index + step < others.length;
  }

  /** Moves a clan one place up or down among the others. */
  protected move(clan: AdminClan, step: -1 | 1): void {
    const tags = this.others().map((c) => c.tag);
    const index = tags.indexOf(clan.tag);
    const target = index + step;
    if (index < 0 || target < 0 || target >= tags.length) return;
    [tags[index], tags[target]] = [tags[target]!, tags[index]!];
    this.run(`order:${clan.tag}`, this.service.reorder(tags), (clans) => {
      this.list.set(clans);
      return [{ key: 'SUCCESS.CLANS_REORDERED' }];
    });
  }

  protected openAdd(): void {
    this.openDialog({ clan: null });
  }

  protected openEdit(clan: AdminClan): void {
    this.openDialog({ clan });
  }

  protected openArchive(clan: AdminClan): void {
    this.dialog
      .open<ArchiveClanDialog, ArchiveClanDialogData, AdminClan>(ArchiveClanDialog, {
        ...DIALOG_CONFIG,
        width: '28rem',
        data: { clan },
      })
      .afterClosed()
      .subscribe((archived) => {
        if (!archived) return;
        this.replace(archived);
        this.alliance.refresh();
        this.feedback.set({ kind: 'success', messages: [{ key: 'SUCCESS.CLAN_ARCHIVED' }] });
      });
  }

  protected restore(clan: AdminClan): void {
    this.run(clan.tag, this.service.restore(clan.tag), (restored) => {
      this.replace(restored);
      return [{ key: 'SUCCESS.CLAN_RESTORED' }];
    });
  }

  private openDialog(data: ClanDialogData): void {
    this.feedback.set(null);
    this.dialog
      .open<ClanDialog, ClanDialogData, boolean>(ClanDialog, {
        ...DIALOG_CONFIG,
        width: '44rem',
        data,
      })
      .afterClosed()
      .subscribe((changed) => {
        if (!changed) return;
        this.list.reload();
        this.alliance.refresh();
        this.feedback.set({
          kind: 'success',
          messages: [data.clan ? { key: 'SUCCESS.CLAN_UPDATED' } : { key: 'clansAdmin.added' }],
        });
      });
  }

  private replace(clan: AdminClan): void {
    this.list.update((clans) => clans?.map((c) => (c.tag === clan.tag ? clan : c)));
  }

  /** Runs a change, showing what the backend answered. */
  private run<T>(busy: string, request: Observable<T>, done: (value: T) => BackendMessage[]): void {
    this.busy.set(busy);
    this.feedback.set(null);
    request.subscribe({
      next: (value) => {
        this.feedback.set({ kind: 'success', messages: done(value) });
        this.busy.set(null);
        this.alliance.refresh();
      },
      error: (error: unknown) => {
        const { fields, general } = backendErrors(error);
        this.feedback.set({ kind: 'error', messages: [...general, ...fields] });
        this.busy.set(null);
      },
    });
  }
}
