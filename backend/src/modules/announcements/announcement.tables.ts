import { isValidObjectId } from 'mongoose';
import { defineTable, queryTable, TablePage, TableQuery } from '@/lib/table/table-query';
import { UserModel } from '@/modules/auth/user.model';
import { AnnouncementData } from './announcement-data';
import { ANNOUNCEMENT_KINDS, AnnouncementKind, AnnouncementModel, AnnouncementState } from './announcement.model';
import { AnnouncementLanguage } from './announcement-texts';
import { AnnouncementSubject, chatUsernames, postUrlOf, subjectFields } from './announcements.service';

/**
 * The two tables of the Announcements tab of the Publications page, filtered, sorted and paged:
 * the drafts waiting for a decision (`GET /admin/announcements`) and those already published or
 * discarded (`GET /admin/announcements/history`). Rows only name the announcements: no caption nor
 * pictures (drawing them is the costly part); `GET /admin/announcements/{id}` gives a whole one.
 */

export const OPEN_STATES = [AnnouncementState.DRAFT, AnnouncementState.PUBLISHING] as const;
type OpenState = (typeof OPEN_STATES)[number];
export const DECIDED_STATES = [AnnouncementState.PUBLISHED, AnnouncementState.DISCARDED] as const;
type DecidedState = (typeof DECIDED_STATES)[number];

/** Fields of both tables. */
interface AnnouncementRow extends AnnouncementSubject {
  id: string;
  kind: AnnouncementKind;
  clanTag: string;
  /** Period (`2026-11`), record name, player tag, war key or start of the weekend (as `Announcement.subject`). */
  subject: string;
}

export interface AnnouncementDraftRow extends AnnouncementRow {
  state: OpenState;
  /** When the draft was prepared. */
  createdAt: string;
  /** The caption was written by an administrator. */
  captionEdited: boolean;
  /** The last publication failed (Telegram's error in the whole announcement). */
  failed: boolean;
  /** A publication was interrupted: the post may already be in the channel. */
  interrupted: boolean;
  /** When it publishes by itself; `null`: by hand only. */
  scheduledAt: string | null;
}

export interface AnnouncementHistoryRow extends AnnouncementRow {
  state: DecidedState;
  /** When it was published, or discarded. */
  date: string;
  /** Language it was published in; `null` for a discarded one. */
  language: AnnouncementLanguage | null;
  /** Username of the administrator who published or discarded it; `null` when unknown (user deleted). */
  decidedBy: string | null;
  /** Link of the post in a public channel; `null` otherwise. */
  postUrl: string | null;
}

/** Clans met in a table (whatever the filters), for the options of its clan filter. */
export interface AnnouncementClans {
  clans: { tag: string; name: string }[];
}

export type AnnouncementDraftsPage = TablePage<AnnouncementDraftRow> & {
  summary: AnnouncementClans & {
    /** Drafts waiting for a decision, whatever the filters (the badges of the menu). */
    drafts: number;
  };
};
export type AnnouncementHistoryPage = TablePage<AnnouncementHistoryRow> & { summary: AnnouncementClans };

/** Columns shared by both tables. */
const COMMON_COLUMNS = {
  kind: { label: 'kind of announcement', filter: 'select', options: ANNOUNCEMENT_KINDS, sort: true },
  clan: { label: 'clan tag', filter: 'select', value: (r: AnnouncementRow) => r.clanTag, sort: (r: AnnouncementRow) => r.clanName },
  title: {
    label: 'the clan, the player, the opponent, the league or the subject (period, record name, tag)',
    filter: 'text',
    value: (r: AnnouncementRow) => [r.clanName, r.playerName, r.opponentName, r.leagueName, r.subject].filter((t): t is string => !!t),
  },
} as const;

