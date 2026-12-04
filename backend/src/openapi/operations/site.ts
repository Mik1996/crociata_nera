import { z } from 'zod';
import { ApiName } from '@/lib/http/api-name';
import { MessageKey as K } from '@/lib/http/message-key';
import { MAX_SITE_NAME, MAX_SITE_SHORT_NAME, SITE_IMAGE_SLOTS } from '@/modules/site/site.model';
import { MAX_SITE_TEXT, SITE_TEXT_KEYS } from '@/modules/site/site-texts';
import { updateSiteSchema } from '@/modules/site/site.schemas';
import { Site } from '../models/site';
import { ApiOperation, FieldDoc, requestPart } from '../operation';

const imagePath = requestPart(z.object({ slot: z.enum(SITE_IMAGE_SLOTS) }), {
  slot: '`logo` (header, documents, favicon and app icons) or `group` (the mascots together, welcome page).',
});
const IMAGE: FieldDoc =
  'PNG or WebP with a transparent background, at most 10 MB. Logo: any shape, longest side at least 256 px (the icons are drawn from it). Group: at least 800 px wide. Re-encoded; metadata is dropped.';

export const SITE_OPERATIONS: ApiOperation[] = [
  {
    method: 'GET',
    path: '/site',
    operationId: 'getSite',
    tag: 'Site',
    summary: 'The identity of the site',
    description: 'Name, short name, address, pictures and rewritten texts of the site. Public: every page shows them.',
    access: 'public',
    rateLimit: ApiName.SITE_READ,
    responses: { 200: { description: 'The identity of the site.', result: Site } },
  },
  {
    method: 'GET',
    path: '/site/manifest',
    operationId: 'getSiteManifest',
    tag: 'Site',
    summary: 'Web App Manifest',
    description:
      'The Web App Manifest of the installed site (`<link rel="manifest">` of the pages, scope `/`): its name and the icons drawn from its logo. Cached one hour.',
    access: 'public',
    rateLimit: ApiName.SITE_READ,
    responses: { 200: { description: 'The manifest.', result: null, binary: 'application/manifest+json' } },
  },
  {
    method: 'PATCH',
    path: '/admin/site',
    operationId: 'updateSite',
    tag: 'Site',
    summary: 'Rename the site, rewrite its texts',
    description: 'Changes the fields sent. Emails, documents, announcements and the installed app take the new names; the pages take the texts.',
    access: 'admin',
    rateLimit: ApiName.SITE_ADMIN,
    body: requestPart(updateSiteSchema, {
      name: { description: `Name of the site, 2–${MAX_SITE_NAME} characters.`, example: 'Crociata Nera' },
      shortName: { description: `Short name, 2–${MAX_SITE_SHORT_NAME} characters.`, example: 'Crociata' },
      texts: {
        description: `Every rewritten text, by language (\`it-IT\`, \`en-US\`, \`es-ES\`) then key (${SITE_TEXT_KEYS.length} keys: search results, the welcome page, the rules of the clan; \`site.allianceOf\` is \`{{allianceOf}}\` of the other texts), at most ${MAX_SITE_TEXT} characters each: replaces the saved ones. A text left out or empty goes back to the neutral one of the translation files. Texts may use \`{{site}}\`, \`{{clans}}\`, \`{{clansOr}}\`, \`{{mainClan}}\` and \`{{allianceOf}}\`.`,
        example: { 'it-IT': { 'site.allianceOf': 'della Crociata', 'welcome.acts.prologueTitle': 'La Crociata' } },
      },
    }),
    responses: { 200: { description: 'The identity of the site.', result: Site, messages: [K.SITE_UPDATED] } },
    errors: { 400: [K.INVALID_FIELD] },
  },
  {
    method: 'PUT',
    path: '/admin/site/images/{slot}',
    operationId: 'setSiteImage',
    tag: 'Site',
    summary: 'Set a picture of the site',
    description: 'A new logo (with its icons) or group picture; it replaces the old one (a new key).',
    access: 'admin',
    rateLimit: ApiName.SITE_ADMIN,
    params: imagePath,
    body: { contentType: 'multipart/form-data', ...requestPart(z.object({ image: z.file().mime(['image/png', 'image/webp']) }), { image: IMAGE }) },
    responses: { 200: { description: 'The identity with its new picture.', result: Site, messages: [K.CLAN_IMAGE_SAVED] } },
    errors: {
      400: [
        K.INVALID_FIELD,
        K.INVALID_FORM_DATA,
        K.IMAGE_SHOULD_NOT_BE_EMPTY,
        K.IMAGE_IS_NOT_VALID,
        K.CLAN_IMAGE_NEEDS_TRANSPARENCY,
        K.CLAN_IMAGE_TOO_SMALL,
      ],
      413: [K.IMAGE_IS_TOO_LARGE],
    },
  },
  {
    method: 'DELETE',
    path: '/admin/site/images/{slot}',
    operationId: 'deleteSiteImage',
    tag: 'Site',
    summary: 'Remove a picture of the site',
    description: 'The site falls back on the pictures of its build.',
    access: 'admin',
    rateLimit: ApiName.SITE_ADMIN,
    params: imagePath,
    responses: { 200: { description: 'The identity without the picture.', result: Site, messages: [K.CLAN_IMAGE_REMOVED] } },
    errors: { 400: [K.INVALID_FIELD] },
  },
];
