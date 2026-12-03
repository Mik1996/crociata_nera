import { TestBed } from '@angular/core/testing';
import {
  provideTranslateLoader,
  provideTranslateParser,
  provideTranslateService,
  TranslateLoader,
  TranslateService,
  TranslationObject,
} from '@ngx-translate/core';
import { Observable, of } from 'rxjs';
import enUS from '../../../public/i18n/en-US.json';
import esES from '../../../public/i18n/es-ES.json';
import itIT from '../../../public/i18n/it-IT.json';
import { SiteNames, SiteTextNames, SiteTextParser } from '../core/i18n/site-text-parser';
import { withTexts } from '../core/i18n/site-texts-loader';
import { SiteTexts } from '../core/site/site-texts';

export const TRANSLATIONS: Record<string, TranslationObject> = { 'it-IT': itIT, 'en-US': enUS, 'es-ES': esES };

/** Synchronous loader with the real translation files: in tests the texts are available immediately. */
class TestLoader implements TranslateLoader {
  getTranslation(lang: string): Observable<TranslationObject> {
    return of(TRANSLATIONS[lang] ?? {});
  }
}

/**
 * ngx-translate configured in Italian, for tests (registered in `src/test-providers.ts`), with the
 * parameters of the site (`{{site}}`, `{{clans}}`…) as in the application.
 */
export const provideI18nTest = () =>
  provideTranslateService({
    lang: 'it-IT',
    fallbackLang: 'it-IT',
    loader: provideTranslateLoader(TestLoader),
    parser: provideTranslateParser(SiteTextParser),
  });

/**
 * Speaks as a site would in the application (`SiteTextsLoader`): its rewritten texts laid over the
 * translation files, and the names behind `{{site}}`, `{{clans}}`… Call it after configuring TestBed.
 */
export function useSiteTexts(texts: SiteTexts, names: Partial<SiteNames> = {}): void {
  const translate = TestBed.inject(TranslateService);
  for (const [lang, file] of Object.entries(TRANSLATIONS)) translate.setTranslation(lang, withTexts(file, texts[lang]), false);
  TestBed.inject(SiteTextNames).names.update((current) => ({ ...current, ...names }));
}
