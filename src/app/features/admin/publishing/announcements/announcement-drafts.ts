import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatSortModule } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { AnnouncementsAdminService } from '../../../../core/backend/announcements-admin.service';
import {
  Announcement,
  AnnouncementDraftRow,
  AnnouncementKind,
  BackendMessage,
} from '../../../../core/backend/backend-api.types';
import { PendingPublications } from '../../../../core/backend/pending-publications';
import { LanguageService } from '../../../../core/i18n/language.service';
import { LocalDatePipe } from '../../../../core/i18n/locale-pipes';
import { Alert } from '../../../../shared/components/alert/alert';
import { Icon } from '../../../../shared/components/icon/icon';
import { IconName } from '../../../../shared/components/icon/icon-names';
import { serverTable } from '../../../../shared/components/table/server-table';
import { Table } from '../../../../shared/components/table/table';
import { TableFilters } from '../../../../shared/components/table/table-filters';
import {
  AnnouncementDiscardDialog,
  AnnouncementDiscardDialogData,
} from './announcement-discard-dialog';
import {
  AnnouncementDraftDialog,
  AnnouncementDraftDialogData,
  AnnouncementDraftOutcome,
} from './announcement-draft-dialog';
import { KIND_ICONS } from './announcement-kinds';
import { announcementDetail, announcementTitle } from './announcement-title';
import { WarCallDialog } from './war-call-dialog';

/** Rows per page. */
const PAGE_SIZE = 25;

/** Wide enough for the pictures beside the caption (one column on phones). */
const DRAFT_DIALOG = {
  width: '64rem',
  maxWidth: 'calc(100vw - 2rem)',
  autoFocus: 'first-tabbable',
} as const;

/** The form of a war call: wide enough for two fields side by side. */
const FORM_DIALOG = {
  width: '36rem',
  maxWidth: 'calc(100vw - 2rem)',
  autoFocus: 'first-tabbable',
} as const;

const CONFIRM_DIALOG = {
  width: '28rem',
  maxWidth: 'calc(100vw - 2rem)',
  autoFocus: 'first-tabbable',
} as const;

/**
 * The drafts of the announcements waiting for a decision: a table filtered, sorted and paged by the
 * backend (`GET /admin/announcements`), newest first, with the drafts needing a check marked. A row
 * opens the draft in a dialog (pictures, caption, publish or discard); drafts ticked (on any page)
 * are discarded together. "New war call" writes one by hand, then opens its draft. Column ids and
 * filters match `ANNOUNCEMENT_DRAFTS_TABLE` of the backend.
 */
