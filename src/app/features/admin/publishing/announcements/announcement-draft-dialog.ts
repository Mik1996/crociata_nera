import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { TranslatePipe } from '@ngx-translate/core';
import { AnnouncementsAdminService } from '../../../../core/backend/announcements-admin.service';
import { Announcement, BackendMessage } from '../../../../core/backend/backend-api.types';
import { backendErrors } from '../../../../core/backend/backend-errors';
import { LanguageService } from '../../../../core/i18n/language.service';
import { LocalDatePipe } from '../../../../core/i18n/locale-pipes';
import { Alert } from '../../../../shared/components/alert/alert';
import { Icon } from '../../../../shared/components/icon/icon';
import { LoadState } from '../../../../shared/components/load-state/load-state';
import { Tag, TagTone } from '../../../../shared/components/tag/tag';
import {
  AnnouncementDecisionData,
  AnnouncementDecisionDialog,
} from './announcement-decision-dialog';
import { AnnouncementImages } from './announcement-images';
import { KIND_ICONS } from './announcement-kinds';
import { announcementTitle } from './announcement-title';

/** Telegram's limit for the caption of a picture (visible characters). */
export const CAPTION_LIMIT = 1024;

/**
 * Length of a caption as Telegram counts it: visible text (the `**` of the bold parts are not
 * shown), in UTF-16 units (an emoji counts 2). Same rule as the backend.
 */
export function captionLength(caption: string): number {
  return caption.replace(/\*\*(.+?)\*\*/gs, '$1').length;
}

export interface AnnouncementDraftDialogData {
  id: string;
}

/** How the dialog ended: the draft published or discarded; `undefined` when just closed. */
export type AnnouncementDraftOutcome = 'published' | 'discarded' | undefined;

const STATE_TONES: Record<Announcement['state'], TagTone> = {
  draft: 'gold',
  publishing: 'gold',
  published: 'success',
  discarded: 'neutral',
};

const CONFIRM_CONFIG = {
  width: '28rem',
  maxWidth: 'calc(100vw - 2rem)',
  autoFocus: 'first-tabbable',
} as const;

/**
 * A draft of an announcement opened from the list: its pictures as they go to Telegram, the caption
 * (changed and saved here, or back to the generated one), then publish or discard after
 * confirmation. Read whole from the backend in the language of the page (generated captions and
 * pictures come in it).
 */
@Component({
  selector: 'crn-announcement-draft-dialog',
  imports: [
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    TranslatePipe,
    Alert,
    AnnouncementImages,
    Icon,
    LoadState,
    LocalDatePipe,
    Tag,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './announcement-draft-dialog.html',
  styleUrl: './announcement-draft-dialog.scss',
})
export class AnnouncementDraftDialog {
  private readonly data = inject<AnnouncementDraftDialogData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<AnnouncementDraftDialog, AnnouncementDraftOutcome>>(MatDialogRef);
  private readonly service = inject(AnnouncementsAdminService);
  private readonly language = inject(LanguageService);
  private readonly dialog = inject(MatDialog);

  protected readonly limit = CAPTION_LIMIT;
  protected readonly kindIcons = KIND_ICONS;
  protected readonly stateTones = STATE_TONES;

  protected readonly announcement = rxResource({
    params: () => this.language.current(),
    stream: ({ params: lang }) => this.service.get(this.data.id, lang),
  });
  protected readonly a = computed(() =>
    this.announcement.hasValue() ? this.announcement.value() : undefined,
  );
  protected readonly title = computed(() => {
    const a = this.a();
    return a ? announcementTitle(a, this.language) : '';
  });

  /** Caption being written (until saved); `null`: the saved one. */
  private readonly text = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly feedback = signal<{
    kind: 'success' | 'error';
    messages: BackendMessage[];
  } | null>(null);

  protected readonly caption = computed(() => this.text() ?? this.a()?.caption ?? '');
  protected readonly edited = computed(() => {
    const text = this.text();
    return text !== null && text.trim() !== this.a()?.caption;
  });
  protected readonly length = computed(() => captionLength(this.caption().trim()));
  protected readonly tooLong = computed(() => this.length() > CAPTION_LIMIT);
  /** Publish and discard are possible: a draft, nothing being saved. */
  protected readonly open = computed(() => this.a()?.state === 'draft' && !this.saving());

  protected write(text: string): void {
    this.text.set(text);
  }

  /** Saves the caption written; `reset` goes back to the generated one. */
  protected saveCaption(reset = false): void {
    const a = this.a();
    if (!a) return;
    const caption = reset ? null : this.caption().trim();
    if (!reset && (!caption || this.tooLong())) return;
    this.saving.set(true);
    this.feedback.set(null);
    this.service.updateCaption(a.id, caption, this.language.current()).subscribe({
      next: (updated) => {
        this.announcement.set(updated);
        this.text.set(null);
        this.saving.set(false);
        this.feedback.set({ kind: 'success', messages: [{ key: 'SUCCESS.ANNOUNCEMENT_UPDATED' }] });
      },
      error: (error: unknown) => {
        const { fields, general } = backendErrors(error);
        this.feedback.set({ kind: 'error', messages: [...general, ...fields] });
        this.saving.set(false);
      },
    });
  }

  /** Publishes or discards, after confirmation (unsaved caption changes are saved first). */
  protected decide(action: AnnouncementDecisionData['action']): void {
    const a = this.a();
    if (!a) return;
    if (action === 'publish' && this.edited()) {
      this.feedback.set({ kind: 'error', messages: [{ key: 'announcementsAdmin.saveFirst' }] });
      return;
    }
    this.feedback.set(null);
    this.dialog
      .open<AnnouncementDecisionDialog, AnnouncementDecisionData, Announcement>(
        AnnouncementDecisionDialog,
        { ...CONFIRM_CONFIG, data: { announcement: a, title: this.title(), action } },
      )
      .afterClosed()
      .subscribe((updated) => {
        if (updated) {
          this.ref.close(action === 'publish' ? 'published' : 'discarded');
        } else if (action === 'publish') {
          // A failed publication leaves the draft with Telegram's error.
          this.announcement.reload();
        }
      });
  }
}
