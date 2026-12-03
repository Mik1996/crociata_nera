import { DOCUMENT } from '@angular/common';
import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { catchError, of } from 'rxjs';
import { CocApiService } from '../api/coc-api';
import { APP_CONFIG } from '../config/app-config';
import { BUILD_GROUP, buildCrest, SiteInfo } from './site-info';

/**
 * The identity of the site (`GET /site`), read once and shared: its name (header, browser tab,
 * documents), its address (documents, share cards) and its pictures (logo and favicon, the mascots
 * together). Until it arrives, and when it cannot be read, the names of the configuration and the
 * pictures of the build stand in.
 */
@Injectable({ providedIn: 'root' })
export class SiteIdentity {
  // Optional: components used in isolation (tests) work without the API and the configuration.
  private readonly api = inject(CocApiService, { optional: true });
  private readonly config = inject(APP_CONFIG, { optional: true });
  private readonly document = inject(DOCUMENT);

  private readonly info = signal<SiteInfo | null>(null);
  private readonly settled = signal(false);
  /** Counts the changes: an answer older than the last change is dropped. */
  private version = 0;

  readonly name = computed(() => this.info()?.name ?? this.config?.clanName ?? '');
  readonly shortName = computed(() => this.info()?.shortName ?? this.name());
  readonly domain = computed(() => this.info()?.domain ?? this.document.location?.host ?? '');
  /** The logo in its sizes; `null` without one (the pages show {@link logoUrl}). */
  readonly logo = computed(() => this.info()?.logo ?? null);
  /** Address of the logo, the build's one without a logo of the site. */
  readonly logoUrl = computed(() => this.logo()?.src ?? this.crest.src);
  /** The crest of the build: the demo's helmet on its build, a neutral shield on the others. */
  readonly crest = buildCrest(this.config?.demoIdentity ?? true);
  /** The mascots together; `null` without a picture of the site outside the demo's build. */
  readonly group = computed(
    () => this.info()?.group ?? ((this.config?.demoIdentity ?? true) ? BUILD_GROUP : null),
  );
  /** Texts rewritten by the administrators, by language (`SiteTextsLoader` lays them over the files). */
  readonly texts = computed(() => this.info()?.texts ?? {}, { equal: sameJson });
  /** `true` once the identity was read, or could not be: the translations wait for it a little. */
  readonly loaded = this.settled.asReadonly();

  constructor() {
    this.refresh();
    // The icons of the tab and of the home screen follow the logo (index.html has the build's ones).
    effect(() => {
      const logo = this.logo();
      if (!logo) return;
      for (const link of this.document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]')) {
        link.href = logo.favicon;
        link.type = 'image/png';
        link.setAttribute('sizes', '32x32');
      }
      const apple = this.document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
      if (apple) apple.href = logo.appleTouch;
    });
  }

  /** Reads the identity again (after the administrators changed it). */
  refresh(): void {
    const version = ++this.version;
    this.api
      ?.getSite()
      .pipe(catchError(() => of(null)))
      .subscribe((site) => {
        if (site && version === this.version) this.info.set(site);
        this.settled.set(true);
      });
    if (!this.api) this.settled.set(true);
  }

  /** Shows a new identity at once (the answer of a change on the administration page). */
  set(site: SiteInfo): void {
    this.version++;
    this.info.set(site);
    this.settled.set(true);
  }
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
