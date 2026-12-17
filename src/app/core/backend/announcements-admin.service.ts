import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { APP_CONFIG } from '../config/app-config';
import { noCache } from '../http/http-cache';
import { LanguageCode } from '../i18n/languages';
import { TableQuery } from '../../shared/components/table/table-filters';
import { TablePage, tableQueryParams } from '../../shared/components/table/table-page';
import {
  Announcement,
  AnnouncementDraftRow,
  AnnouncementDraftsSummary,
  AnnouncementHistoryRow,
  AnnouncementHistorySummary,
  AnnouncementSettings,
  BaseResult,
  NewWarCall,
  WarCallInput,
} from './backend-api.types';

/**
 * Announcements of the Telegram channel (ADMIN role): drafts prepared by the backend when a month
 * or a season closes, a record falls or a player is promoted, published or discarded here. Every
 * request carries the language of the page (`lang`): generated captions and pictures come in it, and
 * a post goes out in it.
 */
@Injectable({ providedIn: 'root' })
export class AnnouncementsAdminService {
  private readonly http = inject(HttpClient);
  private readonly url = `${inject(APP_CONFIG).backendBaseUrl}/admin/announcements`;

  /** A page of the drafts (and those being published), filtered and sorted by the backend. */
  drafts(
    query: TableQuery,
  ): Observable<TablePage<AnnouncementDraftRow, AnnouncementDraftsSummary>> {
    return this.http
      .get<BaseResult<TablePage<AnnouncementDraftRow, AnnouncementDraftsSummary>>>(this.url, {
        params: tableQueryParams(query),
        context: noCache(),
      })
      .pipe(map((response) => response.result!));
  }

  /** A whole announcement: caption (generated ones in `lang`) and pictures. Always fresh: drafts follow the data. */
  get(id: string, lang: LanguageCode): Observable<Announcement> {
    return this.http
      .get<BaseResult<Announcement>>(`${this.url}/${id}`, { params: { lang }, context: noCache() })
      .pipe(map((response) => response.result!));
  }

  /** A page of the announcements published or discarded, filtered and sorted by the backend. */
  history(
    query: TableQuery,
  ): Observable<TablePage<AnnouncementHistoryRow, AnnouncementHistorySummary>> {
    return this.http
      .get<BaseResult<TablePage<AnnouncementHistoryRow, AnnouncementHistorySummary>>>(
        `${this.url}/history`,
        { params: tableQueryParams(query), context: noCache() },
      )
      .pipe(map((response) => response.result!));
  }

  /** Picture `page` (from 1) as JPEG. */
  image(id: string, page: number, lang: LanguageCode): Observable<Blob> {
    return this.http.get(`${this.url}/${id}/images/${page}`, {
      params: { lang },
      responseType: 'blob',
      context: noCache(),
    });
  }

  /** New caption of a draft; `null` goes back to the generated one. */
  updateCaption(id: string, caption: string | null, lang: LanguageCode): Observable<Announcement> {
    return this.http
      .patch<BaseResult<Announcement>>(`${this.url}/${id}`, { caption }, { params: { lang } })
      .pipe(map((response) => response.result!));
  }

  publish(id: string, lang: LanguageCode): Observable<Announcement> {
    return this.http
      .post<BaseResult<Announcement>>(`${this.url}/${id}/publish`, {}, { params: { lang } })
      .pipe(map((response) => response.result!));
  }

  discard(id: string, lang: LanguageCode): Observable<Announcement> {
    return this.http
      .post<BaseResult<Announcement>>(`${this.url}/${id}/discard`, {}, { params: { lang } })
      .pipe(map((response) => response.result!));
  }

  /** Discards several drafts at once; answers the ids discarded (those no longer drafts are left out). */
  discardMany(ids: readonly string[]): Observable<string[]> {
    return this.http
      .post<BaseResult<{ discarded: string[] }>>(`${this.url}/discard`, { ids })
      .pipe(map((response) => response.result!.discarded));
  }

  /** Writes a war call: a new draft (published by hand, or by itself at `scheduledAt` in `lang`). */
  createWarCall(warCall: NewWarCall, lang: LanguageCode): Observable<Announcement> {
    return this.http
      .post<BaseResult<Announcement>>(this.url, warCall, { params: { lang } })
      .pipe(map((response) => response.result!));
  }

  /** Changes what a war call says, while it is a draft. */
  updateWarCall(id: string, warCall: WarCallInput, lang: LanguageCode): Observable<Announcement> {
    return this.http
      .put<BaseResult<Announcement>>(`${this.url}/${id}/war-call`, warCall, { params: { lang } })
      .pipe(map((response) => response.result!));
  }

  /** A draft publishes by itself at `at`, in `lang`; `null`: by hand only. */
  schedule(id: string, at: string | null, lang: LanguageCode): Observable<Announcement> {
    return this.http
      .put<BaseResult<Announcement>>(`${this.url}/${id}/schedule`, { at }, { params: { lang } })
      .pipe(map((response) => response.result!));
  }

  /** Puts the "I'm in / I'm out" buttons on a war call or takes them off (a published post changes at once). */
  setRsvpButtons(id: string, enabled: boolean, lang: LanguageCode): Observable<Announcement> {
    return this.http
      .put<BaseResult<Announcement>>(`${this.url}/${id}/rsvp`, { enabled }, { params: { lang } })
      .pipe(map((response) => response.result!));
  }

  /** Kinds of announcement that get drafts. */
  settings(): Observable<AnnouncementSettings> {
    return this.http
      .get<BaseResult<AnnouncementSettings>>(`${this.url}/settings`, { context: noCache() })
      .pipe(map((response) => response.result!));
  }

  /**
   * Turns kinds, and their automatic publication per clan, on or off (the others stay as they are);
   * answers every kind.
   */
  updateSettings(kinds: AnnouncementSettings['kinds']): Observable<AnnouncementSettings> {
    return this.http
      .put<BaseResult<AnnouncementSettings>>(`${this.url}/settings`, { kinds })
      .pipe(map((response) => response.result!));
  }
}
