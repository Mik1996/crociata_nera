import { z } from 'zod';
import { ApiName } from '@/lib/http/api-name';
import { MessageKey as K } from '@/lib/http/message-key';
import { CLAN_IMAGE_CONTENT_TYPE } from '@/modules/clans/clan-image';
import { CLAN_IMAGE_SLOTS, MAX_ACTIVE_CLANS } from '@/modules/clans/clan.model';
import { createClanSchema, lookupClanQuerySchema, reorderClansSchema, updateClanSchema } from '@/modules/clans/clans.schemas';
import { AdminClan, ClanLookup, PublicClan } from '../models/clans';
import { ApiOperation, FieldDoc, requestPart } from '../operation';

const TAG: FieldDoc = { description: 'Clan tag (`%23` for `#`, or without it).', example: '%232JU8RPR2G' };
const tagPath = requestPart(z.object({ tag: z.string() }), { tag: TAG });
const imagePath = requestPart(z.object({ tag: z.string(), slot: z.enum(CLAN_IMAGE_SLOTS) }), {
  tag: TAG,
  slot: '`crest`, or a pose of the mascot: `stand`, `guard`, `heart`, `fist`, `oath`.',
});

const SLUG: FieldDoc = {
  description: '`?clan=` of the clan pages: 2–24 lower case letters, digits and dashes, unique. Changing it breaks the links given before.',
  example: 'red',
};
const LOOK: FieldDoc = 'Colours on the site: `black`, `red`, `gold` (presets) or `custom` (needs `colors`).';
const COLORS: FieldDoc = {
  description: 'Two colours `#rrggbb` of a `custom` look: `base` (the clan\'s own) and `accent` (its details); ignored for the presets.',
  example: { base: '#1f6fb2', accent: '#e2b24c' },
};
const ROLES: FieldDoc = '`cwlOverflow`: where the players left out of the CWL line-up play the league.';
const IMAGE: FieldDoc =
  'PNG or WebP with a transparent background, at most 10 MB. Crest: any shape, longest side at least 256 px. Mascot: 2:3, at least 640 px wide (1024 × 1536 recommended). Re-encoded as WebP; metadata is dropped.';

const one = (description: string, messages: K[]) => ({ 200: { description, result: AdminClan, messages } });

