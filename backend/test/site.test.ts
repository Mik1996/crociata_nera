import { readFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { describe, expect, it, vi } from 'vitest';
import { DELETE as deleteImage, PUT as putImage } from '@/app/api/v1/admin/site/images/[slot]/route';
import { PATCH as updateSite } from '@/app/api/v1/admin/site/route';
import { GET as getClanImage } from '@/app/api/v1/clan-images/[key]/[variant]/route';
import { GET as getManifest } from '@/app/api/v1/site/manifest/route';
import { GET as getSite } from '@/app/api/v1/site/route';
import { signAccessToken } from '@/lib/auth/tokens';
import { UserRole } from '@/lib/auth/user-role';
import { reloadClanRegistry } from '@/lib/coc/alliance-clans';
import { resetEnvCache } from '@/lib/config/env';
import { UserModel } from '@/modules/auth/user.model';
import { ClanImageModel } from '@/modules/clans/clan-image';
import { ClanModel } from '@/modules/clans/clan.model';
import { LOGO_ICONS } from '@/modules/site/site-image';
import { MAX_SITE_TEXT, SITE_LANGUAGES, SITE_TEXT_KEYS } from '@/modules/site/site-texts';
import { SiteIdentityModel } from '@/modules/site/site.model';
import TEXTS_BEFORE_IDENTITY from '@/modules/site/texts-before-identity.json';
import { filesBeforeIdentity, forgetSiteIdentity, getSiteIdentity, migrateSiteIdentity } from '@/modules/site/site.service';
import { NERA } from './clans';
import { call, memberToken } from './helpers';

async function adminToken() {
  const user = await UserModel.create({
    email: 'boss@x.io',
    username: 'boss',
    usernameKey: 'boss',
    passwordHash: 'x',
    roles: [UserRole.USER, UserRole.ADMIN],
  });
  return (await signAccessToken({ sub: user._id.toString(), roles: [UserRole.USER, UserRole.ADMIN] })).token;
}

function picture(width: number, height: number, alpha = true): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: alpha ? 4 : 3, background: alpha ? { r: 200, g: 30, b: 30, alpha: 0.5 } : { r: 200, g: 30, b: 30 } },
  })
    .png()
    .toBuffer();
}

function upload(token: string, slot: string, data: Buffer) {
  const form = new FormData();
  form.append('image', new Blob([new Uint8Array(data)]), 'picture.png');
  return call(putImage, { token, method: 'PUT', params: { slot }, body: form });
}

async function served(key: string, variant: string) {
  const response = await getClanImage(new Request(`http://localhost:3001/api/v1/clan-images/${key}/${variant}`), {
    params: Promise.resolve({ key, variant }),
  });
  return { status: response.status, type: response.headers.get('content-type'), data: Buffer.from(await response.arrayBuffer()) };
}

describe('GET /site', () => {
  it('is named after the main clan before an administrator names it', async () => {
    const res = await call(getSite);
    expect(res.status).toBe(200);
    expect(res.body.result).toEqual({
      name: 'Crociata Nera',
      shortName: 'Crociata Nera',
      domain: 'localhost:4200',
      images: { logo: null, group: null },
      texts: {},
    });
  });

  it('gives the host of APP_URL as its domain', async () => {
    vi.stubEnv('APP_URL', 'https://example.org/');
    resetEnvCache();
    try {
      expect((await call(getSite)).body.result.domain).toBe('example.org');
    } finally {
      vi.unstubAllEnvs();
      resetEnvCache();
    }
  });
});