export const ANNOUNCEMENT_DRAFTS_TABLE = defineTable<AnnouncementDraftRow>(
  {
    ...COMMON_COLUMNS,
    createdAt: { label: 'preparation', filter: 'date', sort: true },
    attention: {
      label: 'needs a check (publication failed or interrupted)',
      filter: 'boolean',
      value: (r) => r.failed || r.interrupted,
    },
  },
  { sort: 'createdAt', order: 'desc' },
);

export const ANNOUNCEMENT_HISTORY_TABLE = defineTable<AnnouncementHistoryRow>(
  {
    ...COMMON_COLUMNS,
    state: { label: 'state', filter: 'select', options: DECIDED_STATES, sort: true },
    date: { label: 'publication or discard', filter: 'date', sort: true },
    decidedBy: { label: 'the administrator who decided', filter: 'text', sort: true },
  },
  { sort: 'date', order: 'desc' },
);

function clansOf(rows: readonly AnnouncementRow[]): AnnouncementClans['clans'] {
  const clans = new Map(rows.map((r) => [r.clanTag, r.clanName]));
  return [...clans].map(([tag, name]) => ({ tag, name })).sort((a, b) => a.name.localeCompare(b.name));
}

/** A page of the drafts (and those being published), newest first by default. */
export async function listAnnouncementDrafts(query: TableQuery): Promise<AnnouncementDraftsPage> {
  const docs = await AnnouncementModel.find({ state: { $in: OPEN_STATES } })
    .select('kind state clanTag subject data createdAt caption error interrupted schedule')
    .lean();
  const rows: AnnouncementDraftRow[] = docs.map((doc) => ({
    id: doc._id.toString(),
    kind: doc.kind as AnnouncementKind,
    state: doc.state as OpenState,
    clanTag: doc.clanTag,
    subject: doc.subject,
    ...subjectFields(doc.data as AnnouncementData),
    createdAt: doc.createdAt.toISOString(),
    captionEdited: doc.caption !== null,
    failed: !!doc.error,
    interrupted: doc.interrupted ?? false,
    scheduledAt: doc.schedule?.at.toISOString() ?? null,
  }));
  return {
    ...queryTable(rows, ANNOUNCEMENT_DRAFTS_TABLE, query),
    summary: { clans: clansOf(rows), drafts: rows.filter((r) => r.state === AnnouncementState.DRAFT).length },
  };
}

/** Every announcement published or discarded, as rows (a few per week: kept in memory per request). */
async function historyRows(): Promise<AnnouncementHistoryRow[]> {
  const [docs, usernames] = await Promise.all([
    AnnouncementModel.find({ state: { $in: DECIDED_STATES } })
      .select('kind state clanTag subject data publishedAt updatedAt language chatId messageIds decidedBy')
      .lean(),
    chatUsernames(),
  ]);
  const userIds = [...new Set(docs.map((d) => d.decidedBy).filter((id): id is string => !!id && isValidObjectId(id)))];
  const users = new Map(
    (await UserModel.find({ _id: { $in: userIds } }).select('username').lean()).map((u) => [u._id.toString(), u.username]),
  );
  return docs.map((doc) => {
    const state = doc.state as DecidedState;
    return {
      id: doc._id.toString(),
      kind: doc.kind as AnnouncementKind,
      state,
      clanTag: doc.clanTag,
      subject: doc.subject,
      ...subjectFields(doc.data as AnnouncementData),
      date: (doc.publishedAt ?? doc.updatedAt).toISOString(),
      language: state === AnnouncementState.PUBLISHED ? ((doc.language as AnnouncementLanguage | null) ?? null) : null,
      decidedBy: (doc.decidedBy && users.get(doc.decidedBy)) ?? null,
      postUrl: postUrlOf(doc, usernames),
    };
  });
}

/** A page of the history, with the clans met in it (whatever the filters). */
export async function listAnnouncementHistory(query: TableQuery): Promise<AnnouncementHistoryPage> {
  const rows = await historyRows();
  return { ...queryTable(rows, ANNOUNCEMENT_HISTORY_TABLE, query), summary: { clans: clansOf(rows) } };
}
