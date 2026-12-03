import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST as archiveClanRoute } from '@/app/api/v1/admin/clans/[tag]/archive/route';
import { DELETE as deleteImage, PUT as putImage } from '@/app/api/v1/admin/clans/[tag]/images/[slot]/route';
import { POST as restoreClanRoute } from '@/app/api/v1/admin/clans/[tag]/restore/route';
import { PATCH as updateClanRoute } from '@/app/api/v1/admin/clans/[tag]/route';
import { GET as lookupClanRoute } from '@/app/api/v1/admin/clans/lookup/route';
import { PUT as reorderClansRoute } from '@/app/api/v1/admin/clans/order/route';
import { GET as listClansRoute, POST as createClanRoute } from '@/app/api/v1/admin/clans/route';
import { GET as getClanImage } from '@/app/api/v1/clan-images/[key]/[variant]/route';
import { GET as listPublicClansRoute } from '@/app/api/v1/clans/route';
import { signAccessToken } from '@/lib/auth/tokens';
import { UserRole } from '@/lib/auth/user-role';
import { allianceClanTags, clanName, clanOf, knownClanTags, reloadClanRegistry } from '@/lib/coc/alliance-clans';
import { UserModel } from '@/modules/auth/user.model';
import { ClanImageModel } from '@/modules/clans/clan-image';
import { ClanModel, MAX_ACTIVE_CLANS } from '@/modules/clans/clan.model';
import { CommendationPeriodModel } from '@/modules/commendations/commendation-award.model';
import { syncCommendations, syncMembers } from '@/modules/commendations/commendation-sync.service';
import { syncWars } from '@/modules/wars/war-sync.service';
import { mockCocApi } from './coc-mock';
import { NERA, ORO, ROSSA } from './clans';
import { call, cocWar, memberToken } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const NEW_CLAN = '#2QQQQQQQQ';
const enc = encodeURIComponent;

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

/** The game's answer for a clan. */
function gameClan(tag: string, name = 'Nuovo Clan') {
  return { body: { tag, name, clanLevel: 9, members: 31, badgeUrls: { small: 's.png', medium: 'm.png', large: 'l.png' }, memberList: [] } };
}

function mockGameClan(tag = NEW_CLAN, name?: string) {
  return mockCocApi({ [`/clans/${enc(tag)}`]: gameClan(tag, name) });
}

/** A picture of the given size; `alpha: false` for one without transparency. */
function picture(width: number, height: number, { alpha = true, format = 'png' as 'png' | 'webp' | 'jpeg' } = {}): Promise<Buffer> {
  const image = sharp({
    create: { width, height, channels: alpha ? 4 : 3, background: alpha ? { r: 200, g: 30, b: 30, alpha: 0 } : { r: 200, g: 30, b: 30 } },
  });
  return (format === 'jpeg' ? image.jpeg() : format === 'webp' ? image.webp({ lossless: true }) : image.png()).toBuffer();
}

function imageForm(data: Buffer | null): FormData {
  const form = new FormData();
  if (data) form.append('image', new Blob([new Uint8Array(data)]), 'picture.png');
  return form;
}

function upload(token: string, tag: string, slot: string, data: Buffer | null) {
  return call(putImage, { token, method: 'PUT', params: { tag: enc(tag), slot }, body: imageForm(data) });
}

/** Image route: answers with binary data, not a BaseResult. */
async function served(key: string, variant: string) {
  const response = await getClanImage(new Request(`http://localhost:3001/api/v1/clan-images/${key}/${variant}`), {
    params: Promise.resolve({ key, variant }),
  });
  return { status: response.status, headers: response.headers, data: Buffer.from(await response.arrayBuffer()) };
}

function create(token: string, body: Record<string, unknown>) {
  return call(createClanRoute, { token, body });
}

