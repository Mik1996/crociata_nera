import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { APP_CONFIG } from '../config/app-config';
import { noCache } from '../http/http-cache';
import {
  AdminClan,
  BaseResult,
  ClanImageSlot,
  ClanLookup,
  ClanSettings,
} from './backend-api.types';

/**
 * Clans of the alliance (ADMIN role): the main one (`CLAN_TAG` of the backend) and the others,
 * added, ordered, archived and restored here, with their look and pictures.
 */
@Injectable({ providedIn: 'root' })
export class ClansAdminService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(APP_CONFIG);
  private readonly url = `${this.config.backendBaseUrl}/admin/clans`;

  /** Every clan, archived ones too, the main one first. Always fresh. */
  list(): Observable<AdminClan[]> {
    return this.http
      .get<BaseResult<AdminClan[]>>(this.url, { context: noCache() })
      .pipe(map((response) => response.result!));
  }

  /** A clan of the game, to check its tag before adding it. */
  lookup(tag: string): Observable<ClanLookup> {
    return this.http
      .get<BaseResult<ClanLookup>>(`${this.url}/lookup`, { params: { tag }, context: noCache() })
      .pipe(map((response) => response.result!));
  }

  /** Starts following a clan, from now on. */
  create(tag: string, settings: ClanSettings): Observable<AdminClan> {
    return this.http
      .post<BaseResult<AdminClan>>(this.url, { tag, ...settings })
      .pipe(map((response) => response.result!));
  }

  update(tag: string, settings: Partial<ClanSettings>): Observable<AdminClan> {
    return this.http
      .patch<BaseResult<AdminClan>>(this.clanUrl(tag), settings)
      .pipe(map((response) => response.result!));
  }

  /** The order of every clan but the main one. */
  reorder(tags: string[]): Observable<AdminClan[]> {
    return this.http
      .put<BaseResult<AdminClan[]>>(`${this.url}/order`, { tags })
      .pipe(map((response) => response.result!));
  }

  archive(tag: string): Observable<AdminClan> {
    return this.http
      .post<BaseResult<AdminClan>>(`${this.clanUrl(tag)}/archive`, {})
      .pipe(map((response) => response.result!));
  }

  restore(tag: string): Observable<AdminClan> {
    return this.http
      .post<BaseResult<AdminClan>>(`${this.clanUrl(tag)}/restore`, {})
      .pipe(map((response) => response.result!));
  }

  /** A new crest or pose of the mascot (PNG or WebP with a transparent background). */
  setImage(tag: string, slot: ClanImageSlot, image: Blob): Observable<AdminClan> {
    const form = new FormData();
    form.append('image', image, image.type === 'image/png' ? 'image.png' : 'image.webp');
    return this.http
      .put<BaseResult<AdminClan>>(`${this.clanUrl(tag)}/images/${slot}`, form)
      .pipe(map((response) => response.result!));
  }

  deleteImage(tag: string, slot: ClanImageSlot): Observable<AdminClan> {
    return this.http
      .delete<BaseResult<AdminClan>>(`${this.clanUrl(tag)}/images/${slot}`)
      .pipe(map((response) => response.result!));
  }

  /** Address of a picture of a clan in one of its sizes. */
  imageUrl(key: string, variant: string): string {
    return `${this.config.backendBaseUrl}/clan-images/${key}/${variant}`;
  }

  private clanUrl(tag: string): string {
    return `${this.url}/${encodeURIComponent(tag)}`;
  }
}
