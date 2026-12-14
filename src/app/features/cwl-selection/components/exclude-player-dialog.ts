import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import {
  BackendMessage,
  CwlExclusion,
  CwlLineupPlace,
} from '../../../core/backend/backend-api.types';
import { backendErrors } from '../../../core/backend/backend-errors';
import {
  CwlSelectionService,
  MAX_EXCLUSION_REASON_LENGTH,
} from '../../../core/backend/cwl-selection.service';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';

export interface ExcludePlayerDialogData {
  tag: string;
  name: string;
  /** Current reason, when the player is already excluded (the dialog then changes it). */
  reason: string | null;
  /** Current duration, when the player is already excluded. */
  untilRevoked?: boolean;
  /**
   * Forces the player into this place of a line-up instead of excluding them, with its words
   * (`placeText`: "titolare in Crociata Rossa").
   */
  place?: CwlLineupPlace;
  placeText?: string;
}

/**
 * Excludes a player from the CWL line-up, or forces them into a place of a line-up (`place`), with an
 * optional reason (administrators): for the open selection only, or for every season until taken
 * back. Closes with the saved exclusion or forced place.
 */
@Component({
  selector: 'crn-exclude-player-dialog',
  imports: [
    FormsModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatInputModule,
    TranslatePipe,
    ConfirmDialog,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './exclude-player-dialog.html',
  styleUrl: './exclude-player-dialog.scss',
})
export class ExcludePlayerDialog {
  protected readonly data = inject<ExcludePlayerDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<ExcludePlayerDialog, CwlExclusion>>(MatDialogRef);
  private readonly service = inject(CwlSelectionService);

  protected readonly maxReason = MAX_EXCLUSION_REASON_LENGTH;
  protected readonly reason = signal(this.data.reason ?? '');
  protected readonly untilRevoked = signal(this.data.untilRevoked ?? false);
  protected readonly busy = signal(false);
  protected readonly errors = signal<BackendMessage[]>([]);
  /** The texts of the dialog: `cwlSelection.exclude.*` or, to force a place, `cwlSelection.place.*`. */
  protected readonly texts = this.data.place ? 'cwlSelection.place' : 'cwlSelection.exclude';

  protected submit(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.errors.set([]);
    const reason = this.reason().trim() || null;
    const { place } = this.data;
    const saved: Observable<CwlExclusion> = place
      ? this.service.place(this.data.tag, place, reason, this.untilRevoked())
      : this.service.exclude(this.data.tag, reason, this.untilRevoked());
    saved.subscribe({
      next: (exclusion) => this.ref.close(exclusion),
      error: (error: unknown) => {
        const { fields, general } = backendErrors(error);
        this.errors.set([...general, ...fields]);
        this.busy.set(false);
      },
    });
  }
}
