import { z } from 'zod';
import { CLAN_IMAGE_SLOTS, type ClanImageSlot, CLAN_LOOKS, ClanRole, ClanStatus } from '@/modules/clans/clan.model';
import { dateTime, model, nullableDateTime, tag } from './common';

const ClanImage = model(
  'ClanImage',
  'A picture of a clan (WebP), at `GET /clan-images/{key}/{variant}`: the crest in 128, 256 and 512 px (longest side), the mascot in 360, 640 and 1024 px wide (2:3).',
  z.strictObject({
    key: z.string().describe('Random picture key (24 URL-safe characters): changes with the picture.'),
    width: z.number().int().describe('Width of the largest variant, in pixels.'),
    height: z.number().int().describe('Height of the largest variant, in pixels.'),
  }),
);

const SLOT_DOCS: Record<ClanImageSlot, string> = {
  crest: 'Crest (badge of any shape); `null`: the site shows the badge of the game.',
  stand: 'Mascot standing, the pose of the clan pages; `null`: no mascot.',
  guard: 'Mascot on guard; `null`: `stand`.',
  heart: 'Mascot with a hand on the heart; `null`: `stand`.',
  fist: 'Mascot raising a fist; `null`: `stand`.',
  oath: 'Mascot taking an oath; `null`: `stand`.',
};

export const AdminClan = model(
  'AdminClan',
  'A clan of the alliance as the administrators manage it.',
  z.strictObject({
    tag: tag('Clan tag.'),
    name: z.string().describe('Name in the game, as last read.'),
    slug: z.string().describe('`?clan=` of the clan pages of the site.'),
    look: z.enum(CLAN_LOOKS).describe('Colours on the site: a preset, or `custom` from `colors`.'),
    colors: z
      .strictObject({ base: z.string().describe('`#rrggbb`.'), accent: z.string().describe('`#rrggbb`.') })
      .nullable()
      .describe('Colours of a `custom` look; `null` for the presets.'),
    order: z.number().int().describe('Place among the other clans (the main clan is always first).'),
    status: z.enum(Object.values(ClanStatus) as [string, ...string[]]).describe('`active`: followed; `archived`: its data stay, nothing new is read.'),
    roles: z.array(z.enum(Object.values(ClanRole) as [string, ...string[]])).describe('`cwlOverflow`: where the players left out of the CWL line-up play the league.'),
    trackedSince: dateTime('Followed since (again, after an archive): what closed before is neither awarded nor announced.'),
    archivedAt: nullableDateTime('When it was archived; `null` while followed.'),
    legacy: z.boolean().describe('Owner of the data saved before the site followed more than one clan.'),
    main: z.boolean().describe('The main clan (`CLAN_TAG`): always followed, never archived.'),
    badgeUrl: z.string().nullable().describe('Badge in the game, as last read with the records; `null` until then.'),
    images: z
      .strictObject(
        Object.fromEntries(CLAN_IMAGE_SLOTS.map((slot) => [slot, ClanImage.nullable().describe(SLOT_DOCS[slot])])) as Record<
          ClanImageSlot,
          z.ZodNullable<typeof ClanImage>
        >,
      )
      .describe('Pictures by slot: `crest`, and the mascot\'s poses `stand`, `guard`, `heart`, `fist`, `oath`; `null` when missing.'),
  }),
);

export const ClanLookup = model(
  'ClanLookup',
  'A clan of the game, read live, before it is added.',
  z.strictObject({
    tag: tag('Clan tag.'),
    name: z.string().describe('Name in the game.'),
    clanLevel: z.number().int().describe('Level of the clan.'),
    members: z.number().int().describe('Members now.'),
    badgeUrl: z.string().nullable().describe('Badge in the game.'),
    registered: z.enum(Object.values(ClanStatus) as [string, ...string[]]).nullable().describe('Its state when it is already in the registry; `null` otherwise.'),
  }),
);

export const PublicClan = model(
  'PublicClan',
  'A clan of the alliance as every page draws it.',
  AdminClan.pick({ tag: true, name: true, slug: true, look: true, colors: true, status: true, main: true, badgeUrl: true, images: true }),
);
