#!/usr/bin/env node
// Gives the production build the settings of its installation (deploy/.env), before `ng build`:
// what the browser needs before it reaches the backend.
//   CLAN_TAG          main clan (the same as the backend's): src/environments/environment.ts
//   SITE_NAME         name shown until the identity of the site arrives: environment.ts
//   SITE_TITLE        <title> of src/index.html (link previews, search engines without JavaScript)
//   SITE_DESCRIPTION  <meta name="description"> of src/index.html
// Each one left empty keeps the file as it is (the repository's: Crociata Nera, the demo).
// Run by deploy/web.Dockerfile; by hand: CLAN_TAG='#ABC' SITE_NAME='Lupi' node scripts/apply-install.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ENVIRONMENT = join(ROOT, 'src/environments/environment.ts');
const INDEX = join(ROOT, 'src/index.html');

const setting = (name) => (process.env[name] ?? '').trim();
const html = (text) =>
  text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const ts = (text) => text.replaceAll('\\', '\\\\').replaceAll("'", "\\'");

/** Replaces the one match of `pattern` in `file`, or stops the build: the file changed shape. */
function replace(file, text, pattern, value) {
  if (!pattern.test(text)) {
    console.error(`[apply-install] ${pattern} not found in ${file}: update scripts/apply-install.mjs`);
    process.exit(1);
  }
  return text.replace(pattern, value);
}

const clanTag = setting('CLAN_TAG').toUpperCase();
if (clanTag && !/^#[0-9A-Z]+$/.test(clanTag)) {
  console.error(`[apply-install] CLAN_TAG must be a Clash of Clans tag such as #2J8JVVCLC, not "${clanTag}"`);
  process.exit(1);
}
const name = setting('SITE_NAME');
const title = setting('SITE_TITLE');
const description = setting('SITE_DESCRIPTION');

let environment = readFileSync(ENVIRONMENT, 'utf8');
if (clanTag) environment = replace(ENVIRONMENT, environment, /clanTag: '[^']*'/, () => `clanTag: '${clanTag}'`);
if (name) environment = replace(ENVIRONMENT, environment, /clanName: '(?:[^'\\]|\\.)*'/, () => `clanName: '${ts(name)}'`);
writeFileSync(ENVIRONMENT, environment);

let index = readFileSync(INDEX, 'utf8');
if (title) index = replace(INDEX, index, /<title>[^<]*<\/title>/, () => `<title>${html(title)}</title>`);
if (description) {
  index = replace(INDEX, index, /<meta name="description" content="[^"]*">/, () => `<meta name="description" content="${html(description)}">`);
}
writeFileSync(INDEX, index);

const applied = Object.entries({ CLAN_TAG: clanTag, SITE_NAME: name, SITE_TITLE: title, SITE_DESCRIPTION: description })
  .filter(([, value]) => value)
  .map(([key]) => key);
console.log(`[apply-install] ${applied.length ? applied.join(', ') : 'nothing to apply: the files of the repository'}`);
