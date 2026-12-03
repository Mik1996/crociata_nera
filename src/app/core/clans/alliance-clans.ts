import { computed, inject, Injectable, signal } from '@angular/core';
import { catchError, of } from 'rxjs';
import { CocApiService } from '../api/coc-api';
import { APP_CONFIG } from '../config/app-config';
import { SiteClan } from './site-clan';

/**
 * The clans of the alliance (`GET /clans`), read once and shared: the main clan (`CLAN_TAG` of the
 * backend) first, then the others in their order. Archived clans are known (their pages and their
 * history stay) but are not offered by the clan switch. Until the clans arrive, and when they cannot
 * be read (backend unreachable), only the main clan of the configuration is known, without pictures.
 */
@Injectable({ providedIn: 'root' })
export class AllianceClans {
  // Optional: components used in isolation (tests) work without the API.
  private readonly api = inject(CocApiService, { optional: true });
  // Optional too: without a configuration (tests of single components) the main clan is nameless.
  private readonly config = inject(APP_CONFIG, { optional: true });

  private readonly loadedClans = signal<SiteClan[] | null>(null);

  /** Every clan, archived ones too, the main one first. */
  readonly all = computed<SiteClan[]>(() => this.loadedClans() ?? [this.fallbackMain()]);
  /**
   * `false` until the clans are read (or could not be read: then the main clan of the configuration
   * stands alone): pages that need them wait.
   */
  readonly loaded = computed(() => this.loadedClans() !== null);
  /** The clans followed now, the main one first: the clan switch, the welcome page. */
  readonly active = computed(() => this.all().filter((c) => !c.archived));
  readonly main = computed(() => this.all().find((c) => c.main) ?? this.all()[0]!);
  /** Name of each clan by tag (the clan filters of the tables). */
  readonly names = computed(() => new Map(this.all().map((c) => [c.tag, c.name])));

  constructor() {
    this.refresh();
  }

  /** Reads the clans again (after the administrators changed them). */
  refresh(): void {
    if (!this.api) {
      this.loadedClans.set([this.fallbackMain()]);
      return;
    }
    this.api
      .getClans()
      .pipe(catchError(() => of(null)))
      .subscribe((clans) => {
        if (clans?.length) this.loadedClans.set(clans);
        // Not read: the main clan of the configuration, so that pages do not wait for ever.
        else if (!this.loadedClans()) this.loadedClans.set([this.fallbackMain()]);
      });
  }

  /** A clan by tag, archived ones too. */
  byTag(tag: string | null | undefined): SiteClan | undefined {
    return tag ? this.all().find((c) => c.tag === tag) : undefined;
  }

  /** A clan by the `?clan=` of its pages. */
  bySlug(slug: string | null | undefined): SiteClan | undefined {
    return slug ? this.all().find((c) => c.slug === slug) : undefined;
  }

  /** Place of a clan in the order of the alliance (sorting); unknown clans last. */
  rank(tag: string): number {
    const index = this.all().findIndex((c) => c.tag === tag);
    return index < 0 ? this.all().length : index;
  }

  /**
   * Query parameters of a clan page for a clan (`?clan=<slug>`): always explicit, as a page without
   * them shows the user's own clan.
   */
  query(tag: string): Record<string, string> {
    const clan = this.byTag(tag);
    return clan ? { clan: clan.slug } : {};
  }

  private fallbackMain(): SiteClan {
    return {
      tag: this.config?.clanTag ?? '',
      name: this.config?.clanName ?? '',
      slug: 'main',
      look: 'black',
      colors: null,
      archived: false,
      main: true,
      badgeUrl: null,
      crest: null,
      mascot: {},
    };
  }
}
