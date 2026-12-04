import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminService } from '../../../../core/backend/admin.service';
import { AdminUser, BackendMessage } from '../../../../core/backend/backend-api.types';
import { backendErrors } from '../../../../core/backend/backend-errors';
import { ConfirmDialog } from '../../../../shared/components/confirm-dialog/confirm-dialog';

export interface AdminRoleDialogData {
  user: AdminUser;
  /** `true`: make the user an administrator; `false`: take the role away. */
  admin: boolean;
}

/**
 * Confirms giving or taking away the administrator role, saying what it means: a role is never
 * changed by a stray tap. Closes with the updated user once saved.
 */
@Component({
  selector: 'crn-admin-role-dialog',
  imports: [TranslatePipe, ConfirmDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-role-dialog.html',
  styleUrl: './admin-role-dialog.scss',
})
export class AdminRoleDialog {
  protected readonly data = inject<AdminRoleDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<AdminRoleDialog, AdminUser>>(MatDialogRef);
  private readonly service = inject(AdminService);

  protected readonly busy = signal(false);
  protected readonly errors = signal<BackendMessage[]>([]);

  protected submit(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.errors.set([]);
    const roles: AdminUser['roles'] = this.data.admin ? ['USER', 'ADMIN'] : ['USER'];
    this.service.updateUser(this.data.user.id, { roles }).subscribe({
      next: (updated) => this.ref.close(updated),
      error: (error: unknown) => {
        const { fields, general } = backendErrors(error);
        this.errors.set([...general, ...fields]);
        this.busy.set(false);
      },
    });
  }
}
