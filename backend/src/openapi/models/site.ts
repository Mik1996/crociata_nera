import { z } from 'zod';
import { SITE_LANGUAGES, SITE_TEXT_KEYS } from '@/modules/site/site-texts';
import { SITE_IMAGE_SLOTS, type SiteImageSlot } from '@/modules/site/site.model';
import { model } from './common';

const SiteImage = model(
  'SiteImage',
  'A picture of the site, at `GET /clan-images/{key}/{variant}`: the logo as WebP in 128, 256 and 512 px (longest side) and as PNG icons (`png-32`, `png-180`, `png-192`, `png-512`, `mask-192`, `mask-512`), the group as WebP 480, 800 and 1200 px wide.',
  z.strictObject({
    key: z.string().describe('Random picture key (24 URL-safe characters): changes with the picture.'),
    width: z.number().int().describe('Width of the largest WebP variant, in pixels.'),
    height: z.number().int().describe('Height of the largest WebP variant, in pixels.'),
  }),
);

const SLOT_DOCS: Record<SiteImageSlot, string> = {
  logo: 'Logo of the site (header, documents, favicon and app icons); `null`: the crest of the build.',
  group: 'The mascots together (welcome page); `null`: the picture of the build.',
};

export const Site = model(
  'Site',
  'The identity of the site: its names, the address it is reached at, its pictures and its own texts.',
  z.strictObject({
    name: z.string().describe('Name of the site (title, emails, documents).'),
    shortName: z.string().describe('Short name (installed app, narrow headers).'),
    domain: z.string().describe('Host of the site\'s address (`APP_URL`), as printed on documents and announcements.'),
    images: z.strictObject(
      Object.fromEntries(SITE_IMAGE_SLOTS.map((slot) => [slot, SiteImage.nullable().describe(SLOT_DOCS[slot])])) as Record<
        SiteImageSlot,
        z.ZodNullable<typeof SiteImage>
      >,
    ).describe('Pictures by slot.'),
    texts: z
      .partialRecord(z.enum(SITE_LANGUAGES), z.partialRecord(z.enum(SITE_TEXT_KEYS), z.string()))
      .describe('Texts rewritten by the administrators, by language then key: they replace the neutral ones of the translation files.'),
  }),
);