export const CLANS_OPERATIONS: ApiOperation[] = [
  {
    method: 'GET',
    path: '/clans',
    operationId: 'listPublicClans',
    tag: 'Clans',
    summary: 'The clans of the alliance',
    description:
      'Every clan of the alliance, archived ones too (their pages stay), the main one (`CLAN_TAG`) first, then in their order: their `?clan=` slug, colours, pictures (`GET /clan-images/{key}/{variant}`) and game badge. Public: the welcome page draws them too.',
    access: 'public',
    rateLimit: ApiName.CLANS_READ,
    responses: { 200: { description: 'The clans.', result: z.array(PublicClan) } },
  },
  {
    method: 'GET',
    path: '/admin/clans',
    operationId: 'listClans',
    tag: 'Clans',
    summary: 'List the clans of the alliance',
    description: 'Every clan of the registry, archived ones too: the main clan (`CLAN_TAG`) first, then in their order.',
    access: 'admin',
    rateLimit: ApiName.CLANS_ADMIN,
    responses: { 200: { description: 'The clans.', result: z.array(AdminClan) } },
  },
  {
    method: 'GET',
    path: '/admin/clans/lookup',
    operationId: 'lookupClan',
    tag: 'Clans',
    summary: 'Look up a clan of the game',
    description: 'Reads a clan from the Clash of Clans API, to check its tag before adding it.',
    access: 'admin',
    rateLimit: ApiName.CLANS_ADMIN,
    query: requestPart(lookupClanQuerySchema, { tag: { description: 'Clan tag (`#` optional).', example: '2JU8RPR2G' } }),
    responses: { 200: { description: 'The clan of the game.', result: ClanLookup } },
    errors: { 400: [K.INVALID_FIELD, K.PLAYER_TAG_IS_NOT_VALID], 404: [K.CLAN_NOT_IN_GAME], 502: [K.COC_API_UNAVAILABLE] },
  },
  {
    method: 'POST',
    path: '/admin/clans',
    operationId: 'createClan',
    tag: 'Clans',
    summary: 'Follow a clan',
    description: `Starts following a clan of the game, from now on (its name is read from the API): its wars, CWL, Raid Weekends, members and donations are saved, its members get access to the site, its periods get commendations and announcements. At most ${MAX_ACTIVE_CLANS} clans are followed at once, the main one included.`,
    access: 'admin',
    rateLimit: ApiName.CLANS_ADMIN,
    body: requestPart(createClanSchema, { tag: TAG, slug: SLUG, look: LOOK, colors: COLORS, roles: ROLES }),
    responses: { 201: { description: 'The new clan.', result: AdminClan, messages: [K.CLAN_ADDED] } },
    errors: {
      400: [K.INVALID_FIELD, K.PLAYER_TAG_IS_NOT_VALID],
      404: [K.CLAN_NOT_IN_GAME],
      409: [K.CLAN_ALREADY_REGISTERED, K.CLAN_SLUG_TAKEN, K.CLAN_LIMIT_REACHED],
      502: [K.COC_API_UNAVAILABLE],
    },
  },
  {
    method: 'PUT',
    path: '/admin/clans/order',
    operationId: 'reorderClans',
    tag: 'Clans',
    summary: 'Order the clans',
    description: 'The order of every clan but the main one (always first), archived ones included: the clan switch, the welcome page and the tables follow it.',
    access: 'admin',
    rateLimit: ApiName.CLANS_ADMIN,
    body: requestPart(reorderClansSchema, { tags: 'Tags of every clan but the main one, in the new order.' }),
    responses: { 200: { description: 'The clans in their new order.', result: z.array(AdminClan), messages: [K.CLANS_REORDERED] } },
    errors: { 400: [K.INVALID_FIELD, K.PLAYER_TAG_IS_NOT_VALID, K.CLAN_ORDER_NOT_VALID] },
  },
  {
    method: 'PATCH',
    path: '/admin/clans/{tag}',
    operationId: 'updateClan',
    tag: 'Clans',
    summary: 'Change a clan',
    description: 'Changes the fields sent (the main clan too). A preset look drops the custom colours.',
    access: 'admin',
    rateLimit: ApiName.CLANS_ADMIN,
    params: tagPath,
    body: requestPart(updateClanSchema, { slug: SLUG, look: LOOK, colors: COLORS, roles: ROLES }),
    responses: one('The clan.', [K.CLAN_UPDATED]),
    errors: { 400: [K.INVALID_FIELD, K.PLAYER_TAG_IS_NOT_VALID], 404: [K.CLAN_NOT_FOUND], 409: [K.CLAN_SLUG_TAKEN] },
  },
  {
    method: 'POST',
    path: '/admin/clans/{tag}/archive',
    operationId: 'archiveClan',
    tag: 'Clans',
    summary: 'Archive a clan',
    description:
      'Stops following a clan: it is no longer read, gives no access to the site and gets no announcements. Its data stay (history, statistics, its pages). The main clan cannot be archived. Archiving an archived clan changes nothing.',
    access: 'admin',
    rateLimit: ApiName.CLANS_ADMIN,
    params: tagPath,
    responses: one('The archived clan.', [K.CLAN_ARCHIVED]),
    errors: { 400: [K.INVALID_FIELD, K.PLAYER_TAG_IS_NOT_VALID], 404: [K.CLAN_NOT_FOUND], 409: [K.MAIN_CLAN_NOT_ARCHIVABLE] },
  },
  {
    method: 'POST',
    path: '/admin/clans/{tag}/restore',
    operationId: 'restoreClan',
    tag: 'Clans',
    summary: 'Follow an archived clan again',
    description: 'Follows an archived clan again, from now on: what closed while it was archived is neither awarded nor announced. Restoring a followed clan changes nothing.',
    access: 'admin',
    rateLimit: ApiName.CLANS_ADMIN,
    params: tagPath,
    responses: one('The clan.', [K.CLAN_RESTORED]),
    errors: { 400: [K.INVALID_FIELD, K.PLAYER_TAG_IS_NOT_VALID], 404: [K.CLAN_NOT_FOUND], 409: [K.CLAN_LIMIT_REACHED] },
  },
  {
    method: 'PUT',
    path: '/admin/clans/{tag}/images/{slot}',
    operationId: 'setClanImage',
    tag: 'Clans',
    summary: 'Set a picture of a clan',
    description: 'A new crest or pose of the mascot; it replaces the old one (a new key).',
    access: 'admin',
    rateLimit: ApiName.CLANS_ADMIN,
    params: imagePath,
    body: { contentType: 'multipart/form-data', ...requestPart(z.object({ image: z.file().mime(['image/png', 'image/webp']) }), { image: IMAGE }) },
    responses: one('The clan with its new picture.', [K.CLAN_IMAGE_SAVED]),
    errors: {
      400: [
        K.INVALID_FIELD,
        K.PLAYER_TAG_IS_NOT_VALID,
        K.INVALID_FORM_DATA,
        K.IMAGE_SHOULD_NOT_BE_EMPTY,
        K.IMAGE_IS_NOT_VALID,
        K.CLAN_IMAGE_NEEDS_TRANSPARENCY,
        K.CLAN_IMAGE_WRONG_SHAPE,
        K.CLAN_IMAGE_TOO_SMALL,
      ],
      404: [K.CLAN_NOT_FOUND],
      413: [K.IMAGE_IS_TOO_LARGE],
    },
  },
  {
    method: 'DELETE',
    path: '/admin/clans/{tag}/images/{slot}',
    operationId: 'deleteClanImage',
    tag: 'Clans',
    summary: 'Remove a picture of a clan',
    description: 'The site falls back on the badge of the game without a crest, on `stand` for a missing pose, and shows no mascot without `stand`.',
    access: 'admin',
    rateLimit: ApiName.CLANS_ADMIN,
    params: imagePath,
    responses: one('The clan without the picture.', [K.CLAN_IMAGE_REMOVED]),
    errors: { 400: [K.INVALID_FIELD, K.PLAYER_TAG_IS_NOT_VALID], 404: [K.CLAN_NOT_FOUND] },
  },
  {
    method: 'GET',
    path: '/clan-images/{key}/{variant}',
    operationId: 'getClanImage',
    tag: 'Clans',
    summary: 'Get a picture of a clan or of the site',
    description:
      'A picture of a clan or of the site (WebP; the icons of the logo as PNG), public: crests, mascots and logos appear on every page, the welcome page included. A new picture gets a new key, so responses are cached forever (`Cache-Control: immutable`); only this site may embed them (`Cross-Origin-Resource-Policy: same-origin`).',
    access: 'public',
    rateLimit: ApiName.CLAN_IMAGES,
    params: requestPart(z.object({ key: z.string(), variant: z.string() }), {
      key: { description: 'Picture key, from `AdminClan.images.<slot>.key` or `Site.images.<slot>.key`.', example: 'q1w2e3r4t5y6u7i8o9p0a1s2' },
      variant: 'Size: `128`, `256`, `512` for a crest or a logo (longest side), `360`, `640`, `1024` for the mascot, `480`, `800`, `1200` for the group (width); `png-32`, `png-180`, `png-192`, `png-512`, `mask-192`, `mask-512` for the icons of a logo.',
    }),
    responses: { 200: { description: 'The picture.', result: null, binary: CLAN_IMAGE_CONTENT_TYPE } },
    errors: { 404: [K.NOT_FOUND] },
  },
];
