import { EnvironmentProviders, inject, provideAppInitializer, Provider } from '@angular/core';
import { MatPaginatorIntl } from '@angular/material/paginator';
import { TitleStrategy } from '@angular/router';
import { provideTranslateLoader, provideTranslateParser, provideTranslateService } from '@ngx-translate/core';
import { catchError, firstValueFrom, of } from 'rxjs';
import { LanguageService } from './language.service';
import { DEFAULT_LANGUAGE } from './languages';
import { PageTitleStrategy } from './page-title-strategy';
import { SiteTextParser } from './site-text-parser';
import { SiteTextsLoader } from './site-texts-loader';
import { TranslatedPaginatorIntl } from './paginator-intl';

/**
 * Internationalisation with ngx-translate.
 * Translations live in `public/i18n/<code>.json` and are downloaded on demand, with the texts the
 * administrators rewrote laid over them (`SiteTextsLoader`) and the parameters of the site
 * (`SiteTextParser`: `{{site}}`, `{{clans}}`…);
 * startup waits for the initial language so keys are never shown instead of texts.
 */
export function provideI18n(): (Provider | EnvironmentProviders)[] {
  return [
    provideTranslateService({
      fallbackLang: DEFAULT_LANGUAGE,
      // The files with the texts the administrators rewrote, and the parameters of the site.
      loader: provideTranslateLoader(SiteTextsLoader),
      parser: provideTranslateParser(SiteTextParser),
    }),
    provideAppInitializer(() => {
      const language = inject(LanguageService);
      return firstValueFrom(language.use(language.initial()).pipe(catchError(() => of(null))));
    }),
    { provide: TitleStrategy, useClass: PageTitleStrategy },
    { provide: MatPaginatorIntl, useClass: TranslatedPaginatorIntl },
  ];
}
