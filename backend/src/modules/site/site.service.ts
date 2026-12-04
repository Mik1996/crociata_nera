import sharp from 'sharp';
import { readSiteAsset } from '@/lib/assets/site-assets';
import { clanName, ensureClanRegistry, primaryClanTag } from '@/lib/coc/alliance-clans';
import { appUrl } from '@/lib/config/app-url';
import {
  CLAN_IMAGE_CONTENT_TYPE,
  newClanImageKey,
  removeClanImage,
} from '@/modules/clans/clan-image';
import {
  APP_BACKGROUND,
  LOGO_ICONS,
  processSiteImage,
  ProcessedSiteImage,
  saveSiteImage,
} from './site-image';
import TEXTS_BEFORE_IDENTITY from './texts-before-identity.json';
import { SITE_LANGUAGES, type SiteLanguage, type SiteTextKey, type SiteTexts } from './site-texts';
import {
  SITE_IDENTITY_ID,
  SITE_IMAGE_SLOTS,
  SiteIdentityModel,
  type SiteImageRef,
  type SiteImageSlot,
} from './site.model';

/** The identity of the site as the pages and the administrators see it. */
export interface SiteView {
  name: string;
  shortName: string;
  /** Host of the site's address (`APP_URL`), as printed on PDFs, share cards and announcements. */
  domain: string;
  /** Pictures by slot (`GET /clan-images/{key}/{variant}`); `null` when missing. */
  images: Record<SiteImageSlot, SiteImageRef | null>;
  /** Texts rewritten by the administrators, by language then key (`SITE_TEXT_KEYS`). */
  texts: SiteTexts;
}

export interface SiteSettings {
  name?: string;
  shortName?: string;
  /** Every rewritten text (the ones left out go back to the translation files). */
  texts?: SiteTexts;
}

/** Read once, then kept: every page, email and document asks for it. */
let cached: Promise<SiteView> | null = null;
/** The identity as last read, for readers that cannot wait ({@link loadedSiteText}). */
let loaded: SiteView | null = null;

/** The identity of the site (kept in memory, read again after a change). */
export function getSiteIdentity(): Promise<SiteView> {
  cached ??= readIdentity()
    .then((site) => (loaded = site))
    .catch((error: unknown) => {
      cached = null;
      throw error;
    });
  return cached;
}

/** Forgets the identity kept in memory (after a change, and between tests). */
export function forgetSiteIdentity(): void {
  cached = null;
  loaded = null;
}

/**
 * A text the site rewrote (`/admin/site`), from the identity as last read: for the words written
 * without waiting (announcement captions). Read at startup ({@link migrateSiteIdentity}) and again
 * after every change; `undefined` when not rewritten (or not read yet).
 */
export function loadedSiteText(language: string, key: SiteTextKey): string | undefined {
  return loaded?.texts[language as SiteLanguage]?.[key];
}

/** Host of the site's address (`APP_URL`, else the first `FRONTEND_URL`). */
export function siteDomain(): string {
  return new URL(appUrl()).host;
}

async function readIdentity(): Promise<SiteView> {
  const doc = await SiteIdentityModel.findById(SITE_IDENTITY_ID).lean();
  const name = doc?.name ?? (await defaultName());
  return {
    name,
    shortName: doc?.shortName ?? name.slice(0, 20),
    domain: siteDomain(),
    images: Object.fromEntries(
      SITE_IMAGE_SLOTS.map((slot) => [slot, doc?.images?.[slot] ?? null]),
    ) as SiteView['images'],
    texts: (doc?.texts as SiteTexts | undefined) ?? {},
  };
}

/** Before an administrator names it, the site is named after its main clan. */
async function defaultName(): Promise<string> {
  await ensureClanRegistry();
  const main = primaryClanTag();
  return main ? clanName(main) : 'Clash of Clans';
}

/** `PATCH /admin/site`: the fields sent change, the others stay. */
export async function updateSiteIdentity(input: SiteSettings): Promise<SiteView> {
  const current = await getSiteIdentity();
  await SiteIdentityModel.updateOne(
    { _id: SITE_IDENTITY_ID },
    {
      $set: {
        name: input.name ?? current.name,
        shortName: input.shortName ?? current.shortName,
        texts: input.texts ? compactTexts(input.texts) : current.texts,
      },
    },
    { upsert: true },
  );
  forgetSiteIdentity();
  return getSiteIdentity();
}

