import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { APP_CONFIG } from '../config/app-config';
import { noCache } from '../http/http-cache';
import { AlertSettings, AlertSettingsChanges, BaseResult } from './backend-api.types';

/**
 * Live alerts of the alerts chat (ADMIN role): which kinds go out for which clan while wars, CWL and
 * Raid Weekends are played, in which language, when the reminders go out; a test message.
 */
@Injectable({ providedIn: 'root' })
export class AlertsAdminService {
  private readonly http = inject(HttpClient);
  private readonly url = `${inject(APP_CONFIG).backendBaseUrl}/admin/alerts`;

  settings(): Observable<AlertSettings> {
    return this.http
      .get<BaseResult<AlertSettings>>(`${this.url}/settings`, { context: noCache() })
      .pipe(map((response) => response.result!));
  }

  /** Changes the fields given (switches: only those listed). */
  updateSettings(changes: AlertSettingsChanges): Observable<AlertSettings> {
    return this.http
      .put<BaseResult<AlertSettings>>(`${this.url}/settings`, changes)
      .pipe(map((response) => response.result!));
  }

  /**
   * Sends a sample of every kind of alert to the alerts chat, for a clan (default: the main one).
   * Development only: the backend answers 404 in production. Resolves to how many were sent.
   */
  sendSamples(clanTag?: string): Observable<number> {
    return this.http
      .post<BaseResult<{ count: number }>>(`${this.url}/samples`, clanTag ? { clanTag } : {})
      .pipe(map((response) => response.result!.count));
  }

  /** Sends a test message to the alerts chat. */
  sendTest(): Observable<void> {
    return this.http.post<BaseResult<null>>(`${this.url}/test`, {}).pipe(map(() => undefined));
  }
}
