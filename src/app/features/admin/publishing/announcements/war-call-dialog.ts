import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTimepickerModule } from '@angular/material/timepicker';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { AnnouncementsAdminService } from '../../../../core/backend/announcements-admin.service';
import {
  Announcement,
  BackendMessage,
  WarCallInput,
  WarCallType,
} from '../../../../core/backend/backend-api.types';
import { backendErrors } from '../../../../core/backend/backend-errors';
import { APP_CONFIG } from '../../../../core/config/app-config';
import { ALLIED_CLANS } from '../../../../core/config/alliance-clans';
import { LanguageService } from '../../../../core/i18n/language.service';
import { Alert } from '../../../../shared/components/alert/alert';
import { ConfirmDialog } from '../../../../shared/components/confirm-dialog/confirm-dialog';
import { Icon } from '../../../../shared/components/icon/icon';
import { provideLocaleDateAdapter } from '../../../../shared/components/table/locale-date-adapter';
import { captionLength } from './announcement-draft-dialog';

/** Longest words of a war call (the backend's limit: the caption adds title, day, time, hashtags). */
export const WAR_CALL_MESSAGE_LIMIT = 700;
/** Longest opponent name accepted by the backend. */
export const WAR_CALL_OPPONENT_LIMIT = 50;

export interface WarCallDialogData {
  /** The war call to change; none: a new one. */
  announcement?: Announcement;
}

/** A day (from the date picker) at a time of the day (from the time picker), in the device's time zone. */
export function atTime(day: Date, time: Date): Date {
  return new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    time.getHours(),
    time.getMinutes(),
  );
}

/** Time zone of the device (`Europe/Rome`), in which {@link atTime} reads the times picked. */
export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** The fields of a war call in the dialog's form. */
interface WarCallFields {
  clanTag: string;
  warType: WarCallType;
  day: Date | null;
  time: Date | null;
  opponent: string;
  message: string;
}

/** What a war call says, as sent to the backend; `null` without day or time. */
function warCallInput(v: WarCallFields): WarCallInput | null {
  if (!v.day || !v.time) return null;
  return {
    clanTag: v.clanTag,
    startsAt: atTime(v.day, v.time).toISOString(),
    warType: v.warType,
    opponent: v.opponent.trim() || null,
    message: v.message.trim() || null,
  };
}

function sameWarCall(a: WarCallInput | null, b: WarCallInput | null): boolean {
  return (
    !!a &&
    !!b &&
    a.clanTag === b.clanTag &&
    a.startsAt === b.startsAt &&
    a.warType === b.warType &&
    a.opponent === b.opponent &&
    a.message === b.message
  );
}

/**
 * Writes a war call (new) or changes one still a draft: the clan, the day and time the war search
 * starts, the kind of war, the opponent and the administrator's words, put in the caption. A new
 * one may also get the "I'm in / I'm out" buttons and a time to publish it by itself (in the
 * language of the page). Closes with the draft saved by the backend.
 */
@Component({
  selector: 'crn-war-call-dialog',
  imports: [
    Alert,
    ConfirmDialog,
    Icon,
    MatDatepickerModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
    MatTimepickerModule,
    ReactiveFormsModule,
    TranslatePipe,
  ],
  providers: [provideLocaleDateAdapter()],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './war-call-dialog.html',
  styleUrl: './war-call-dialog.scss',
})
export class WarCallDialog {
  private readonly data = inject<WarCallDialogData>(MAT_DIALOG_DATA, { optional: true }) ?? {};
  private readonly ref = inject<MatDialogRef<WarCallDialog, Announcement>>(MatDialogRef);
  private readonly service = inject(AnnouncementsAdminService);
  private readonly language = inject(LanguageService);

  /** Changing a war call (else writing a new one). */
  protected readonly editing = !!this.data.announcement;
  /** Time zone of the device, in which the times picked are read. */
  protected readonly timeZone = deviceTimeZone();
  protected readonly clans = [
    { tag: inject(APP_CONFIG).clanTag, name: 'Crociata Nera' },
    ...ALLIED_CLANS.map(({ tag, name }) => ({ tag, name })),
  ];
  protected readonly warTypes: readonly WarCallType[] = ['regular', 'friendly'];
  protected readonly messageLimit = WAR_CALL_MESSAGE_LIMIT;
  protected readonly opponentLimit = WAR_CALL_OPPONENT_LIMIT;
  /** Days before today cannot be picked for the publication. */
  protected readonly today = new Date(new Date().setHours(0, 0, 0, 0));

