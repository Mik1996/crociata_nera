import { DOCUMENT } from '@angular/common';
import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  Signal,
  signal,
  untracked,
} from '@angular/core';
import { PreferredClan } from '../../shared/components/clan-switch/preferred-clan';
import { clanLookClasses, clanLookColors } from '../../shared/directives/clan-look';
import { SiteClan } from '../clans/site-clan';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/**
 * localStorage key of the colours last worn, read by the inline script of `src/index.html` before the
 * app boots (keep the two in step): `{ classes, base?, accent? }`.
 */
export const CLAN_THEME_STORAGE_KEY = 'crociata-nera.look';

/** What `<html>` wears: the look classes and, for a custom look, the clan's two colours. */
interface Worn {
  classes: string;
  base?: string;
  accent?: string;
}

/**
 * The clans of the pages on screen and the clan the site wears now: what pages and page headers need
 * of {@link ClanTheme}, without its dependencies (the user's accounts and clans).
 */
@Injectable({ providedIn: 'root' })
export class ShownClans {
  private readonly pages = signal<readonly Signal<SiteClan | undefined>[]>([]);
  /** The clan of the last page opened that shows one; `null` with none (`undefined`: being read). */
  readonly last: Signal<SiteClan | undefined | null> = computed(() => {
    const pages = this.pages();
    return pages.length ? pages[pages.length - 1]!() : null;
  });
  /** The clan whose colours the site wears now (the last one known while the next is worked out). */
  readonly worn = signal<SiteClan | null>(null);

  /**
   * Makes the site wear the clan a page shows, until `release` is called (the page is left).
   * {@link wearShownClan} does it for a component.
   */
  show(clan: Signal<SiteClan | undefined>): () => void {
    this.pages.update((pages) => [...pages, clan]);
    return () => this.pages.update((pages) => pages.filter((p) => p !== clan));
  }
}

/**
 * The colours of the site: the accents (header, buttons, frames, active menu item, stat tiles, page
 * scenes) follow the clan whose data the page shows (`?clan=`, the clan switch: {@link ShownClans});
 * pages without a clan wear the signed-in user's clan ({@link PreferredClan}), the main clan (black)
 * for everybody else. Created by the shell.
 *
 * The clan's look goes on `<html>` as its `cn-look--*` classes (and `--cn-look-base`/`--cn-look-accent`
 * for a custom look): `src/styles.scss` lays the `theme-accents-<look>` tokens of the palette over the
 * iron theme, and the `--cn-look-*` tokens reach the page scenes. While the clan is still being worked
 * out the last colours stay; a change cross-fades with a View Transition (unless the user prefers
 * reduced motion) and is remembered for the next start.
 */
@Injectable({ providedIn: 'root' })
export class ClanTheme {
  private readonly document = inject(DOCUMENT);
  private readonly preferred = inject(PreferredClan);
  private readonly shown = inject(ShownClans);
  private worn: Worn | null = null;

  /** The clan whose colours the site wears; `undefined` while it is being worked out. */
  readonly clan: Signal<SiteClan | undefined> = computed(() => {
    const page = this.shown.last();
    return page === null ? this.preferred.clan() : page;
  });
  /** The clan whose colours the site wears now (the last one known while the next is worked out). */
  readonly current = this.shown.worn.asReadonly();

  constructor() {
    effect(() => {
      const clan = this.clan();
      if (clan) untracked(() => this.wear(clan));
    });
  }

  private wear(clan: SiteClan): void {
    this.shown.worn.set(clan);
    const colors = clanLookColors(clan);
    const next: Worn = { classes: clanLookClasses(clan), ...(colors ?? {}) };
    if (sameWorn(this.worn, next)) return;
    const first = this.worn === null;
    this.worn = next;
    save(next);
    const apply = () => applyTo(this.document.documentElement, next);
    const reducedMotion =
      this.document.defaultView?.matchMedia?.(REDUCED_MOTION_QUERY)?.matches ?? false;
    // The first colours are those the inline script already put on: nothing to fade.
    if (first || reducedMotion || typeof this.document.startViewTransition !== 'function') {
      apply();
      return;
    }
    this.document.startViewTransition(apply);
  }
}

/**
 * Makes the site wear, while the calling component lives, the colours of the clan it shows. Call in
 * an injection context (a page's field initialiser).
 */
export function wearShownClan(clan: Signal<SiteClan | undefined>): void {
  const release = inject(ShownClans).show(clan);
  inject(DestroyRef).onDestroy(release);
}

function sameWorn(a: Worn | null, b: Worn): boolean {
  return !!a && a.classes === b.classes && a.base === b.base && a.accent === b.accent;
}

function applyTo(html: HTMLElement, worn: Worn): void {
  for (const name of [...html.classList]) {
    if (name.startsWith('cn-look--')) html.classList.remove(name);
  }
  html.classList.add(...worn.classes.split(' '));
  for (const [token, value] of [
    ['--cn-look-base', worn.base],
    ['--cn-look-accent', worn.accent],
  ] as const) {
    if (value) html.style.setProperty(token, value);
    else html.style.removeProperty(token);
  }
}

function save(worn: Worn): void {
  try {
    localStorage.setItem(CLAN_THEME_STORAGE_KEY, JSON.stringify(worn));
  } catch {
    // Storage unavailable (e.g. private browsing): the next start begins in black.
  }
}