@Component({
  selector: 'crn-announcement-drafts',
  imports: [
    MatButtonModule,
    MatCheckboxModule,
    MatSortModule,
    MatTableModule,
    MatTooltipModule,
    TranslatePipe,
    Alert,
    Icon,
    LocalDatePipe,
    Table,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './announcement-drafts.html',
  styleUrl: './announcement-drafts.scss',
})
export class AnnouncementDrafts {
  private readonly service = inject(AnnouncementsAdminService);
  private readonly language = inject(LanguageService);
  private readonly dialog = inject(MatDialog);

  protected readonly columns = ['select', 'kind', 'clan', 'title', 'createdAt', 'attention'];
  protected readonly pageSize = PAGE_SIZE;

  protected readonly drafts = serverTable({ load: (query) => this.service.drafts(query) });

  /** Filters by column (the clans are those met among the drafts, from the backend's summary). */
  protected readonly filters = computed<TableFilters<AnnouncementDraftRow>>(() => ({
    kind: {
      type: 'select',
      options: (Object.keys(KIND_ICONS) as AnnouncementKind[]).map((kind) => ({
        value: kind,
        label: `announcementsAdmin.kind.${kind}`,
      })),
    },
    clan: {
      type: 'select',
      options: (this.drafts.summary()?.clans ?? []).map((c) => ({ value: c.tag, label: c.name })),
      value: (row) => row.clanTag,
    },
    title: { type: 'text', placeholder: 'announcementsAdmin.titlePlaceholder' },
    createdAt: { type: 'date' },
    attention: { type: 'boolean', value: (row) => row.failed || row.interrupted },
  }));

  /** Drafts ticked to be discarded together, on any page. */
  private readonly ticked = signal<ReadonlySet<string>>(new Set());
  protected readonly tickedCount = computed(() => this.ticked().size);
  /** Rows of the page that can be ticked (one being published cannot). */
  private readonly tickable = computed(() =>
    this.drafts.rows().filter((row) => row.state === 'draft'),
  );
  protected readonly pageTicked = computed(() =>
    this.tickable().filter((row) => this.ticked().has(row.id)),
  );
  protected readonly allPageTicked = computed(
    () => this.tickable().length > 0 && this.pageTicked().length === this.tickable().length,
  );

  protected readonly feedback = signal<{
    kind: 'success' | 'error';
    messages: BackendMessage[];
  } | null>(null);

  constructor() {
    // The badges (menu, tab) follow the drafts read here.
    const pending = inject(PendingPublications);
    effect(() => {
      const summary = this.drafts.summary();
      if (summary) pending.set('announcements', summary.drafts);
    });
  }

  protected icon(row: AnnouncementDraftRow): IconName {
    return KIND_ICONS[row.kind];
  }

  protected detail(row: AnnouncementDraftRow): string {
    return announcementDetail(row, this.language);
  }

  protected isTicked(row: AnnouncementDraftRow): boolean {
    return this.ticked().has(row.id);
  }

  protected tick(row: AnnouncementDraftRow, on: boolean): void {
    this.ticked.update((ids) => {
      const next = new Set(ids);
      if (on) next.add(row.id);
      else next.delete(row.id);
      return next;
    });
  }

  /** Ticks (or unticks) every draft of the page. */
  protected tickPage(on: boolean): void {
    this.ticked.update((ids) => {
      const next = new Set(ids);
      for (const row of this.tickable()) {
        if (on) next.add(row.id);
        else next.delete(row.id);
      }
      return next;
    });
  }

  protected untickAll(): void {
    this.ticked.set(new Set());
  }

  /** Writes a war call; once saved its draft opens (pictures, caption, publish). */
  protected newWarCall(): void {
    this.feedback.set(null);
    this.dialog
      .open<WarCallDialog, undefined, Announcement>(WarCallDialog, FORM_DIALOG)
      .afterClosed()
      .subscribe((created) => {
        if (!created) return;
        this.drafts.reload();
        this.open(created);
      });
  }

  /** Opens a draft; the list is read again when it closes (caption saved, published, discarded). */
  protected open(row: Pick<AnnouncementDraftRow, 'id'>): void {
    this.feedback.set(null);
    this.dialog
      .open<AnnouncementDraftDialog, AnnouncementDraftDialogData, AnnouncementDraftOutcome>(
        AnnouncementDraftDialog,
        { ...DRAFT_DIALOG, data: { id: row.id } },
      )
      .afterClosed()
      .subscribe((outcome) => {
        this.drafts.reload();
        if (!outcome) return;
        this.forget([row.id]);
        this.feedback.set({
          kind: 'success',
          messages: [
            {
              key:
                outcome === 'published'
                  ? 'SUCCESS.ANNOUNCEMENT_PUBLISHED'
                  : 'SUCCESS.ANNOUNCEMENT_DISCARDED',
            },
          ],
        });
      });
  }

  /** Discards the drafts ticked, after confirmation. */
  protected discardTicked(): void {
    const ids = [...this.ticked()];
    if (!ids.length) return;
    // Titles of the ticked drafts of the page; those of other pages are counted by the dialog.
    const titles = this.drafts
      .rows()
      .filter((row) => this.ticked().has(row.id))
      .map((row) => announcementTitle(row, this.language));
    this.feedback.set(null);
    this.dialog
      .open<AnnouncementDiscardDialog, AnnouncementDiscardDialogData, string[]>(
        AnnouncementDiscardDialog,
        { ...CONFIRM_DIALOG, data: { ids, titles } },
      )
      .afterClosed()
      .subscribe((discarded) => {
        if (!discarded) return;
        this.untickAll();
        this.drafts.reload();
        this.feedback.set({
          kind: 'success',
          messages: [{ key: 'SUCCESS.ANNOUNCEMENTS_DISCARDED', params: { n: discarded.length } }],
        });
      });
  }

  private forget(ids: readonly string[]): void {
    this.ticked.update((ticked) => new Set([...ticked].filter((id) => !ids.includes(id))));
  }
}