describe('clans of the alliance', () => {
  it('lists the clans, the main one first', async () => {
    const token = await adminToken();
    const { status, body } = await call(listClansRoute, { token });
    expect(status).toBe(200);
    expect(body.result.map((c: { tag: string }) => c.tag)).toEqual([NERA, ROSSA, ORO]);
    expect(body.result[0]).toMatchObject({ main: true, legacy: true, slug: 'black', status: 'active', colors: null, badgeUrl: null });
    expect(body.result[1]).toMatchObject({ main: false, roles: ['cwlOverflow'], images: { crest: null, stand: null } });
  });

  it('gives every visitor the clans with their looks and pictures, archived ones too', async () => {
    const token = await adminToken();
    await upload(token, ROSSA, 'crest', await picture(256, 256));
    await call(archiveClanRoute, { token, params: { tag: enc(ORO) } });
    const { status, body } = await call(listPublicClansRoute, {});
    expect(status).toBe(200);
    expect(body.result.map((c: { tag: string; status: string }) => [c.tag, c.status])).toEqual([
      [NERA, 'active'],
      [ROSSA, 'active'],
      [ORO, 'archived'],
    ]);
    expect(body.result[1]).toEqual({
      tag: ROSSA,
      name: 'Crociata Rossa',
      slug: 'red',
      look: 'red',
      colors: null,
      status: 'active',
      main: false,
      badgeUrl: null,
      images: expect.objectContaining({ crest: { key: expect.any(String), width: 256, height: 256 }, stand: null }),
    });
    // Nothing of the administration (roles, dates).
    expect(body.result[1]).not.toHaveProperty('roles');
  });

  it('is reserved to administrators', async () => {
    const member = await memberToken('plain');
    expect((await call(listClansRoute, { token: member })).status).toBe(403);
    expect((await call(listClansRoute, {})).status).toBe(401);
    expect((await create(member, { tag: NEW_CLAN, slug: 'new', look: 'black' })).status).toBe(403);
    expect((await call(archiveClanRoute, { token: member, params: { tag: enc(ORO) } })).status).toBe(403);
    expect((await upload(member, ORO, 'crest', await picture(256, 256))).status).toBe(403);
  });

  it('looks up a clan of the game before adding it', async () => {
    const token = await adminToken();
    mockGameClan();
    const found = await call(lookupClanRoute, { token, path: `/api/v1/admin/clans/lookup?tag=${enc(NEW_CLAN)}` });
    expect(found.status).toBe(200);
    expect(found.body.result).toEqual({ tag: NEW_CLAN, name: 'Nuovo Clan', clanLevel: 9, members: 31, badgeUrl: 'l.png', registered: null });

    mockGameClan(ORO, "Crociata d'Oro");
    const known = await call(lookupClanRoute, { token, path: `/api/v1/admin/clans/lookup?tag=${ORO.slice(1)}` });
    expect(known.body.result.registered).toBe('active');

    mockCocApi({});
    const missing = await call(lookupClanRoute, { token, path: `/api/v1/admin/clans/lookup?tag=${enc('#2PPPPPPPP')}` });
    expect(missing.status).toBe(404);
    expect(missing.body.messages[0]!.key).toBe('ERROR.CLAN_NOT_IN_GAME');

    // Another clan: the one just read is kept in memory for a minute.
    mockCocApi({ [`/clans/${enc('#2DDDDDDDD')}`]: { status: 503, body: { reason: 'inMaintenance' } } });
    const down = await call(lookupClanRoute, { token, path: `/api/v1/admin/clans/lookup?tag=${enc('#2DDDDDDDD')}` });
    expect(down.status).toBe(502);

    const invalid = await call(lookupClanRoute, { token, path: '/api/v1/admin/clans/lookup?tag=not!a!tag' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.messages[0]!.key).toBe('ERROR.PLAYER_TAG_IS_NOT_VALID');
  });

  it('follows a new clan from now on, with its name from the game', async () => {
    const token = await adminToken();
    mockGameClan();
    const before = Date.now();
    const { status, body } = await create(token, { tag: NEW_CLAN.slice(1).toLowerCase(), slug: ' Blue-Order ', look: 'custom', colors: { base: '#1F6FB2', accent: '#e2b24c' }, roles: ['cwlOverflow', 'cwlOverflow'] });
    expect(status).toBe(201);
    expect(body.messages).toEqual([{ key: 'SUCCESS.CLAN_ADDED', params: { name: 'Nuovo Clan' } }]);
    expect(body.result).toMatchObject({
      tag: NEW_CLAN,
      name: 'Nuovo Clan',
      slug: 'blue-order',
      look: 'custom',
      colors: { base: '#1f6fb2', accent: '#e2b24c' },
      order: 3,
      status: 'active',
      roles: ['cwlOverflow'],
      legacy: false,
      main: false,
    });
    expect(new Date(body.result.trackedSince).getTime()).toBeGreaterThanOrEqual(before - 1000);
    // The rest of the server sees it at once.
    expect(allianceClanTags()).toEqual([NERA, ROSSA, ORO, NEW_CLAN]);
    expect(clanName(NEW_CLAN)).toBe('Nuovo Clan');
  });

  it('refuses a clan already followed, a taken slug, a custom look without colours and a clan not in the game', async () => {
    const token = await adminToken();
    mockGameClan();
    const key = async (body: Record<string, unknown>) => {
      const { status, body: result } = await create(token, body);
      return [status, result.messages[0]?.key];
    };
    expect(await key({ tag: ROSSA, slug: 'other', look: 'red' })).toEqual([409, 'ERROR.CLAN_ALREADY_REGISTERED']);
    expect(await key({ tag: NERA, slug: 'other', look: 'red' })).toEqual([409, 'ERROR.CLAN_ALREADY_REGISTERED']);
    expect(await key({ tag: NEW_CLAN, slug: 'gold', look: 'red' })).toEqual([409, 'ERROR.CLAN_SLUG_TAKEN']);
    expect(await key({ tag: NEW_CLAN, slug: 'blue', look: 'custom' })).toEqual([400, 'ERROR.INVALID_FIELD']);
    expect(await key({ tag: NEW_CLAN, slug: 'Not a slug!', look: 'red' })).toEqual([400, 'ERROR.INVALID_FIELD']);
    expect(await key({ tag: NEW_CLAN, slug: 'blue', look: 'custom', colors: { base: 'blue', accent: '#000000' } })).toEqual([400, 'ERROR.INVALID_FIELD']);
    expect(await key({ tag: NEW_CLAN, slug: 'blue', look: 'red', extra: true })).toEqual([400, 'ERROR.INVALID_FIELD']);
    mockCocApi({});
    expect(await key({ tag: NEW_CLAN, slug: 'blue', look: 'red' })).toEqual([404, 'ERROR.CLAN_NOT_IN_GAME']);
    expect(await ClanModel.countDocuments()).toBe(3);
  });

  it(`follows ${MAX_ACTIVE_CLANS} clans at most, archived ones aside`, async () => {
    const token = await adminToken();
    const extra = ['#2AAAAAAAA', '#2BBBBBBBB', '#2CCCCCCCC'];
    for (const [i, tag] of extra.entries()) {
      mockGameClan(tag);
      expect((await create(token, { tag, slug: `extra-${i}`, look: 'black' })).status).toBe(201);
    }
    mockGameClan();
    const full = await create(token, { tag: NEW_CLAN, slug: 'blue', look: 'black' });
    expect(full.status).toBe(409);
    expect(full.body.messages).toEqual([{ key: 'ERROR.CLAN_LIMIT_REACHED', params: { max: MAX_ACTIVE_CLANS } }]);

    // An archived clan makes room; restoring it then finds none.
    await call(archiveClanRoute, { token, params: { tag: enc(ORO) } });
    expect((await create(token, { tag: NEW_CLAN, slug: 'blue', look: 'black' })).status).toBe(201);
    const restore = await call(restoreClanRoute, { token, params: { tag: enc(ORO) } });
    expect(restore.status).toBe(409);
    expect(restore.body.messages[0]!.key).toBe('ERROR.CLAN_LIMIT_REACHED');
  });

  it('changes slug, look, colours and roles of a clan', async () => {
    const token = await adminToken();
    const patch = (tag: string, body: Record<string, unknown>) => call(updateClanRoute, { token, method: 'PATCH', params: { tag: enc(tag) }, body });

    const custom = await patch(ORO, { slug: 'sun', look: 'custom', colors: { base: '#aa8800', accent: '#ffffff' }, roles: ['cwlOverflow'] });
    expect(custom.status).toBe(200);
    expect(custom.body.messages).toEqual([{ key: 'SUCCESS.CLAN_UPDATED' }]);
    expect(custom.body.result).toMatchObject({ slug: 'sun', look: 'custom', colors: { base: '#aa8800', accent: '#ffffff' }, roles: ['cwlOverflow'] });
    expect(clanOf(ORO)).toMatchObject({ slug: 'sun' });

    // The colours stay with the custom look, and go with a preset.
    expect((await patch(ORO, { roles: [] })).body.result).toMatchObject({ look: 'custom', colors: { base: '#aa8800' }, roles: [] });
    expect((await patch(ORO, { look: 'gold' })).body.result).toMatchObject({ look: 'gold', colors: null });
    // The main clan too.
    expect((await patch(NERA, { slug: 'night' })).body.result).toMatchObject({ slug: 'night', main: true });

    const error = async (tag: string, body: Record<string, unknown>) => {
      const { status, body: result } = await patch(tag, body);
      return [status, result.messages[0]?.key];
    };
    expect(await error(ORO, { look: 'custom' })).toEqual([400, 'ERROR.INVALID_FIELD']);
    expect(await error(ORO, { slug: 'red' })).toEqual([409, 'ERROR.CLAN_SLUG_TAKEN']);
    expect(await error(NEW_CLAN, { slug: 'blue' })).toEqual([404, 'ERROR.CLAN_NOT_FOUND']);
    expect(await error(ORO, { tag: ROSSA })).toEqual([400, 'ERROR.INVALID_FIELD']);
  });

  it('orders every clan but the main one', async () => {
    const token = await adminToken();
    const order = (tags: string[]) => call(reorderClansRoute, { token, method: 'PUT', body: { tags } });
    const done = await order([ORO, ROSSA]);
    expect(done.status).toBe(200);
    expect(done.body.messages).toEqual([{ key: 'SUCCESS.CLANS_REORDERED' }]);
    expect(done.body.result.map((c: { tag: string }) => c.tag)).toEqual([NERA, ORO, ROSSA]);
    expect(allianceClanTags()).toEqual([NERA, ORO, ROSSA]);

    for (const tags of [[ORO], [ORO, ORO], [NERA, ORO, ROSSA], [ORO, '#2PPPPPPPP']]) {
      const refused = await order(tags);
      expect(refused.status).toBe(400);
      expect(refused.body.messages[0]!.key).toBe('ERROR.CLAN_ORDER_NOT_VALID');
    }
  });

  it('archives a clan, keeps its data, and follows it again from now on', async () => {
    const token = await adminToken();
    const archived = await call(archiveClanRoute, { token, params: { tag: enc(ORO) } });
    expect(archived.status).toBe(200);
    expect(archived.body.messages).toEqual([{ key: 'SUCCESS.CLAN_ARCHIVED' }]);
    expect(archived.body.result).toMatchObject({ status: 'archived', archivedAt: expect.any(String) });
    expect(allianceClanTags()).toEqual([NERA, ROSSA]);
    expect(knownClanTags()).toEqual([NERA, ROSSA, ORO]);
    // Archiving again changes nothing.
    expect((await call(archiveClanRoute, { token, params: { tag: enc(ORO) } })).body.result.archivedAt).toBe(archived.body.result.archivedAt);

    const restored = await call(restoreClanRoute, { token, params: { tag: enc(ORO) } });
    expect(restored.status).toBe(200);
    expect(restored.body.messages).toEqual([{ key: 'SUCCESS.CLAN_RESTORED' }]);
    expect(restored.body.result).toMatchObject({ status: 'active', archivedAt: null });
    expect(new Date(restored.body.result.trackedSince).getTime()).toBeGreaterThan(new Date('2026-01-01').getTime());
    expect(allianceClanTags()).toEqual([NERA, ROSSA, ORO]);

    const main = await call(archiveClanRoute, { token, params: { tag: enc(NERA) } });
    expect(main.status).toBe(409);
    expect(main.body.messages[0]!.key).toBe('ERROR.MAIN_CLAN_NOT_ARCHIVABLE');
    expect((await call(archiveClanRoute, { token, params: { tag: enc(NEW_CLAN) } })).status).toBe(404);
    expect((await call(restoreClanRoute, { token, params: { tag: enc(NEW_CLAN) } })).status).toBe(404);
  });

  it('never awards nor announces the months closed before a clan was followed again', async () => {
    mockCocApi({ '/warlog': { status: 403, body: { reason: 'accessDenied' } } });
    for (const [month, opponent] of [['09', '#OPP1'], ['10', '#OPP2']] as const) {
      const war = cocWar({
        state: 'warEnded',
        preparationStartTime: `2026${month}04T100000.000Z`, startTime: `2026${month}04T100000.000Z`, endTime: `2026${month}04T200000.000Z`,
        clan: { ...cocWar().clan, tag: ROSSA, name: 'Crociata Rossa' },
        opponent: { ...cocWar().opponent, tag: opponent },
      });
      mockCocApi({ '/currentwar': { body: war }, '/warlog': { status: 403, body: { reason: 'accessDenied' } } });
      await syncWars(new Date(`2026-${month}-05T00:00:00Z`), ROSSA);
    }
    const months = async () => {
      mockCocApi(Object.fromEntries([NERA, ROSSA, ORO].map((tag) => [`/clans/${enc(tag)}`, gameClan(tag)])));
      return (await syncCommendations(new Date('2026-11-07T12:00:00Z'))).periodsProcessed.filter((key) => key.startsWith('month:'));
    };

    // Restored on 15 October: October closed while it was followed for half a month only.
    await ClanModel.updateOne({ tag: ROSSA }, { $set: { trackedSince: new Date('2026-10-15T00:00:00Z') } });
    await reloadClanRegistry();
    expect(await months()).toEqual([]);

    // Followed since before September: October is awarded (September is its first month, never).
    await ClanModel.updateOne({ tag: ROSSA }, { $set: { trackedSince: new Date('2026-01-01T00:00:00Z') } });
    await reloadClanRegistry();
    expect(await months()).toEqual([`month:2026-10@${ROSSA}`]);
    expect(await CommendationPeriodModel.exists({ periodKey: `month:2026-09@${ROSSA}` })).toBeNull();
  });

  it('keeps the name of a clan as the game gives it', async () => {
    mockCocApi({
      [`/clans/${enc(NERA)}`]: gameClan(NERA, 'Crociata Nera'),
      [`/clans/${enc(ROSSA)}`]: gameClan(ROSSA, 'Crociata Rossa'),
      [`/clans/${enc(ORO)}`]: gameClan(ORO, 'Golden Order'),
    });
    await syncMembers();
    expect(clanName(ORO)).toBe('Golden Order');
    expect((await ClanModel.findOne({ tag: ORO }).lean())!.name).toBe('Golden Order');
  });
});

describe('pictures of the clans', () => {
  it('re-encodes a crest as WebP in three sizes, served publicly and cached forever', async () => {
    const token = await adminToken();
    const { status, body } = await upload(token, ORO, 'crest', await picture(600, 720));
    expect(status).toBe(200);
    expect(body.messages).toEqual([{ key: 'SUCCESS.CLAN_IMAGE_SAVED' }]);
    const crest = body.result.images.crest;
    expect(crest).toEqual({ key: expect.stringMatching(/^[A-Za-z0-9_-]{24}$/), width: 427, height: 512 });

    const large = await served(crest.key, '512');
    expect(large.status).toBe(200);
    expect(large.headers.get('content-type')).toBe('image/webp');
    expect(large.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(await sharp(large.data).metadata()).toMatchObject({ format: 'webp', width: 427, height: 512, hasAlpha: true });
    expect(await sharp((await served(crest.key, '128')).data).metadata()).toMatchObject({ width: 107, height: 128 });
    expect((await served(crest.key, '1024')).status).toBe(404);
    expect((await served(crest.key, 'full')).status).toBe(404);
    expect((await served('A'.repeat(24), '256')).status).toBe(404);

    // A new picture gets a new key; the old one is gone.
    const again = await upload(token, ORO, 'crest', await picture(256, 256, { format: 'webp' }));
    expect(again.body.result.images.crest.key).not.toBe(crest.key);
    expect(again.body.result.images.crest).toMatchObject({ width: 256, height: 256 });
    expect(await ClanImageModel.countDocuments({ key: crest.key })).toBe(0);
    expect((await served(crest.key, '512')).status).toBe(404);
  });

  it('takes the mascot as a 2:3 portrait, never enlarged', async () => {
    const token = await adminToken();
    const { status, body } = await upload(token, ROSSA, 'guard', await picture(800, 1200));
    expect(status).toBe(200);
    expect(body.result.images.guard).toMatchObject({ width: 800, height: 1200 });
    const key = body.result.images.guard.key;
    expect(await sharp((await served(key, '360')).data).metadata()).toMatchObject({ width: 360, height: 540 });
    expect(await sharp((await served(key, '1024')).data).metadata()).toMatchObject({ width: 800, height: 1200 });
  });

  it('refuses pictures without transparency, of the wrong shape or too small', async () => {
    const token = await adminToken();
    const refused = async (slot: string, data: Buffer | null) => {
      const { status, body } = await upload(token, ORO, slot, data);
      return [status, body.messages[0]?.key, body.messages[0]?.params];
    };
    expect(await refused('crest', await picture(256, 256, { alpha: false }))).toEqual([400, 'ERROR.CLAN_IMAGE_NEEDS_TRANSPARENCY', undefined]);
    expect(await refused('crest', await picture(256, 256, { alpha: false, format: 'jpeg' }))).toEqual([400, 'ERROR.IMAGE_IS_NOT_VALID', undefined]);
    expect(await refused('crest', Buffer.from('not a picture'))).toEqual([400, 'ERROR.IMAGE_IS_NOT_VALID', undefined]);
    expect(await refused('crest', await picture(200, 120))).toEqual([400, 'ERROR.CLAN_IMAGE_TOO_SMALL', { min: 256 }]);
    expect(await refused('stand', await picture(1024, 1024))).toEqual([400, 'ERROR.CLAN_IMAGE_WRONG_SHAPE', undefined]);
    expect(await refused('stand', await picture(400, 600))).toEqual([400, 'ERROR.CLAN_IMAGE_TOO_SMALL', { min: 640 }]);
    expect(await refused('crest', null)).toEqual([400, 'ERROR.IMAGE_SHOULD_NOT_BE_EMPTY', undefined]);
    expect(await refused('banner', await picture(256, 256))).toEqual([400, 'ERROR.INVALID_FIELD', undefined]);
    expect(await ClanImageModel.countDocuments()).toBe(0);

    const missing = await upload(token, NEW_CLAN, 'crest', await picture(256, 256));
    expect(missing.status).toBe(404);
    expect(missing.body.messages[0]!.key).toBe('ERROR.CLAN_NOT_FOUND');
    expect(await ClanImageModel.countDocuments()).toBe(0);
  });

  it('refuses pictures over 10 MB before reading them', async () => {
    const token = await adminToken();
    const { status, body } = await call(putImage, {
      token,
      method: 'PUT',
      params: { tag: enc(ORO), slot: 'crest' },
      body: imageForm(await picture(256, 256)),
      headers: { 'content-length': String(11 * 1024 * 1024) },
    });
    expect(status).toBe(413);
    expect(body.messages[0]).toMatchObject({ key: 'ERROR.IMAGE_IS_TOO_LARGE', params: { max: 10 } });
  });

  it('removes a picture', async () => {
    const token = await adminToken();
    const key = (await upload(token, ORO, 'stand', await picture(640, 960))).body.result.images.stand.key;
    const { status, body } = await call(deleteImage, { token, method: 'DELETE', params: { tag: enc(ORO), slot: 'stand' } });
    expect(status).toBe(200);
    expect(body.messages).toEqual([{ key: 'SUCCESS.CLAN_IMAGE_REMOVED' }]);
    expect(body.result.images.stand).toBeNull();
    expect(await ClanImageModel.countDocuments({ key })).toBe(0);
    // Removing a missing picture changes nothing.
    expect((await call(deleteImage, { token, method: 'DELETE', params: { tag: enc(ORO), slot: 'stand' } })).status).toBe(200);
    expect((await call(deleteImage, { token, method: 'DELETE', params: { tag: enc(NEW_CLAN), slot: 'stand' } })).status).toBe(404);
  });
});
