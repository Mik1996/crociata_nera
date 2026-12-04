import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { BreakpointObserver } from '@angular/cdk/layout';
import { NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { MatSortModule } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { map } from 'rxjs';
import { AdminService, AdminUserQuery } from '../../../core/backend/admin.service';
import { AuthService } from '../../../core/backend/auth.service';
import { AdminUser, BackendMessage } from '../../../core/backend/backend-api.types';
import { LocalDatePipe } from '../../../core/i18n/locale-pipes';
import { Alert } from '../../../shared/components/alert/alert';
import { Icon } from '../../../shared/components/icon/icon';
import { PageHeader } from '../../../shared/components/page-header/page-header';
import { serverTable } from '../../../shared/components/table/server-table';
import { Table } from '../../../shared/components/table/table';
import {
  DayRange,
  dayRangeInstants,
  TableFilters,
  TableQuery,
} from '../../../shared/components/table/table-filters';
import { Tag } from '../../../shared/components/tag/tag';
import { ScrollFade } from '../../../shared/directives/scroll-fade';
import { AdminRoleDialog, AdminRoleDialogData } from './components/admin-role-dialog';
import { DeleteUserDialog } from './components/delete-user-dialog';
import { AdminUserDialogData, LinkPlayersDialog } from './components/link-players-dialog';
import { UnlinkPlayersDialog, UnlinkPlayersDialogData } from './components/unlink-players-dialog';

/** Users per page. */
const PAGE_SIZE = 25;

/** Backend field of each sortable column. */
const SORT_FIELDS: Record<string, AdminUserQuery['sort']> = {
  user: 'username',
  createdAt: 'createdAt',
};

/** The backend query of what the table asks for (filters by column, page and sort). */
export function userQuery(query: TableQuery): AdminUserQuery {
  const { filters, sort } = query;
  const text = (column: string) => (filters[column] as string | undefined)?.trim() || undefined;
  const flag = (column: string) => filters[column] as boolean | undefined;
  const created = dayRangeInstants(filters['createdAt'] as DayRange | undefined);
  // One filter for the game accounts: a tag when it starts with "#", otherwise a name.
  const account = text('accounts');
  const params: AdminUserQuery = {
    page: query.pageIndex + 1,
    limit: query.pageSize || PAGE_SIZE,
    user: text('user'),
    playerTag: account?.startsWith('#') ? account : undefined,
    player: account && !account.startsWith('#') ? account : undefined,
    admin: flag('role'),
    createdFrom: created.from,
    createdBefore: created.before,
    ...(sort.direction && SORT_FIELDS[sort.active]
      ? { sort: SORT_FIELDS[sort.active], order: sort.direction }
      : {}),
  };
  // Only the parameters with a value go in the URL.
  return Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== undefined),
  ) as AdminUserQuery;
}

const DIALOG_CONFIG = {
  width: '28rem',
  maxWidth: 'calc(100vw - 2rem)',
  autoFocus: 'first-tabbable',
} as const;

/**
 * Users (administrators): who signed up, their game accounts and who is an administrator. Every
 * action of a row is in its menu, written out: link or unlink accounts, give or take away the
 * administrator role (confirmed), delete. On phones a row is one column (accounts and role under
 * the name) beside its menu.
 */