/** The texts without the languages left empty (an empty language is the translation file's). */
function compactTexts(texts: SiteTexts): SiteTexts {
  return Object.fromEntries(
    SITE_LANGUAGES.flatMap((language) => {
      const own = Object.entries(texts[language] ?? {}).filter(([, text]) => text);
      return own.length ? [[language, Object.fromEntries(own)]] : [];
    }),
  );
}

/** `PUT /admin/site/images/{slot}`: a new picture of the site, checked and re-encoded. */
export async function setSiteImage(slot: SiteImageSlot, upload: Buffer): Promise<SiteView> {
  return storeSiteImage(slot, await processSiteImage(slot, upload));
}

async function storeSiteImage(slot: SiteImageSlot, image: ProcessedSiteImage): Promise<SiteView> {
  const current = await getSiteIdentity();
  const key = newClanImageKey();
  await saveSiteImage(key, image);
  await SiteIdentityModel.updateOne(
    { _id: SITE_IDENTITY_ID },
    {
      $set: { [`images.${slot}`]: { key, width: image.width, height: image.height } },
      $setOnInsert: { name: current.name, shortName: current.shortName },
    },
    { upsert: true },
  );
  const old = current.images[slot]?.key;
  if (old) await removeClanImage(old);
  forgetSiteIdentity();
  return getSiteIdentity();
}

/** `DELETE /admin/site/images/{slot}`: removes a picture (the site falls back on its defaults). */
export async function deleteSiteImage(slot: SiteImageSlot): Promise<SiteView> {
  const old = (await getSiteIdentity()).images[slot]?.key;
  if (old) {
    await SiteIdentityModel.updateOne(
      { _id: SITE_IDENTITY_ID },
      { $set: { [`images.${slot}`]: null } },
    );
    await removeClanImage(old);
    forgetSiteIdentity();
  }
  return getSiteIdentity();
}

/** Address of a variant of a picture of the site, from the root of the site. */
function imagePath(key: string, variant: string): string {
  return `/api/v1/clan-images/${encodeURIComponent(key)}/${variant}`;
}

/**
 * `GET /site/manifest` (the `<link rel="manifest">` of the pages): the Web App Manifest of the installed site,
 * with its name and the icons drawn from its logo (the files of the build without a logo).
 */