  protected readonly form = this.buildForm();
  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.value });

  protected readonly messageLength = computed(() =>
    captionLength((this.value().message ?? '').trim()),
  );
  protected readonly scheduleOn = computed(() => !!this.value().scheduleOn);

  /** What the war call said when the dialog opened (changing one). */
  private readonly initial = this.editing ? warCallInput(this.form.getRawValue()) : null;
  /**
   * The caption was written by hand and what the war call says changed: saving brings back the
   * generated caption (the backend's rule; saved unchanged, the caption written by hand stays).
   */
  protected readonly captionReset = computed(() => {
    if (!this.data.announcement?.captionEdited) return false;
    this.value();
    return !sameWarCall(warCallInput(this.form.getRawValue()), this.initial);
  });

  protected readonly busy = signal(false);
  protected readonly errors = signal<BackendMessage[]>([]);

  private buildForm() {
    const a = this.data.announcement;
    const startsAt = a?.warCall ? new Date(a.warCall.startsAt) : null;
    return new FormGroup({
      clanTag: new FormControl(a?.clanTag ?? this.clans[0]!.tag, {
        nonNullable: true,
        validators: Validators.required,
      }),
      warType: new FormControl<WarCallType>(a?.warCall?.warType ?? 'regular', {
        nonNullable: true,
      }),
      day: new FormControl<Date | null>(startsAt ?? this.today, Validators.required),
      time: new FormControl<Date | null>(startsAt, Validators.required),
      opponent: new FormControl(a?.warCall?.opponent ?? '', {
        nonNullable: true,
        validators: Validators.maxLength(WAR_CALL_OPPONENT_LIMIT),
      }),
      message: new FormControl(a?.warCall?.message ?? '', { nonNullable: true }),
      rsvpButtons: new FormControl(true, { nonNullable: true }),
      scheduleOn: new FormControl(false, { nonNullable: true }),
      scheduleDay: new FormControl<Date | null>(this.today),
      scheduleTime: new FormControl<Date | null>(null),
    });
  }

  /** Why the war call cannot be saved yet (translation key); `null` when it can. */
  protected readonly problem = computed(() => {
    const v = this.value();
    if (!v.day || !v.time) return 'warCall.errors.when';
    if (this.messageLength() > WAR_CALL_MESSAGE_LIMIT) return 'ERROR.CAPTION_IS_TOO_LONG';
    if ((v.opponent ?? '').trim().length > WAR_CALL_OPPONENT_LIMIT)
      return 'warCall.errors.opponent';
    if (!this.editing && v.scheduleOn) {
      if (!v.scheduleDay || !v.scheduleTime) return 'warCall.errors.scheduleWhen';
      if (atTime(v.scheduleDay, v.scheduleTime).getTime() <= Date.now()) {
        return 'ERROR.SCHEDULE_IN_THE_PAST';
      }
    }
    return null;
  });

  protected save(): void {
    const v = this.form.getRawValue();
    const warCall = warCallInput(v);
    if (this.busy() || this.problem() || !warCall) return;
    const lang = this.language.current();
    const scheduledAt =
      v.scheduleOn && v.scheduleDay && v.scheduleTime
        ? atTime(v.scheduleDay, v.scheduleTime).toISOString()
        : null;
    const request: Observable<Announcement> = this.data.announcement
      ? this.service.updateWarCall(this.data.announcement.id, warCall, lang)
      : this.service.createWarCall({ ...warCall, rsvpButtons: v.rsvpButtons, scheduledAt }, lang);
    this.busy.set(true);
    this.errors.set([]);
    request.subscribe({
      next: (saved) => this.ref.close(saved),
      error: (error: unknown) => {
        const { fields, general } = backendErrors(error);
        this.errors.set([...general, ...fields]);
        this.busy.set(false);
      },
    });
  }
}
