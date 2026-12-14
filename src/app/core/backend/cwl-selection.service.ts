import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { TableQuery } from '../../shared/components/table/table-filters';
import { TablePage, tableQueryParams } from '../../shared/components/table/table-page';
import { APP_CONFIG } from '../config/app-config';
import { keepCache, noCache } from '../http/http-cache';
import {
  BaseResult,
  CwlExclusion,
  CwlLineup,
  CwlLineups,
  CwlRanking,
  CwlRulesState,
  CwlSelection,
  CwlForcedPlace,
  CwlLineupPlace,
  CwlSelectionGroup,
  CwlSelectionPlayer,
  CwlSelectionRules,
  CwlSelectionView,
  CwlSquad,
} from './backend-api.types';

/**
 * Selections of the CWL line-up, one per season (read by every member of the clans): the open one
 * follows the live ranking, closed ones are frozen. Administrators and the leader of the main clan
 * exclude players and close or reopen a selection.
 * Implementations: {@link HttpCwlSelectionService} (backend) and `MockCwlSelectionService` (demo
 * without backend), chosen by `provideCocApi`.
 */
export abstract class CwlSelectionService {
  /** The selection of a season, with the caller's permissions; the open one when `season` is left out. */
  abstract get(season?: string): Observable<CwlSelectionView>;
  /**
   * The players of a selection as a table, filtered, sorted and paged by the backend; one `group` only
   * when given (a line-up lists its starters before its reserves).
   */
  abstract getPlayersTable(
    query: TableQuery,
    season?: string,
    group?: CwlSelectionGroup,
  ): Observable<TablePage<CwlSelectionPlayer>>;
  /**
   * Excludes a player from the open selection, or from every season `untilRevoked`
   * (`permissions.manage`); excluding again replaces reason and duration.
   */
  abstract exclude(
    tag: string,
    reason: string | null,
    untilRevoked: boolean,
  ): Observable<CwlExclusion>;
  /** Takes an excluded player back into the line-up (`permissions.manage`). */
  abstract readmit(tag: string): Observable<void>;
  /**
   * Forces a player into a place of a line-up of the open selection, or of every season
   * `untilRevoked` (`permissions.manage`); replaces an exclusion or another forced place.
   */
  abstract place(
    tag: string,
    place: CwlLineupPlace,
    reason: string | null,
    untilRevoked: boolean,
  ): Observable<CwlForcedPlace>;
  /** The ranking places the player again: their forced place (or exclusion) goes. */
  abstract unplace(tag: string): Observable<void>;
  /**
   * Closes the open selection: its ranking is frozen, the next season opens (`permissions.manage`).
   * `lineups`: the main clan's and the overflow clan's line-ups picked by hand (the other eligible
   * players go to the bench); one left out is filled from the ranking. Reopening drops them.
   */
  abstract close(season: string, lineups?: CwlLineups): Observable<CwlSelection>;
  /**
   * Picks again one line-up of a closed selection while its clan's CWL has not started
   * (`permissions.lineups`, `editableLineups`); the other line-up stays as it is.
   */
  abstract updateLineup(season: string, squad: CwlSquad, lineup: CwlLineup): Observable<CwlSelection>;
  /** Opens a closed selection again, while its CWL has not started (`permissions.manage`). */
  abstract reopen(season: string): Observable<CwlSelection>;
  /** The rules of the ranking, the original ones and their history (`permissions.manage`). */
  abstract getRules(): Observable<CwlRulesState>;
  /**
   * Saves the rules (`permissions.manage`): the open selection follows them at once.
   * `restoredDefaults`: they are the originals put back (marked so in the history).
   */
  abstract saveRules(rules: CwlSelectionRules, restoredDefaults: boolean): Observable<CwlRulesState>;
  /** The open selection ranked with rules not saved yet (`permissions.manage`). */
  abstract previewRules(rules: CwlSelectionRules): Observable<CwlRanking>;
}

/** Most characters of the reason of an exclusion (same limit as the backend). */
export const MAX_EXCLUSION_REASON_LENGTH = 200;

