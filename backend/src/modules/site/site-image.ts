import sharp from 'sharp';
import { ApiError, throwException } from '@/lib/http/api-error';
import { MessageKey } from '@/lib/http/message-key';
import { CLAN_IMAGE_CONTENT_TYPE, ClanImageModel } from '@/modules/clans/clan-image';
import type { SiteImageSlot } from './site.model';

/** Largest picture accepted, in pixels (protects the server from decompression bombs). */
const MAX_IMAGE_PIXELS = 50_000_000;
const ACCEPTED_FORMATS = new Set(['png', 'webp']);

/**
 * Background of the app icons that cannot be transparent (iOS home screen, Android "maskable"
 * icons) and of the installed app: the night of the site's scenes (`--cn-welcome-night`).
 */
export const APP_BACKGROUND = '#0a0709';

/** Variants of the logo: WebP for the pages, PNG for the browsers and the installed app. */
export const LOGO_ICONS = {
  /** Favicon of the browser tab. */
  favicon: 'png-32',
  /** iOS home screen (opaque). */
  appleTouch: 'png-180',
  /** App icons, transparent ("any"). */
  any: ['png-192', 'png-512'],
  /** App icons with the background, the logo in the safe zone ("maskable"). */
  maskable: ['mask-192', 'mask-512'],
} as const;

/** Every variant name a picture of the site may have (`GET /clan-images/{key}/{variant}`). */
export const SITE_IMAGE_VARIANT = /^(?:png-|mask-)?\d{2,4}$/;

interface Variant {
  variant: string;
  contentType: string;
  data: Buffer;
  width: number;
  height: number;
}

export interface ProcessedSiteImage {
  /** Size of the largest WebP variant. */
  width: number;
  height: number;
  variants: Variant[];
}

/** What a picture of the site must be, by slot. */
const RULES: Record<SiteImageSlot, { minSide: number; webp: number[] }> = {
  // A badge of any shape (the crowned helmet is taller than wide): longest side of each variant.
  logo: { minSide: 256, webp: [128, 256, 512] },
  // A wide picture of the mascots: width of each variant.
  group: { minSide: 800, webp: [480, 800, 1200] },
};

/**
 * Re-encodes a picture of the site after checking it (PNG or WebP with a transparent background,
 * large enough): WebP in the sizes of its slot and, for the logo, the PNG icons of the browsers and
 * of the installed app. The upload is never stored as is.
 */
export async function processSiteImage(slot: SiteImageSlot, input: Buffer): Promise<ProcessedSiteImage> {
  const rule = RULES[slot];
  const source = () => sharp(input, { limitInputPixels: MAX_IMAGE_PIXELS, failOn: 'error' });
  try {
    const { format, width = 0, height = 0, hasAlpha } = await source().metadata();
    if (!format || !ACCEPTED_FORMATS.has(format)) imageError(MessageKey.IMAGE_IS_NOT_VALID);
    if (!hasAlpha) imageError(MessageKey.CLAN_IMAGE_NEEDS_TRANSPARENCY);
    const side = slot === 'logo' ? Math.max(width, height) : width;
    if (side < rule.minSide) imageError(MessageKey.CLAN_IMAGE_TOO_SMALL, { min: rule.minSide });

    const webp = await Promise.all(
      rule.webp.map(async (size) => {
        const fit = slot === 'logo' ? { width: size, height: size, fit: 'inside' as const } : { width: size };
        const { data, info } = await source()
          .resize({ ...fit, withoutEnlargement: true })
          .webp({ quality: 85, alphaQuality: 90, effort: 5 })
          .toBuffer({ resolveWithObject: true });
        return { variant: String(size), contentType: CLAN_IMAGE_CONTENT_TYPE, data, width: info.width, height: info.height };
      }),
    );
    const icons = slot === 'logo' ? await logoIcons(input) : [];
    const largest = webp.at(-1)!;
    return { width: largest.width, height: largest.height, variants: [...webp, ...icons] };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    return imageError(MessageKey.IMAGE_IS_NOT_VALID);
  }
}

/** The PNG icons drawn from the logo: transparent, or on the background with room around it. */
async function logoIcons(input: Buffer): Promise<Variant[]> {
  const icon = async (variant: string, size: number, opaque: boolean, share: number): Promise<Variant> => {
    const inner = Math.round(size * share);
    const logo = await sharp(input, { limitInputPixels: MAX_IMAGE_PIXELS })
      .trim()
      .resize({ width: inner, height: inner, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();
    const data = await sharp({
      create: { width: size, height: size, channels: 4, background: opaque ? APP_BACKGROUND : { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .composite([{ input: logo, gravity: 'center' }])
      .png({ compressionLevel: 9 })
      .toBuffer();
    return { variant, contentType: 'image/png', data, width: size, height: size };
  };
  const sizeOf = (variant: string) => Number(variant.replace(/^\D+-/, ''));
  return Promise.all([
    icon(LOGO_ICONS.favicon, 32, false, 1),
    // iOS rounds the corners of the icon: the logo keeps clear of them.
    icon(LOGO_ICONS.appleTouch, 180, true, 0.8),
    ...LOGO_ICONS.any.map((v) => icon(v, sizeOf(v), false, 1)),
    // Android crops maskable icons to a circle of 80%: the logo stays within it.
    ...LOGO_ICONS.maskable.map((v) => icon(v, sizeOf(v), true, 0.62)),
  ]);
}

function imageError(key: MessageKey, params?: Record<string, number>): never {
  return throwException(400, [{ key, field: 'image', ...(params ? { params } : {}) }]);
}

/** Saves the variants of a picture of the site under its key (same store as the clans' pictures). */
export async function saveSiteImage(key: string, image: ProcessedSiteImage): Promise<void> {
  await ClanImageModel.insertMany(image.variants.map((v) => ({ key, ...v })));
}