describe('PATCH /admin/site', () => {
  it('changes the names sent and keeps the others', async () => {
    const token = await adminToken();
    const res = await call(updateSite, { token, method: 'PATCH', body: { name: '  Lega del Nord  ' } });
    expect(res.status).toBe(200);
    expect(res.body.messages[0]?.key).toBe('SUCCESS.SITE_UPDATED');
    expect(res.body.result).toMatchObject({ name: 'Lega del Nord', shortName: 'Crociata Nera' });
    await call(updateSite, { token, method: 'PATCH', body: { shortName: 'Lega' } });
    expect((await call(getSite)).body.result).toMatchObject({ name: 'Lega del Nord', shortName: 'Lega' });
  });

  it('replaces the rewritten texts, dropping the empty ones', async () => {
    const token = await adminToken();
    const texts = {
      'it-IT': { 'site.allianceOf': 'della Lega', 'welcome.acts.prologueTitle': '  La Lega  ', 'seo.home.title': '' },
      'en-US': { 'seo.home.title': '' },
    };
    const res = await call(updateSite, { token, method: 'PATCH', body: { texts } });
    expect(res.status).toBe(200);
    expect(res.body.result.texts).toEqual({ 'it-IT': { 'site.allianceOf': 'della Lega', 'welcome.acts.prologueTitle': 'La Lega' } });
    // The names stay; texts sent again replace the saved ones.
    await call(updateSite, { token, method: 'PATCH', body: { texts: { 'es-ES': { 'welcome.legion.unit': 'leales' } } } });
    expect((await call(getSite)).body.result).toMatchObject({
      name: 'Crociata Nera',
      texts: { 'es-ES': { 'welcome.legion.unit': 'leales' } },
    });
    expect((await call(getSite)).body.result.texts['it-IT']).toBeUndefined();
  });

  it('refuses texts of unknown keys or languages, or too long', async () => {
    const token = await adminToken();
    for (const texts of [
      { 'it-IT': { 'nav.dashboard': 'Plancia' } },
      { 'fr-FR': { 'seo.home.title': 'Accueil' } },
      { 'it-IT': { 'seo.home.title': 'x'.repeat(MAX_SITE_TEXT + 1) } },
      { 'it-IT': { 'seo.home.title': 3 } },
    ]) {
      const res = await call(updateSite, { token, method: 'PATCH', body: { texts } });
      expect(res.status, JSON.stringify(texts)).toBe(400);
    }
  });

  it('refuses names too short or too long and unknown fields', async () => {
    const token = await adminToken();
    for (const body of [{ name: 'x' }, { shortName: 'x'.repeat(21) }, { name: 'x'.repeat(41) }, { domain: 'a.it' }]) {
      const res = await call(updateSite, { token, method: 'PATCH', body });
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect(await SiteIdentityModel.countDocuments()).toBe(0);
  });

  it('is for administrators only', async () => {
    expect((await call(updateSite, { method: 'PATCH', body: { name: 'Nuovo' } })).status).toBe(401);
    const member = await memberToken();
    expect((await call(updateSite, { token: member, method: 'PATCH', body: { name: 'Nuovo' } })).status).toBe(403);
  });
});

describe('Pictures of the site', () => {
  it('draws the WebP sizes and the PNG icons from the logo', async () => {
    const token = await adminToken();
    const res = await upload(token, 'logo', await picture(400, 600));
    expect(res.status).toBe(200);
    const logo = res.body.result.images.logo;
    expect(logo).toMatchObject({ width: 341, height: 512 });
    expect((await served(logo.key, '256')).type).toBe('image/webp');
    for (const variant of [LOGO_ICONS.favicon, LOGO_ICONS.appleTouch, ...LOGO_ICONS.any, ...LOGO_ICONS.maskable]) {
      const icon = await served(logo.key, variant);
      expect(icon.type, variant).toBe('image/png');
      const size = Number(variant.replace(/^\D+-/, ''));
      expect(await sharp(icon.data).metadata(), variant).toMatchObject({ width: size, height: size });
    }
    // The icons the home screens cannot show transparent are opaque.
    const { channels } = await sharp((await served(logo.key, LOGO_ICONS.appleTouch)).data).stats();
    expect(channels[3]?.min).toBe(255);
  });

  it('replaces a picture and removes the old one', async () => {
    const token = await adminToken();
    const first = (await upload(token, 'group', await picture(1600, 900))).body.result.images.group;
    expect(first).toMatchObject({ width: 1200, height: 675 });
    const second = (await upload(token, 'group', await picture(900, 600))).body.result.images.group;
    expect(second.key).not.toBe(first.key);
    expect(await ClanImageModel.countDocuments({ key: first.key })).toBe(0);
    const res = await call(deleteImage, { token, method: 'DELETE', params: { slot: 'group' } });
    expect(res.status).toBe(200);
    expect(res.body.result.images.group).toBeNull();
    expect(await ClanImageModel.countDocuments()).toBe(0);
  });

  it('refuses pictures without transparency, too small, or in an unknown slot', async () => {
    const token = await adminToken();
    const opaque = await upload(token, 'logo', await picture(512, 512, false));
    expect(opaque.body.messages[0]?.key).toBe('ERROR.CLAN_IMAGE_NEEDS_TRANSPARENCY');
    const small = await upload(token, 'group', await picture(600, 400));
    expect(small.status).toBe(400);
    expect(small.body.messages[0]).toMatchObject({ key: 'ERROR.CLAN_IMAGE_TOO_SMALL', params: { min: 800 } });
    expect((await upload(token, 'crest', await picture(512, 512))).status).toBe(400);
    expect((await call(deleteImage, { token, method: 'DELETE', params: { slot: 'crest' } })).status).toBe(400);
  });
});

describe('GET /site/manifest', () => {
  it('names the installed app and gives the icons of the build without a logo', async () => {
    const res = await call<any>(getManifest);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/manifest+json');
    const manifest = res.body as any;
    expect(manifest).toMatchObject({ name: 'Crociata Nera', short_name: 'Crociata Nera', start_url: '/', display: 'standalone' });
    expect(manifest.icons.map((i: { src: string }) => i.src)).toContain('/icons/icon-512.png');
  });

  it('gives the icons drawn from the logo', async () => {
    const token = await adminToken();
    const { key } = (await upload(token, 'logo', await picture(512, 512))).body.result.images.logo;
    await call(updateSite, { token, method: 'PATCH', body: { shortName: 'Crociata' } });
    const manifest = (await call<any>(getManifest)).body as any;
    expect(manifest.short_name).toBe('Crociata');
    expect(manifest.icons).toContainEqual({ src: `/api/v1/clan-images/${key}/mask-512`, sizes: '512x512', type: 'image/png', purpose: 'maskable' });
  });
});

describe('migrateSiteIdentity', () => {
  it("imports Crociata Nera's name and pictures once", async () => {
    await migrateSiteIdentity();
    await migrateSiteIdentity();
    expect(await SiteIdentityModel.countDocuments()).toBe(1);
    const site = await getSiteIdentity();
    expect(site).toMatchObject({ name: 'Crociata Nera', shortName: 'Crociata Nera' });
    // Its own words, the translation files being neutral.
    expect(site.texts).toEqual(TEXTS_BEFORE_IDENTITY);
    expect(site.texts['it-IT']?.['site.allianceOf']).toBe('della Crociata');
    // The icons drawn by hand once are kept as they are.
    const favicon = await served(site.images.logo!.key, LOGO_ICONS.favicon);
    expect(favicon.data.equals(readFileSync(path.join(process.cwd(), '..', 'public', 'icons', 'favicon-32.png')))).toBe(true);
    const trio = await served(site.images.group!.key, '800');
    expect(trio.data.equals(readFileSync(path.join(process.cwd(), '..', 'public', 'images', 'crusader', 'crusader-trio-800.webp')))).toBe(true);
    // Logo: every WebP size and icon; group: three sizes.
    expect(await ClanImageModel.countDocuments({ key: site.images.logo!.key })).toBe(9);
    expect(await ClanImageModel.countDocuments({ key: site.images.group!.key })).toBe(3);
  });

  it('keeps an identity already saved, and gives its texts once', async () => {
    await SiteIdentityModel.create({ name: 'Altro', shortName: 'Altro' });
    await migrateSiteIdentity();
    forgetSiteIdentity();
    expect(await getSiteIdentity()).toMatchObject({ name: 'Altro', images: { logo: null, group: null }, texts: TEXTS_BEFORE_IDENTITY });
    // Texts changed afterwards stay.
    await SiteIdentityModel.updateOne({}, { $set: { texts: { 'en-US': { 'kicker.players': 'Ours' } } } });
    await migrateSiteIdentity();
    forgetSiteIdentity();
    expect((await getSiteIdentity()).texts).toEqual({ 'en-US': { 'kicker.players': 'Ours' } });
  });

  it('names the site after another main clan, without pictures', async () => {
    vi.stubEnv('CLAN_TAG', '#2QQQQQQQQ');
    resetEnvCache();
    try {
      await ClanModel.create({ tag: '#2QQQQQQQQ', name: 'Lupi Grigi', slug: 'wolves', look: 'black', order: 0, trackedSince: new Date() });
      await reloadClanRegistry();
      await migrateSiteIdentity();
      expect(await getSiteIdentity()).toMatchObject({ name: 'Lupi Grigi', images: { logo: null, group: null }, texts: {} });
      expect(await ClanImageModel.countDocuments()).toBe(0);
    } finally {
      vi.unstubAllEnvs();
      resetEnvCache();
      await reloadClanRegistry();
    }
  });

  it('rewrites the same texts as the site, and the demo speaks as Crociata Nera', () => {
    const frontend = readFileSync(path.join(process.cwd(), '..', 'src', 'app', 'core', 'site', 'site-texts.ts'), 'utf8');
    const list = frontend.slice(frontend.indexOf('SITE_TEXT_KEYS'), frontend.indexOf('] as const'));
    expect([...list.matchAll(/'([\w.]+)'/g)].map((m) => m[1])).toEqual([...SITE_TEXT_KEYS]);
    const demo = JSON.parse(readFileSync(path.join(process.cwd(), '..', 'src', 'app', 'core', 'mock', 'demo-texts.json'), 'utf8'));
    expect(demo).toEqual(TEXTS_BEFORE_IDENTITY);
    // Every key of Crociata Nera's texts is one of the site's, in every language.
    for (const language of SITE_LANGUAGES) expect(Object.keys(TEXTS_BEFORE_IDENTITY[language]).sort()).toEqual([...SITE_TEXT_KEYS].sort());
  });

  it('reads files the backend image holds', () => {
    const dockerfile = readFileSync(path.join(process.cwd(), '..', 'deploy', 'backend.Dockerfile'), 'utf8');
    const copied = [...dockerfile.matchAll(/^COPY .*$/gm)].flatMap((line) => line[0].split(/\s+/).filter((part) => part.startsWith('public/')));
    const inImage = (file: string) =>
      copied.some((source) => new RegExp(`^${source.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')}(/.*)?$`).test(file));
    for (const file of filesBeforeIdentity()) expect(inImage(`public/${file}`), file).toBe(true);
    expect(NERA).toBe('#2J8JVVCLC');
  });
});
