import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSortModule } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { TranslatePipe } from '@ngx-translate/core';
import { AnnouncementsAdminService } from '../../../../core/backend/announcements-admin.service';
import {
  AnnouncementHistoryRow,
  AnnouncementKind,
} from '../../../../core/backend/backend-api.types';
import { LanguageService } from '../../../../core/i18n/language.service';
import { LocalDatePipe } from '../../../../core/i18n/locale-pipes';
import { Icon } from '../../../../shared/components/icon/icon';
import { IconName } from '../../../../shared/components/icon/icon-names';
import { serverTable } from '../../../../shared/components/table/server-table';
import { Table } from '../../../../shared/components/table/table';
import { TableFilters } from '../../../../shared/components/table/table-filters';
import { Tag, TagTone } from '../../../../shared/components/tag/tag';
import { AnnouncementDraftDialog, AnnouncementDraftDialogData } from './announcement-draft-dialog';
import { KIND_ICONS } from './announcement-kinds';
import { announcementDetail } from './announcement-title';

/** Rows per page. */
const PAGE_SIZE = 25;

const STATE_TONES: Record<AnnouncementHistoryRow['state'], TagTone> = {
  published: 'success',
  discarded: 'neutral',
};

/**
 * The announcements already published or discarded: a table filtered, sorted and paged by the
 * backend (`GET /admin/announcements/history`), most recent first, with who decided and the link of
 * the post. A published war call opens in a dialog: who answered its "I'm in / I'm out" buttons, and
 * the switch of the buttons. Column ids and filters match `ANNOUNCEMENT_HISTORY_TABLE` of the backend.
 */
@Component({
  selector: 'crn-announcement-history',
  imports: [MatSortModule, MatTableModule, TranslatePipe, Icon, LocalDatePipe, Table, Tag],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './announcement-history.html',
  styleUrl: './announcement-history.scss',
})
export class AnnouncementHistory {
  private readonly service = inject(AnnouncementsAdminService);
  private readonly language = inject(LanguageService);
  private readonly dialog = inject(MatDialog);

  protected readonly columns = ['kind', 'clan', 'title', 'state', 'date', 'decidedBy', 'post'];
  protected readonly pageSize = PAGE_SIZE;

  protected readonly history = serverTable({ load: (query) => this.service.history(query) });

  /** Filters by column (the clans are those met in the history, from the backend's summary). */
  protected readonly filters = computed<TableFilters<AnnouncementHistoryRow>>(() => ({
    kind: {
      type: 'select',
      options: (Object.keys(KIND_ICONS) as AnnouncementKind[]).map((kind) => ({
        value: kind,
        label: `announcementsAdmin.kind.${kind}`,
      })),
    },
    clan: {
      type: 'select',
      options: (this.history.summary()?.clans ?? []).map((c) => ({ value: c.tag, label: c.name })),
      value: (row) => row.clanTag,
    },
    title: { type: 'text', placeholder: 'announcementsAdmin.titlePlaceholder' },
    state: {
      type: 'select',
      options: (['published', 'discarded'] as const).map((state) => ({
        value: state,
        label: `announcementsAdmin.state.${state}`,
      })),
    },
    date: { type: 'date' },
    decidedBy: { type: 'text' },
  }));

  protected icon(row: AnnouncementHistoryRow): IconName {
    return KIND_ICONS[row.kind];
  }

  protected tone(row: AnnouncementHistoryRow): TagTone {
    return STATE_TONES[row.state];
  }

  protected detail(row: AnnouncementHistoryRow): string {
    return announcementDetail(row, this.language);
  }

  /** War calls published: their answers and buttons are looked at in the dialog of the draft. */
  protected opens(row: AnnouncementHistoryRow): boolean {
    return row.kind === 'warCall' && row.state === 'published';
  }

  protected open(row: AnnouncementHistoryRow): void {
    this.dialog.open<AnnouncementDraftDialog, AnnouncementDraftDialogData>(
      AnnouncementDraftDialog,
      {
        width: '64rem',
        maxWidth: 'calc(100vw - 2rem)',
        autoFocus: 'first-tabbable',
        data: { id: row.id },
      },
    );
  }
}
