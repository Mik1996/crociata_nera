import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { TranslatePipe } from '@ngx-translate/core';
import { AnnouncementsAdminService } from '../../../../core/backend/announcements-admin.service';
import { BackendMessage } from '../../../../core/backend/backend-api.types';
import { backendErrors } from '../../../../core/backend/backend-errors';
import { ConfirmDialog } from '../../../../shared/components/confirm-dialog/confirm-dialog';

export interface AnnouncementDiscardDialogData {
  ids: string[];
  /** Titles of the drafts, as the page shows them (same order as `ids`). */
  titles: string[];
}

/** Titles listed in the dialog; the others are counted. */
const LISTED = 8;

/**
 * Confirms discarding several drafts together. Closes with the ids the backend discarded (those
 * published or discarded meanwhile are left out).
 */
@Component({
  selector: 'crn-announcement-discard-dialog',
  imports: [TranslatePipe, ConfirmDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './announcement-discard-dialog.html',
  styleUrl: './announcement-discard-dialog.scss',
})
export class AnnouncementDiscardDialog {
  protected readonly data = inject<AnnouncementDiscardDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<AnnouncementDiscardDialog, string[]>>(MatDialogRef);
  private readonly service = inject(AnnouncementsAdminService);

  protected readonly listed = this.data.titles.slice(0, LISTED);
  protected readonly more = this.data.ids.length - this.listed.length;
  protected readonly busy = signal(false);
  protected readonly errors = signal<BackendMessage[]>([]);

  protected submit(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.errors.set([]);
    this.service.discardMany(this.data.ids).subscribe({
      next: (discarded) => this.ref.close(discarded),
      error: (error: unknown) => {
        const { fields, general } = backendErrors(error);
        this.errors.set([...general, ...fields]);
        this.busy.set(false);
      },
    });
  }
}