@Injectable()
export class HttpCwlSelectionService extends CwlSelectionService {
  private readonly http = inject(HttpClient);
  private readonly url = `${inject(APP_CONFIG).backendBaseUrl}/cwl/selection`;

  get(season?: string): Observable<CwlSelectionView> {
    // Always fresh: the ranking follows the members, their town halls, the wars and the exclusions.
    return this.http
      .get<BaseResult<CwlSelectionView>>(this.url, {
        params: season ? { season } : {},
        context: noCache(),
      })
      .pipe(map((response) => response.result!));
  }

  getPlayersTable(
    query: TableQuery,
    season?: string,
    group?: CwlSelectionGroup,
  ): Observable<TablePage<CwlSelectionPlayer>> {
    return this.http
      .get<BaseResult<TablePage<CwlSelectionPlayer>>>(`${this.url}/players`, {
        params: {
          ...tableQueryParams(query),
          ...(season ? { season } : {}),
          ...(group ? { group } : {}),
        },
        context: noCache(),
      })
      .pipe(map((response) => response.result!));
  }

  exclude(tag: string, reason: string | null, untilRevoked: boolean): Observable<CwlExclusion> {
    return this.http
      .put<BaseResult<CwlExclusion>>(this.exclusionUrl(tag), { reason, untilRevoked })
      .pipe(map((response) => response.result!));
  }

  close(season: string, lineups: CwlLineups = {}): Observable<CwlSelection> {
    return this.http
      .post<BaseResult<CwlSelection>>(`${this.url}/${encodeURIComponent(season)}/close`, {
        lineup: lineups.main ?? null,
        overflowLineup: lineups.overflow ?? null,
      })
      .pipe(map((response) => response.result!));
  }

  updateLineup(season: string, squad: CwlSquad, lineup: CwlLineup): Observable<CwlSelection> {
    return this.http
      .put<BaseResult<CwlSelection>>(`${this.url}/${encodeURIComponent(season)}/lineup`, {
        squad,
        ...lineup,
      })
      .pipe(map((response) => response.result!));
  }

  reopen(season: string): Observable<CwlSelection> {
    return this.http
      .post<BaseResult<CwlSelection>>(`${this.url}/${encodeURIComponent(season)}/reopen`, {})
      .pipe(map((response) => response.result!));
  }

  getRules(): Observable<CwlRulesState> {
    return this.http
      .get<BaseResult<CwlRulesState>>(`${this.url}/rules`, { context: noCache() })
      .pipe(map((response) => response.result!));
  }

  saveRules(rules: CwlSelectionRules, restoredDefaults: boolean): Observable<CwlRulesState> {
    return this.http
      .put<BaseResult<CwlRulesState>>(`${this.url}/rules`, { rules, restoredDefaults })
      .pipe(map((response) => response.result!));
  }

  previewRules(rules: CwlSelectionRules): Observable<CwlRanking> {
    return this.http
      // Nothing changes: the cache stays.
      .post<BaseResult<CwlRanking>>(`${this.url}/rules/preview`, { rules }, { context: keepCache() })
      .pipe(map((response) => response.result!));
  }

  readmit(tag: string): Observable<void> {
    return this.http.delete<BaseResult<null>>(this.exclusionUrl(tag)).pipe(map(() => undefined));
  }

  place(
    tag: string,
    place: CwlLineupPlace,
    reason: string | null,
    untilRevoked: boolean,
  ): Observable<CwlForcedPlace> {
    return this.http
      .put<BaseResult<CwlForcedPlace>>(this.placementUrl(tag), { ...place, reason, untilRevoked })
      .pipe(map((response) => response.result!));
  }

  unplace(tag: string): Observable<void> {
    return this.http.delete<BaseResult<null>>(this.placementUrl(tag)).pipe(map(() => undefined));
  }

  /** The tag goes in the path without `#`. */
  private exclusionUrl(tag: string): string {
    return `${this.url}/exclusions/${encodeURIComponent(tag.replace(/^#/, ''))}`;
  }

  private placementUrl(tag: string): string {
    return `${this.url}/placements/${encodeURIComponent(tag.replace(/^#/, ''))}`;
  }
}
