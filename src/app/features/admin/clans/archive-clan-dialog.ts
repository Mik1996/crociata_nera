import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminClan, BackendMessage } from '../../../core/backend/backend-api.types';
import { backendErrors } from '../../../core/backend/backend-errors';
import { ClansAdminService } from '../../../core/backend/clans-admin.service';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';

export interface ArchiveClanDialogData {
  clan: AdminClan;
}

/**
 * Confirms that a clan is no longer followed: its members lose access to the site (unless they are
 * in another clan), nothing new is read nor announced; its data stay. Closes with the archived clan.
 */
@Component({
  selector: 'crn-archive-clan-dialog',
  imports: [ConfirmDialog, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './archive-clan-dialog.html',
  styleUrl: './archive-clan-dialog.scss',
})
export class ArchiveClanDialog {
  protected readonly data = inject<ArchiveClanDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<ArchiveClanDialog, AdminClan>>(MatDialogRef);
  private readonly service = inject(ClansAdminService);

  protected readonly busy = signal(false);
  protected readonly errors = signal<BackendMessage[]>([]);

  protected submit(): void {
    this.busy.set(true);
    this.errors.set([]);
    this.service.archive(this.data.clan.tag).subscribe({
      next: (clan) => this.ref.close(clan),
      error: (error: unknown) => {
        const { fields, general } = backendErrors(error);
        this.errors.set([...general, ...fields]);
        this.busy.set(false);
      },
    });
  }
}
