import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatTimepickerModule } from '@angular/material/timepicker';
import { TranslatePipe } from '@ngx-translate/core';
import { AnnouncementsAdminService } from '../../../../core/backend/announcements-admin.service';
import { Announcement, BackendMessage } from '../../../../core/backend/backend-api.types';
import { backendErrors } from '../../../../core/backend/backend-errors';
import { LanguageService } from '../../../../core/i18n/language.service';
import { ConfirmDialog } from '../../../../shared/components/confirm-dialog/confirm-dialog';
import { Icon } from '../../../../shared/components/icon/icon';
import { provideLocaleDateAdapter } from '../../../../shared/components/table/locale-date-adapter';
import { atTime, deviceTimeZone } from './war-call-dialog';

export interface AnnouncementScheduleDialogData {
  announcement: Announcement;
  /** Title of the announcement, in the language of the page. */
  title: string;
}

/**
 * Sets when a draft publishes by itself, in the language of the page (the one of its caption and
 * pictures now). Closes with the draft saved by the backend.
 */
@Component({
  selector: 'crn-announcement-schedule-dialog',
  imports: [
    ConfirmDialog,
    Icon,
    MatDatepickerModule,
    MatFormFieldModule,
    MatInputModule,
    MatTimepickerModule,
    ReactiveFormsModule,
    TranslatePipe,
  ],
  providers: [provideLocaleDateAdapter()],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './announcement-schedule-dialog.html',
  styleUrl: './announcement-schedule-dialog.scss',
})
export class AnnouncementScheduleDialog {
  protected readonly data = inject<AnnouncementScheduleDialogData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<AnnouncementScheduleDialog, Announcement>>(MatDialogRef);
  private readonly service = inject(AnnouncementsAdminService);
  private readonly language = inject(LanguageService);

  protected readonly today = new Date(new Date().setHours(0, 0, 0, 0));
  /** Time zone of the device, in which the time picked is read. */
  protected readonly timeZone = deviceTimeZone();
  protected readonly form = new FormGroup({
    day: new FormControl<Date | null>(this.today, Validators.required),
    time: new FormControl<Date | null>(null, Validators.required),
  });
  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.value });

  protected readonly busy = signal(false);
  protected readonly errors = signal<BackendMessage[]>([]);

  /** Why it cannot be scheduled yet (translation key); `null` when it can. */
  protected readonly problem = computed(() => {
    const { day, time } = this.value();
    if (!day || !time) return 'warCall.errors.scheduleWhen';
    return atTime(day, time).getTime() <= Date.now() ? 'ERROR.SCHEDULE_IN_THE_PAST' : null;
  });

  protected save(): void {
    const { day, time } = this.form.getRawValue();
    if (this.busy() || this.problem() || !day || !time) return;
    this.busy.set(true);
    this.errors.set([]);
    this.service
      .schedule(this.data.announcement.id, atTime(day, time).toISOString(), this.language.current())
      .subscribe({
        next: (saved) => this.ref.close(saved),
        error: (error: unknown) => {
          const { fields, general } = backendErrors(error);
          this.errors.set([...general, ...fields]);
          this.busy.set(false);
        },
      });
  }
}