export async function siteManifest(): Promise<Record<string, unknown>> {
  const site = await getSiteIdentity();
  const logo = site.images.logo;
  const icon = (variant: string, purpose: 'any' | 'maskable') => {
    const size = variant.replace(/^\D+-/, '');
    return {
      src: imagePath(logo!.key, variant),
      sizes: `${size}x${size}`,
      type: 'image/png',
      purpose,
    };
  };
  const icons = logo
    ? [
        ...LOGO_ICONS.any.map((v) => icon(v, 'any')),
        ...LOGO_ICONS.maskable.map((v) => icon(v, 'maskable')),
      ]
    : [
        { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        {
          src: '/icons/icon-maskable-192.png',
          sizes: '192x192',
          type: 'image/png',
          purpose: 'maskable',
        },
        {
          src: '/icons/icon-maskable-512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ];
  return {
    name: site.name,
    short_name: site.shortName,
    // The identity of the app installed before the manifest came from here (its `start_url`).
    id: '/',
    // The manifest lives under `/api/v1/site/`: the app is the whole site.
    scope: '/',
    start_url: '/',
    display: 'standalone',
    background_color: APP_BACKGROUND,
    theme_color: APP_BACKGROUND,
    icons,
  };
}

/**
 * The identity of the site before it was configurable, when only Crociata Nera used it: its name,
 * its crowned helmet with the icons drawn from it once, the three Crusaders together. Files of
 * `public/`, copied into the backend image (`deploy/backend.Dockerfile`).
 */
export const SITE_BEFORE_IDENTITY = {
  clanTag: '#2J8JVVCLC',
  name: 'Crociata Nera',
  shortName: 'Crociata Nera',
  logo: {
    picture: 'images/clan-crest-black.webp',
    icons: {
      [LOGO_ICONS.favicon]: 'icons/favicon-32.png',
      [LOGO_ICONS.appleTouch]: 'icons/apple-touch-icon.png',
      'png-192': 'icons/icon-192.png',
      'png-512': 'icons/icon-512.png',
      'mask-192': 'icons/icon-maskable-192.png',
      'mask-512': 'icons/icon-maskable-512.png',
    } as Record<string, string>,
  },
  group: {
    '480': 'images/crusader/crusader-trio-480.webp',
    '800': 'images/crusader/crusader-trio-800.webp',
    '1200': 'images/crusader/crusader-trio-1200.webp',
  } as Record<string, string>,
};

/** Every file of `public/` the migration reads (the backend image must hold them). */
export function filesBeforeIdentity(): string[] {
  const { logo, group } = SITE_BEFORE_IDENTITY;
  return [logo.picture, ...Object.values(logo.icons), ...Object.values(group)];
}

/**
 * Gives the site its identity at the first start (then its texts, {@link migrateSiteTexts}): Crociata Nera's name and pictures on its own
 * installation (the main clan is still `#2J8JVVCLC`), the name of the main clan elsewhere.
 * Idempotent: an identity already saved is left as it is.
 */
export async function migrateSiteIdentity(): Promise<void> {
  await createSiteIdentity();
  await migrateSiteTexts();
  // Kept in memory from the start: the announcements read its texts without waiting.
  await getSiteIdentity();
}

/**
 * Gives the identity its texts once: Crociata Nera's own words on its installation (the
 * translation files became neutral), none elsewhere. Idempotent: only an identity without texts.
 */
async function migrateSiteTexts(): Promise<void> {
  const texts = primaryClanTag() === SITE_BEFORE_IDENTITY.clanTag ? TEXTS_BEFORE_IDENTITY : {};
  const write = await SiteIdentityModel.updateOne(
    { _id: SITE_IDENTITY_ID, texts: { $exists: false } },
    { $set: { texts } },
  );
  if (!write.modifiedCount) return;
  forgetSiteIdentity();
  if (Object.keys(texts).length) console.info('[migrations] site texts of Crociata Nera imported');
}

async function createSiteIdentity(): Promise<void> {
  if (await SiteIdentityModel.exists({ _id: SITE_IDENTITY_ID })) return;
  const before = SITE_BEFORE_IDENTITY;
  if (primaryClanTag() !== before.clanTag) {
    const name = await defaultName();
    await SiteIdentityModel.updateOne(
      { _id: SITE_IDENTITY_ID },
      { $setOnInsert: { name, shortName: name.slice(0, 20) } },
      { upsert: true },
    );
    console.info(`[migrations] site identity created: ${name}`);
    forgetSiteIdentity();
    return;
  }
  const write = await SiteIdentityModel.updateOne(
    { _id: SITE_IDENTITY_ID },
    { $setOnInsert: { name: before.name, shortName: before.shortName } },
    { upsert: true },
  );
  // Another start got there first.
  if (!write.upsertedCount) return;
  forgetSiteIdentity();

  // The logo: re-encoded from the helmet, with the icons drawn by hand once kept as they are.
  const logo = await processSiteImage('logo', await readSiteAsset(before.logo.picture));
  const icons = await Promise.all(
    Object.entries(before.logo.icons).map(async ([variant, file]) => {
      const data = await readSiteAsset(file);
      const { width = 0, height = 0 } = await sharp(data).metadata();
      return { variant, contentType: 'image/png', data, width, height };
    }),
  );
  logo.variants = [...logo.variants.filter((v) => !before.logo.icons[v.variant]), ...icons];
  await storeSiteImage('logo', logo);

  // The three Crusaders, already in their sizes.
  const group = await Promise.all(
    Object.entries(before.group).map(async ([variant, file]) => {
      const data = await readSiteAsset(file);
      const { width = 0, height = 0 } = await sharp(data).metadata();
      return { variant, contentType: CLAN_IMAGE_CONTENT_TYPE, data, width, height };
    }),
  );
  const largest = group.at(-1)!;
  await storeSiteImage('group', { width: largest.width, height: largest.height, variants: group });
  console.info(`[migrations] site identity of ${before.name} imported with its pictures`);
}
