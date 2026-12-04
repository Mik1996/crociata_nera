import { POST as signUp } from '@/app/api/v1/auth/sign-up/route';
import type { BaseResult } from '@/lib/http/base-result';
import { allianceClanTags, resetClanAccessCache } from '@/modules/access/clan-access.service';
import { ClanRosterModel } from '@/modules/access/clan-roster.model';
import { UserModel } from '@/modules/auth/user.model';
import { assertContract } from './contract';

export const ORIGIN = 'http://localhost:4200';

type Handler = (request: Request, context: { params: Promise<any> }) => Promise<Response>;

export interface CallOptions {
  method?: string;
  body?: unknown;
  token?: string;
  cookie?: string;
  origin?: string | null;
  ip?: string;
  params?: Record<string, string>;
  path?: string;
  /** Extra request headers. */
  headers?: Record<string, string>;
}

export interface CallResult<T> {
  status: number;
  body: BaseResult<T>;
  headers: Headers;
  /** Value of the refresh cookie set by the response, if any. */
  refreshCookie: string | undefined;
}

/** Invokes a Route Handler as Next.js would. */
export async function call<T = any>(handler: Handler, options: CallOptions = {}): Promise<CallResult<T>> {
  // A FormData body is sent as multipart/form-data (the boundary is set by the Request).
  const multipart = options.body instanceof FormData;
  const headers = new Headers({ 'x-forwarded-for': options.ip ?? '10.0.0.1' });
  if (!multipart) headers.set('content-type', 'application/json');
  if (options.origin !== null) headers.set('origin', options.origin ?? ORIGIN);
  if (options.token) headers.set('authorization', `Bearer ${options.token}`);
  if (options.cookie) headers.set('cookie', `cn_refresh=${options.cookie}`);
  for (const [name, value] of Object.entries(options.headers ?? {})) headers.set(name, value);

  const request = new Request(`http://localhost:3001${options.path ?? '/api/v1/test'}`, {
    method: options.method ?? (options.body === undefined ? 'GET' : 'POST'),
    headers,
    body:
      options.body === undefined
        ? undefined
        : multipart || typeof options.body === 'string'
          ? (options.body as BodyInit)
          : JSON.stringify(options.body),
  });
  const response = await handler(request, { params: Promise.resolve(options.params ?? {}) });
  const setCookie = response.headers.getSetCookie().find((c) => c.startsWith('cn_refresh='));
  const body = (await response.json()) as BaseResult<T>;
  // Every response must match the OpenAPI document.
  await assertContract(handler, response.status, body);
  return {
    status: response.status,
    body,
    headers: response.headers,
    refreshCookie: setCookie?.split(';')[0]?.slice('cn_refresh='.length),
  };
}

/** A `currentwar` payload as returned by the Clash of Clans API. */
export function cocWar(overrides: Record<string, unknown> = {}) {
  return {
    state: 'inWar',
    teamSize: 2,
    attacksPerMember: 2,
    battleModifier: 'none',
    preparationStartTime: '20261104T100000.000Z',
    startTime: '20261105T100000.000Z',
    endTime: '20261106T100000.000Z',
    clan: {
      tag: '#2J8JVVCLC',
      name: 'Crociata Nera',
      clanLevel: 12,
      badgeUrls: { large: 'https://api-assets.clashofclans.com/badges/512/x.png' },
      attacks: 1,
      stars: 3,
      destructionPercentage: 50,
      members: [
        {
          tag: '#AAA111',
          name: 'Alice',
          townhallLevel: 16,
          mapPosition: 1,
          opponentAttacks: 0,
          attacks: [{ attackerTag: '#AAA111', defenderTag: '#BBB222', stars: 3, destructionPercentage: 100, order: 1, duration: 120 }],
        },
        { tag: '#AAA222', name: 'Bob', townhallLevel: 15, mapPosition: 2, opponentAttacks: 1 },
      ],
    },
    opponent: {
      tag: '#OPP999',
      name: 'Rivals',
      clanLevel: 10,
      attacks: 1,
      stars: 1,
      destructionPercentage: 40,
      members: [{ tag: '#BBB222', name: 'Eve', townhallLevel: 16, mapPosition: 1, opponentAttacks: 1 }],
    },
    ...overrides,
  };
}

/**
 * Saves the member lists of the clans of the alliance as just read from the API, so that access
 * checks need no Clash of Clans call. `members` go in the first clan (Crociata Nera), `leaders`
 * (leaders and co-leaders, also members) and `chiefs` (its leader, also a leader) too.
 */
export async function seedAllianceRosters(
  members: string[] = [],
  leaders: string[] = [],
  chiefs: string[] = [],
): Promise<void> {
  await Promise.all(
    allianceClanTags().map((clanTag, index) =>
      ClanRosterModel.updateOne(
        { clanTag },
        {
          $set: {
            memberTags: index === 0 ? [...new Set([...members, ...leaders, ...chiefs])] : [],
            leaderTags: index === 0 ? [...new Set([...leaders, ...chiefs])] : [],
            chiefTags: index === 0 ? chiefs : [],
            syncedAt: new Date(),
          },
        },
        { upsert: true },
      ),
    ),
  );
}

/**
 * Signs up a user with full access to the site (a verified account in Crociata Nera) and
 * returns the access token.
 */
export async function memberToken(username = 'member', ip?: string): Promise<string> {
  const { body } = await call(signUp, {
    body: { email: `${username}@x.io`, username, password: 'secret123', repeatPassword: 'secret123' },
    ip,
  });
  const playerTag = `#M${username.toUpperCase().replace(/[^A-Z0-9]/g, '')}`;
  await UserModel.updateOne({ email: `${username}@x.io` }, { $set: { playerTags: [playerTag] } });
  const saved = await ClanRosterModel.findOne({ clanTag: allianceClanTags()[0] }).lean();
  await seedAllianceRosters(
    [...(saved?.memberTags ?? []), playerTag],
    saved?.leaderTags ?? [],
    saved?.chiefTags ?? [],
  );
  // Members already read are kept in memory: read them again, with the new one.
  resetClanAccessCache();
  return body.result.accessToken;
}
