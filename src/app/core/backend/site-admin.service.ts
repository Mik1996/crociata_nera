import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { APP_CONFIG } from '../config/app-config';
import { noCache } from '../http/http-cache';
import { SiteIdentity } from '../site/site-identity';
import { BackendSite, SiteInfo, siteInfo } from '../site/site-info';
import { SiteTexts } from '../site/site-texts';
import { BaseResult } from './backend-api.types';

/** Pictures of the site: its logo (icons drawn from it) and the mascots together. */
export type SiteImageSlot = 'logo' | 'group';

/** The names of the site, and the texts it rewrote (`SITE_TEXT_KEYS`: the saved ones are replaced). */
export interface SiteSettings {
  name: string;
  shortName: string;
  texts: SiteTexts;
}

/**
 * The identity of the site (ADMIN role): names, pictures and texts. Every change is shown at once by the
 * whole site ({@link SiteIdentity}).
 */
@Injectable({ providedIn: 'root' })
export class SiteAdminService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(APP_CONFIG);
  private readonly identity = inject(SiteIdentity);

  /** The identity as saved now (never from a cache). */
  get(): Observable<SiteInfo> {
    return this.http
      .get<BaseResult<BackendSite>>(`${this.config.backendBaseUrl}/site`, { context: noCache() })
      .pipe(map((response) => this.info(response.result!)));
  }

  update(settings: Partial<SiteSettings>): Observable<SiteInfo> {
    return this.http
      .patch<BaseResult<BackendSite>>(`${this.config.backendBaseUrl}/admin/site`, settings)
      .pipe(map((response) => this.changed(response.result!)));
  }

  /** A new logo or group picture (PNG or WebP with a transparent background). */
  setImage(slot: SiteImageSlot, image: Blob): Observable<SiteInfo> {
    const form = new FormData();
    form.append('image', image, image.type === 'image/png' ? 'image.png' : 'image.webp');
    return this.http
      .put<BaseResult<BackendSite>>(this.imageUrl(slot), form)
      .pipe(map((response) => this.changed(response.result!)));
  }

  deleteImage(slot: SiteImageSlot): Observable<SiteInfo> {
    return this.http
      .delete<BaseResult<BackendSite>>(this.imageUrl(slot))
      .pipe(map((response) => this.changed(response.result!)));
  }

  private imageUrl(slot: SiteImageSlot): string {
    return `${this.config.backendBaseUrl}/admin/site/images/${slot}`;
  }

  private info(site: BackendSite): SiteInfo {
    return siteInfo(
      site,
      (key, variant) => `${this.config.backendBaseUrl}/clan-images/${encodeURIComponent(key)}/${variant}`,
    );
  }

  /** A saved change: the whole site shows it. */
  private changed(site: BackendSite): SiteInfo {
    const info = this.info(site);
    this.identity.set(info);
    return info;
  }
}
