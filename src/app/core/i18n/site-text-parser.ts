import { inject, Injectable, Injector, signal } from '@angular/core';
import {
  InterpolateFunction,
  InterpolationContext,
  InterpolationParameters,
  TranslateDefaultParser,
  TranslateService,
} from '@ngx-translate/core';
import { APP_CONFIG } from '../config/app-config';

/**
 * Parameters every translation may use without the page passing them, so that the translation
 * files speak of any alliance:
 * - `{{site}}`: name of the site;
 * - `{{clans}}` / `{{clansOr}}`: the clans followed now, "A, B e C" / "A, B o C";
 * - `{{mainClan}}`: name of the main clan;
 * - `{{allianceOf}}`: how the alliance is named after "of" (`site.allianceOf`, "dell'alleanza" by
 *   default, rewritable by the administrators).
 *
 * Parameters a page passes win over these.
 */
export const SITE_TEXT_PARAMS = ['site', 'clans', 'clansOr', 'mainClan', 'allianceOf'] as const;

/** The names the parameters of the site are made of. */
export interface SiteNames {
  site: string;
  /** The clans followed now, the main one first. */
  clans: string[];
  mainClan: string;
}

/**
 * The names behind {@link SITE_TEXT_PARAMS}, set by `SiteTextsLoader` from the identity of the site
 * and the clans of the alliance; until then (and in tests) the clan of the configuration.
 */
@Injectable({ providedIn: 'root' })
export class SiteTextNames {
  private readonly config = inject(APP_CONFIG, { optional: true });
  private readonly clanName = this.config?.clanName ?? '';
  readonly names = signal<SiteNames>({ site: this.clanName, clans: [this.clanName], mainClan: this.clanName });
}

/** `TranslateDefaultParser` with the parameters of the site ({@link SITE_TEXT_PARAMS}). */
@Injectable()
export class SiteTextParser extends TranslateDefaultParser {
  // Read lazily: the parser is built with TranslateService.
  private readonly injector = inject(Injector);

  override interpolate(
    expr: InterpolateFunction | string,
    params?: InterpolationParameters,
    context?: InterpolationContext,
  ): string | undefined {
    // Only texts with placeholders need them (most have none).
    if (typeof expr === 'string' && !expr.includes('{{')) return super.interpolate(expr, params, context);
    return super.interpolate(expr, { ...this.siteParams(context?.lang), ...params }, context);
  }

  private siteParams(lang: string | undefined): InterpolationParameters {
    const { site, clans, mainClan } = this.injector.get(SiteTextNames).names();
    const translate = this.injector.get(TranslateService);
    const language = lang ?? translate.getCurrentLang() ?? undefined;
    return {
      site,
      clans: list(clans, language, 'conjunction'),
      clansOr: list(clans, language, 'disjunction'),
      mainClan,
      allianceOf: allianceOf(translate, language),
    };
  }
}

/** "A, B e C" in the language of the text. */
function list(names: string[], language: string | undefined, type: Intl.ListFormatType): string {
  try {
    return new Intl.ListFormat(language, { type }).format(names);
  } catch {
    return names.join(', ');
  }
}

/** `site.allianceOf` of a language, read as it is (it has no placeholders of its own). */
function allianceOf(translate: TranslateService, language: string | undefined): string {
  if (!language) return '';
  const site = translate.getTranslations(language)?.['site'];
  const value = site && typeof site === 'object' ? (site as Record<string, unknown>)['allianceOf'] : null;
  return typeof value === 'string' ? value : '';
}
