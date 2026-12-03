import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (path: string) => JSON.parse(readFileSync(join(__dirname, path), 'utf8')) as Record<string, unknown>;

/** English texts of the site (the tests run the browser with `locale: 'en-US'`). */
const EN = read('../../public/i18n/en-US.json');

/**
 * The texts the backend of the stack imported for Crociata Nera (`migrateSiteIdentity`), laid over
 * the translation file as the site does (`SiteTextsLoader`).
 */
const SITE_TEXTS = (read('../../backend/src/modules/site/texts-before-identity.json')['en-US'] ?? {}) as Record<
  string,
  string
>;

/** The clans of the stack (`e2e/stack/start-stack.mjs`), all active. */
const CLAN_NAMES = ['Crociata Nera', 'Crociata Rossa', "Crociata d'Oro"];

/** The parameters every text gets from the site (`SiteTextParser`). */
const SITE_PARAMS: Record<string, string> = {
  site: 'Crociata Nera',
  clans: new Intl.ListFormat('en-US', { type: 'conjunction' }).format(CLAN_NAMES),
  clansOr: new Intl.ListFormat('en-US', { type: 'disjunction' }).format(CLAN_NAMES),
  mainClan: 'Crociata Nera',
  allianceOf: raw('site.allianceOf'),
};

function raw(key: string): string {
  if (SITE_TEXTS[key]) return SITE_TEXTS[key];
  const value = key
    .split('.')
    .reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], EN);
  if (typeof value !== 'string') throw new Error(`missing translation key "${key}" in en-US.json`);
  return value;
}

/**
 * The English text of a translation key, as the site of the stack shows it: its own texts, then
 * ngx-translate's `{{param}}` placeholders filled (those of the site too, the given ones winning).
 * Tests locate UI text by key: a reworded label does not break them, a missing key does.
 */
export function t(key: string, params: Record<string, string | number> = {}): string {
  const all: Record<string, string | number> = { ...SITE_PARAMS, ...params };
  return raw(key).replace(/\{\{\s*(\w+)\s*\}\}/g, (_, name: string) => String(all[name] ?? `{{${name}}}`));
}
