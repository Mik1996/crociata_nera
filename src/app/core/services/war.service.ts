import { inject, Injectable } from '@angular/core';
import { map, Observable, of, switchMap } from 'rxjs';
import { TableQuery } from '../../shared/components/table/table-filters';
import { TablePage } from '../../shared/components/table/table-page';
import { CocApiService } from '../api/coc-api';
import { HttpCacheService } from '../http/http-cache.service';
import { ParticipantsSummary, War, WarHistoryRow, WarHistorySummary } from '../models';
import { ParticipantRow } from '../utils/war-stats';

/**
 * Access to the war data of the clans of the alliance (`clanTag`: Crociata Nera, Rossa or d'Oro; left
 * out, the main clan).
 */
@Injectable({ providedIn: 'root' })
export class WarService {
  private readonly api = inject(CocApiService);
  private readonly cache = inject(HttpCacheService);

  /** Forgets the cached war history, so the next read hits the API (manual refresh). */
  refreshHistory(): void {
    this.cache.invalidateMatching('/wars/archive');
    this.cache.invalidateMatching('/warlog');
  }

  /** Forgets the cached current war, so the next read hits the API (manual refresh). */
  refreshCurrentWar(): void {
    this.cache.invalidateMatching('/wars/current');
    this.cache.invalidateMatching('/participants');
  }

  getCurrentWar(clanTag?: string): Observable<War | null> {
    return this.api.getCurrentWar(clanTag);
  }

  /** Ended wars, most recent first (HTTP responses are cached by `cacheInterceptor`). */
  getHistory(clanTag?: string): Observable<War[]> {
    return this.api.getWarHistory(clanTag);
  }

  /** A page of the ended wars (filtered, sorted and paged by the backend), with the record of all. */
  getHistoryTable(
    query: TableQuery,
    clanTag?: string,
  ): Observable<TablePage<WarHistoryRow, WarHistorySummary>> {
    return this.api.getWarHistoryTable(query, clanTag);
  }

  /** A page of the clan's players in a war (filtered, sorted and paged by the backend). */
  getParticipantsTable(
    warId: string,
    query: TableQuery,
    clanTag?: string,
  ): Observable<TablePage<ParticipantRow, ParticipantsSummary>> {
    return this.api.getWarParticipantsTable(warId, query, clanTag);
  }

  getWar(id: string, clanTag?: string): Observable<War | null> {
    return this.api.getWar(id, clanTag);
  }

  /** Most recent war: the current one if present, otherwise the last ended one. */
  getLatestWar(clanTag?: string): Observable<War | null> {
    return this.getCurrentWar(clanTag).pipe(
      switchMap((current) =>
        current
          ? of(current)
          : this.getHistory(clanTag).pipe(map((history) => history[0] ?? null)),
      ),
    );
  }
}
