import { HttpClient } from '@angular/common/http';
import { effect, EffectRef, inject, Injectable, Injector, untracked } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { TranslateLoader, TranslateService, TranslationObject } from '@ngx-translate/core';
import { asapScheduler, defer, filter, forkJoin, map, Observable, race, subscribeOn, take, tap, timer } from 'rxjs';
import { AllianceClans } from '../clans/alliance-clans';
import { SiteIdentity } from '../site/site-identity';
import { SiteTexts } from '../site/site-texts';
import { SiteNames, SiteTextNames } from './site-text-parser';

/** How long the first translations wait for the identity of the site (its rewritten texts). */
const SITE_WAIT_MS = 3000;

/**
 * Loads `public/i18n/<code>.json` and lays over it the texts the administrators rewrote
 * (`SiteIdentity.texts`). When they change (or the identity arrives after the translations, or the
 * names the texts carry change: site, clans), the loaded languages are set again, so every
 * translation on screen follows without a reload.
 */
@Injectable()
export class SiteTextsLoader implements TranslateLoader {
  private readonly http = inject(HttpClient);
  // Read lazily: the loader is built with TranslateService.
  private readonly injector = inject(Injector);
  /** The translation files read, by language. */
  private readonly files = new Map<string, TranslationObject>();
  /** What the loaded languages were last set from. */
  private applied: string | null = null;
  private watcher: EffectRef | null = null;

  getTranslation(lang: string): Observable<TranslationObject> {
    // Not at once: the first language is asked while TranslateService is being built, and the
    // requests of the site go through the auth interceptor, whose AuthService needs TranslateService.
    return defer(() => this.load(lang)).pipe(subscribeOn(asapScheduler));
  }

  private load(lang: string): Observable<TranslationObject> {
    const site = this.injector.get(SiteIdentity);
    this.watch(site);
    // The identity, or nothing after a short wait (it will be laid over when it arrives).
    const ready = race(
      toObservable(site.loaded, { injector: this.injector }).pipe(filter(Boolean)),
      timer(SITE_WAIT_MS),
    ).pipe(take(1));
    return forkJoin([this.http.get<TranslationObject>(`i18n/${lang}.json`), ready]).pipe(
      tap(([file]) => this.files.set(lang, file)),
      map(([file]) => withTexts(file, untracked(site.texts)[lang])),
    );
  }

  /** Sets the loaded languages again when what they show changes. */
  private watch(site: SiteIdentity): void {
    if (this.watcher) return;
    const clans = this.injector.get(AllianceClans);
    const params = this.injector.get(SiteTextNames);
    this.watcher = effect(
      () => {
        const texts = site.texts();
        const names: SiteNames = {
          site: site.name(),
          clans: clans.active().map((c) => c.name),
          mainClan: clans.main().name,
        };
        const state = JSON.stringify([texts, names]);
        if (state === this.applied) return;
        const first = this.applied === null;
        this.applied = state;
        // The names make the parameters of `SiteTextParser`: the texts are drawn again with them.
        untracked(() => {
          params.names.set(names);
          if (!first) this.apply(texts);
        });
      },
      { injector: this.injector },
    );
  }

  private apply(texts: SiteTexts): void {
    const translate = this.injector.get(TranslateService);
    for (const [lang, file] of this.files) translate.setTranslation(lang, withTexts(file, texts[lang]), false);
  }
}

/** A translation file with the rewritten texts (`a.b.c` keys) in place of its own. */
export function withTexts(file: TranslationObject, texts: Partial<Record<string, string>> | undefined): TranslationObject {
  const entries = Object.entries(texts ?? {}).filter((e): e is [string, string] => !!e[1]);
  if (!entries.length) return file;
  const result = structuredClone(file) as Record<string, unknown>;
  for (const [key, text] of entries) {
    const path = key.split('.');
    let node = result;
    for (const part of path.slice(0, -1)) {
      const next = node[part];
      if (!next || typeof next !== 'object') node[part] = {};
      node = node[part] as Record<string, unknown>;
    }
    node[path[path.length - 1]!] = text;
  }
  return result as TranslationObject;
}
