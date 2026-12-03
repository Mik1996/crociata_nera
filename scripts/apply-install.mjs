#!/usr/bin/env node
// Gives the production build the settings of its installation (deploy/.env), before `ng build`:
// what the browser needs before it reaches the backend.
//   CLAN_TAG          main clan (the same as the backend's): src/environments/environment.ts. Another
//                     clan than the demo's also swaps the demo's pictures (Crociata Nera's helmet and
//                     Crusaders) for neutral ones: `demoIdentity: false`, the icons of public/ replaced
//                     by scripts/neutral-identity/ (npm run neutral-identity), until a logo is uploaded
//   SITE_NAME         name shown until the identity of the site arrives: environment.ts
//   SITE_TITLE        <title> of src/index.html (link previews, search engines without JavaScript)
//   SITE_DESCRIPTION  <meta name="description"> of src/index.html
//   DOMAIN            address in public/robots.txt, public/sitemap.xml, public/.well-known/security.txt
//   SECURITY_CONTACT  Contact of security.txt (an email, or an https address). On another domain
//                     without it, security.txt is left out: better none than one pointing to us
// Each one left empty keeps the files as they are (the repository's: Crociata Nera, the demo).
// Run by deploy/web.Dockerfile; by hand: CLAN_TAG='#ABC' SITE_NAME='Lupi' node scripts/apply-install.mjs
import { copyFileSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ENVIRONMENT = join(ROOT, 'src/environments/environment.ts');
const INDEX = join(ROOT, 'src/index.html');
const ROBOTS = join(ROOT, 'public/robots.txt');
const SITEMAP = join(ROOT, 'public/sitemap.xml');
const SECURITY = join(ROOT, 'public/.well-known/security.txt');
const NEUTRAL_ICONS = join(ROOT, 'scripts/neutral-identity');

const setting = (name) => (process.env[name] ?? '').trim();
const html = (text) =>
  text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const ts = (text) => text.replaceAll('\\', '\\\\').replaceAll("'", "\\'");

function stop(message) {
  console.error(`[apply-install] ${message}`);
  process.exit(1);
}

/** Replaces the one match of `pattern` in `file`, or stops the build: the file changed shape. */
function replace(file, text, pattern, value) {
  if (!pattern.test(text)) stop(`${pattern} not found in ${file}: update scripts/apply-install.mjs`);
  return text.replace(pattern, value);
}

const clanTag = setting('CLAN_TAG').toUpperCase();
if (clanTag && !/^#[0-9A-Z]+$/.test(clanTag)) {
  stop(`CLAN_TAG must be a Clash of Clans tag such as #2J8JVVCLC, not "${clanTag}"`);
}
const name = setting('SITE_NAME');
const title = setting('SITE_TITLE');
const description = setting('SITE_DESCRIPTION');
const domain = setting('DOMAIN').toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
if (domain && !/^[a-z0-9.-]+(?::\d+)?$/.test(domain)) stop(`DOMAIN must be a host such as example.com, not "${domain}"`);
const contact = setting('SECURITY_CONTACT');
if (contact && !/^(?:mailto:)?[^\s@]+@[^\s@]+$|^https:\/\/\S+$/.test(contact)) {
  stop(`SECURITY_CONTACT must be an email or an https address, not "${contact}"`);
}
const applied = [];

// --- environment.ts: main clan, name, pictures of the demo or neutral ones ---------------------------
let environment = readFileSync(ENVIRONMENT, 'utf8');
const demoTag = /clanTag: '([^']*)'/.exec(environment)?.[1];
const demo = !clanTag || clanTag === demoTag;
if (clanTag) environment = replace(ENVIRONMENT, environment, /clanTag: '[^']*'/, () => `clanTag: '${clanTag}'`);
if (name) environment = replace(ENVIRONMENT, environment, /clanName: '(?:[^'\\]|\\.)*'/, () => `clanName: '${ts(name)}'`);
if (!demo) {
  environment = replace(ENVIRONMENT, environment, /demoIdentity: true/, () => 'demoIdentity: false');
  for (const file of readdirSync(NEUTRAL_ICONS)) {
    copyFileSync(join(NEUTRAL_ICONS, file), join(ROOT, file === 'favicon.ico' ? 'public' : 'public/icons', file));
  }
  applied.push('neutral pictures');
}
writeFileSync(ENVIRONMENT, environment);

// --- index.html: what search engines and link previews read -----------------------------------------
let index = readFileSync(INDEX, 'utf8');
if (title) index = replace(INDEX, index, /<title>[^<]*<\/title>/, () => `<title>${html(title)}</title>`);
if (description) {
  index = replace(INDEX, index, /<meta name="description" content="[^"]*">/, () => `<meta name="description" content="${html(description)}">`);
}
writeFileSync(INDEX, index);

// --- robots.txt, sitemap.xml, security.txt: the address of the site ---------------------------------
const robots = readFileSync(ROBOTS, 'utf8');
const demoDomain = /^Sitemap: https:\/\/([^/\s]+)\//m.exec(robots)?.[1];
if (!demoDomain) stop(`no "Sitemap: https://…/" line in ${ROBOTS}: update scripts/apply-install.mjs`);
const ownDomain = !!domain && domain !== demoDomain;
if (ownDomain) {
  const address = (text) => text.replaceAll(`https://${demoDomain}/`, `https://${domain}/`);
  writeFileSync(ROBOTS, address(robots));
  writeFileSync(SITEMAP, address(readFileSync(SITEMAP, 'utf8')));
  if (existsSync(SECURITY)) writeFileSync(SECURITY, address(readFileSync(SECURITY, 'utf8')));
}
if (contact && existsSync(SECURITY)) {
  const value = contact.startsWith('https://') || contact.startsWith('mailto:') ? contact : `mailto:${contact}`;
  writeFileSync(SECURITY, replace(SECURITY, readFileSync(SECURITY, 'utf8'), /^Contact: .*$/m, () => `Contact: ${value}`));
} else if (ownDomain && existsSync(SECURITY)) {
  rmSync(SECURITY);
  console.warn('[apply-install] no SECURITY_CONTACT: public/.well-known/security.txt left out');
}

applied.push(
  ...Object.entries({
    CLAN_TAG: clanTag,
    SITE_NAME: name,
    SITE_TITLE: title,
    SITE_DESCRIPTION: description,
    DOMAIN: domain,
    SECURITY_CONTACT: contact,
  })
    .filter(([, value]) => value)
    .map(([key]) => key),
);
console.log(`[apply-install] ${applied.length ? applied.join(', ') : 'nothing to apply: the files of the repository'}`);