@Component({
  selector: 'crn-users-page',
  imports: [
    NgTemplateOutlet,
    Table,
    MatButtonModule,
    MatMenuModule,
    MatSortModule,
    MatTableModule,
    MatTooltipModule,
    TranslatePipe,
    LocalDatePipe,
    Alert,
    Icon,
    PageHeader,
    ScrollFade,
    Tag,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page--fill' },
  templateUrl: './users-page.html',
  styleUrl: './users-page.scss',
})
export class UsersPage {
  private readonly admin = inject(AdminService);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  protected readonly myId = computed(() => this.auth.user()?.id ?? null);

  /** Phones: the accounts and the role go under the name, beside the menu. */
  protected readonly compactRows = toSignal(
    inject(BreakpointObserver)
      .observe('(max-width: 599.98px)')
      .pipe(map((state) => state.matches)),
    { initialValue: false },
  );
  protected readonly columns = computed(() =>
    this.compactRows() ? ['user', 'actions'] : ['user', 'accounts', 'role', 'createdAt', 'actions'],
  );

  /** Filters by column: the backend applies them (as the sort and the pages). */
  protected readonly filters: TableFilters<AdminUser> = {
    user: { type: 'text', placeholder: 'admin.userPlaceholder' },
    accounts: { type: 'text', placeholder: 'admin.accountsPlaceholder' },
    role: { type: 'boolean' },
    createdAt: { type: 'date' },
  };
  protected readonly pageSize = PAGE_SIZE;

  /** Users, filtered, sorted and paged by the backend. */
  protected readonly users = serverTable({
    load: (query) =>
      this.admin
        .listUsers(userQuery(query))
        .pipe(map((page) => ({ ...page, limit: page.limit ?? null }))),
  });
  /** Registered users: the total of the last page asked without filters. */
  protected readonly total = linkedSignal<number, number>({
    source: () =>
      !this.users.loaded() || Object.keys(this.users.query()?.filters ?? {}).length
        ? -1
        : this.users.total(),
    computation: (total, previous) => (total >= 0 ? total : (previous?.value ?? 0)),
  });

  protected readonly feedback = signal<{
    kind: 'success' | 'error';
    messages: BackendMessage[];
  } | null>(null);

  protected isAdmin(user: AdminUser): boolean {
    return user.roles.includes('ADMIN');
  }

  /** "Link": Clash of Clans accounts linked by hand, without the in-game token. */
  protected openLink(user: AdminUser): void {
    this.dialog
      .open<LinkPlayersDialog, AdminUserDialogData, AdminUser>(LinkPlayersDialog, {
        ...DIALOG_CONFIG,
        data: { user },
      })
      .afterClosed()
      .subscribe((updated) => updated && this.updated(updated));
  }

  /** "Unlink": one or more of the user's accounts. */
  protected openUnlink(user: AdminUser): void {
    const data: UnlinkPlayersDialogData = { user, updated: (u) => this.replace(u) };
    this.dialog
      .open<UnlinkPlayersDialog, UnlinkPlayersDialogData, AdminUser>(UnlinkPlayersDialog, {
        ...DIALOG_CONFIG,
        data,
      })
      .afterClosed()
      .subscribe((updated) => updated && this.updated(updated));
  }

  /** "Delete": confirmed by typing the username. */
  protected openDelete(user: AdminUser): void {
    this.dialog
      .open<DeleteUserDialog, AdminUserDialogData, boolean>(DeleteUserDialog, {
        ...DIALOG_CONFIG,
        data: { user },
      })
      .afterClosed()
      .subscribe((deleted) => {
        if (!deleted) return;
        this.users.update((page) => ({
          ...page,
          items: page.items.filter((u) => u.id !== user.id),
          total: page.total - 1,
        }));
        this.feedback.set({
          kind: 'success',
          messages: [{ key: 'SUCCESS.USER_DELETED', params: { name: user.username } }],
        });
      });
  }

  /** Gives (`admin`) or takes away the administrator role, once confirmed. */
  protected openRole(user: AdminUser, admin: boolean): void {
    this.feedback.set(null);
    this.dialog
      .open<AdminRoleDialog, AdminRoleDialogData, AdminUser>(AdminRoleDialog, {
        ...DIALOG_CONFIG,
        data: { user, admin },
      })
      .afterClosed()
      .subscribe((updated) => updated && this.updated(updated));
  }

  /** Puts the updated user in the table and says so. */
  private updated(user: AdminUser): void {
    this.replace(user);
    this.feedback.set({
      kind: 'success',
      messages: [{ key: 'SUCCESS.USER_UPDATED', params: { name: user.username } }],
    });
  }

  private replace(user: AdminUser): void {
    this.users.update((page) => ({
      ...page,
      items: page.items.map((u) => (u.id === user.id ? user : u)),
    }));
  }
}
