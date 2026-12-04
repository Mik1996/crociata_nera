/**
 * Texts of the site the administrators may rewrite, in each language (`/admin/site`): what tells
 * the story of the alliance (search results, the welcome page, its rules) rather than how the site
 * works. The translation files hold neutral texts; what is saved here replaces them. Same list as
 * `SITE_TEXT_KEYS` of `src/app/core/site/site-texts.ts` (checked by `test/site.test.ts`).
 */
export const SITE_TEXT_KEYS = [
  'site.allianceOf',
  'seo.home.title',
  'seo.home.description',
  'seo.join.title',
  'seo.join.description',
  'nav.group.alliance',
  'kicker.players',
  'join.subtitle',
  'profile.access.notMember',
  'welcome.recruit.text',
  'welcome.acts.prologueTitle',
  'welcome.acts.army.tagline',
  'welcome.acts.capital.tagline',
  'welcome.acts.war.tagline',
  'welcome.acts.annals.tagline',
  'welcome.acts.code.tagline',
  'welcome.acts.legion.title',
  'welcome.acts.legion.tagline',
  'welcome.legion.unit',
  'welcome.rules.values.1',
  'welcome.rules.values.2',
  'welcome.rules.values.3',
  'welcome.rules.war.1',
  'welcome.rules.war.2',
  'welcome.rules.war.3',
  'welcome.rules.capital.1',
  'welcome.rules.capital.2',
  'welcome.rules.capital.3',
  'welcome.rules.forbidden.1',
  'welcome.rules.forbidden.2',
  'welcome.rules.forbidden.3',
  'welcome.rules.requirements.note',
] as const;
export type SiteTextKey = (typeof SITE_TEXT_KEYS)[number];

/** Languages of the site (`public/i18n/<code>.json`). */
export const SITE_LANGUAGES = ['it-IT', 'en-US', 'es-ES'] as const;
export type SiteLanguage = (typeof SITE_LANGUAGES)[number];

/** Longest text: a description for search engines is the longest one (about 160 characters shown). */
export const MAX_SITE_TEXT = 400;

/** Rewritten texts by language, then by key; a key left out keeps the text of the translation file. */
export type SiteTexts = Partial<Record<SiteLanguage, Partial<Record<SiteTextKey, string>>>>;
