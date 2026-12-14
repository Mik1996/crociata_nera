import { Types } from 'mongoose';
import { UserRole } from '@/lib/auth/user-role';
import { fetchClan } from '@/lib/coc/coc-client';
import { allianceClanTags, primaryClanTag } from '@/lib/coc/alliance-clans';
import { PublicUser, toPublicUser, UserDocument, UserModel } from '@/modules/auth/user.model';
import { ClanRosterModel } from './clan-roster.model';

/**
 * Members of the clans of the alliance (with a verified linked account) see the whole site;
 * everybody else only the public pages.
 */
export { allianceClanTags } from '@/lib/coc/alliance-clans';

/** How long a member list read from the Clash of Clans API is trusted. */
export const ROSTER_TTL_MS = 5 * 60_000;
/** After a failed read, the next attempt waits at least this long (stale lists are used meanwhile). */
const RETRY_AFTER_FAILURE_MS = 60_000;

interface Members {
  /** Every member of the clans of the alliance (upper case). */
  tags: Set<string>;
  /** Leaders and co-leaders of the clans of the alliance (upper case). */
  leaderTags: Set<string>;
  /** The leader (role `leader`, not co-leaders) of the main clan (upper case). */
  chiefTags: Set<string>;
  /** The leader of each clan of the alliance (upper case), by clan tag. */
  chiefsByClan: Map<string, Set<string>>;
}

interface MemberCache extends Members {
  expiresAt: number;
}

/** In-game roles that lead a clan: they export the CWL line-up. */
export const LEADER_ROLES: readonly string[] = ['leader', 'coLeader'];
/** In-game role of the head of a clan (one per clan). */
const CHIEF_ROLE = 'leader';

let cache: MemberCache | null = null;
let loading: Promise<Members> | null = null;

/**
 * Tags (upper case) of the current members of the clans of the alliance. Each clan's list is read
 * from the Clash of Clans API at most every {@link ROSTER_TTL_MS} and saved: when the API cannot be
 * reached, the last saved list is used, so members are not locked out by an outage.
 */
export async function allianceMemberTags(): Promise<Set<string>> {
  return (await allianceMembers()).tags;
}

/** Tags (upper case) of the leaders and co-leaders of the clans of the alliance; same cache as {@link allianceMemberTags}. */
export async function allianceLeaderTags(): Promise<Set<string>> {
  return (await allianceMembers()).leaderTags;
}

/** Tag (upper case) of the leader of the main clan, in a set (empty while unknown); same cache as {@link allianceMemberTags}. */
export async function allianceChiefTags(): Promise<Set<string>> {
  return (await allianceMembers()).chiefTags;
}

function allianceMembers(): Promise<Members> {
  if (cache && Date.now() < cache.expiresAt) return Promise.resolve(cache);
  loading ??= loadMembers().finally(() => (loading = null));
  return loading;
}

/** Signed-in user with full access: administrator, or owner of a verified account in a clan of the alliance. */
export async function hasClanAccess(user: { roles: readonly string[]; playerTags: readonly string[] }): Promise<boolean> {
  if (user.roles.includes(UserRole.ADMIN)) return true;
  if (!user.playerTags.length) return false;
  const members = await allianceMemberTags();
  return user.playerTags.some((tag) => members.has(tag.toUpperCase()));
}

/**
 * Signed-in user who leads a clan (exports the CWL line-up): administrator, or owner of a verified
 * account that is leader or co-leader of a clan of the alliance.
 */
export async function hasLeaderAccess(user: { roles: readonly string[]; playerTags: readonly string[] }): Promise<boolean> {
  if (user.roles.includes(UserRole.ADMIN)) return true;
  if (!user.playerTags.length) return false;
  const leaders = await allianceLeaderTags();
  return user.playerTags.some((tag) => leaders.has(tag.toUpperCase()));
}

/**
 * Signed-in user who decides the CWL line-up (closes and reopens the selections, excludes players):
 * administrator, or owner of the verified account that is the leader of the main clan
 * (co-leaders and the leaders of the allied clans do not).
 */
export async function hasChiefAccess(user: { roles: readonly string[]; playerTags: readonly string[] }): Promise<boolean> {
  if (user.roles.includes(UserRole.ADMIN)) return true;
  if (!user.playerTags.length) return false;
  const chiefs = await allianceChiefTags();
  return user.playerTags.some((tag) => chiefs.has(tag.toUpperCase()));
}

/**
 * Signed-in user who leads a given clan of the alliance (the overflow clan's leader changes its CWL
 * line-up): administrator, or owner of the verified account that is that clan's leader.
 */
export async function userLeadsClan(userId: string, clanTag: string): Promise<boolean> {
  const user = await findAccessUser(userId);
  if (!user) return false;
  if (user.roles.includes(UserRole.ADMIN)) return true;
  const chiefs = (await allianceMembers()).chiefsByClan.get(clanTag) ?? new Set<string>();
  return user.playerTags.some((tag) => chiefs.has(tag.toUpperCase()));
}

/** {@link hasClanAccess} for a user id (from the access token); unknown users have no access. */
export async function userHasClanAccess(userId: string): Promise<boolean> {
  const user = await findAccessUser(userId);
  return !!user && hasClanAccess(user);
}

/** {@link hasLeaderAccess} for a user id (from the access token); unknown users have no access. */
export async function userHasLeaderAccess(userId: string): Promise<boolean> {
  const user = await findAccessUser(userId);
  return !!user && hasLeaderAccess(user);
}

/** {@link hasChiefAccess} for a user id (from the access token, roles read from the database); unknown users have no access. */
export async function userHasChiefAccess(userId: string): Promise<boolean> {
  const user = await findAccessUser(userId);
  return !!user && hasChiefAccess(user);
}

async function findAccessUser(userId: string) {
  if (!Types.ObjectId.isValid(userId)) return null;
  return UserModel.findById(userId).select('roles playerTags').lean();
}

/** Public shape of a user, with {@link PublicUser.clanAccess} and {@link PublicUser.leaderAccess} worked out. */
export async function publicUser(user: UserDocument): Promise<PublicUser> {
  const [clanAccess, leaderAccess] = await Promise.all([hasClanAccess(user), hasLeaderAccess(user)]);
  return toPublicUser(user, clanAccess, leaderAccess);
}

/** Forgets the member lists kept in memory (tests). */
export function resetClanAccessCache(): void {
  cache = null;
  loading = null;
}

async function loadMembers(): Promise<Members> {
  const clanTags = allianceClanTags();
  const saved = new Map(
    (await ClanRosterModel.find({ clanTag: { $in: clanTags } }).lean()).map((roster) => [roster.clanTag, roster]),
  );
  let failed = false;
  const lists = await Promise.all(
    clanTags.map(async (clanTag) => {
      const roster = saved.get(clanTag);
      const savedLists = {
        memberTags: roster?.memberTags ?? [],
        leaderTags: roster?.leaderTags ?? [],
        chiefTags: roster?.chiefTags ?? [],
      };
      // A roster saved before `chiefTags` existed is read again, so the leader is known at once.
      const fresh = roster?.chiefTags !== undefined && Date.now() - roster.syncedAt.getTime() < ROSTER_TTL_MS;
      if (fresh) return savedLists;
      try {
        const lists = parseMembers(await fetchClan(clanTag));
        await ClanRosterModel.updateOne(
          { clanTag },
          { $set: { ...lists, syncedAt: new Date() } },
          { upsert: true },
        );
        return lists;
      } catch (error) {
        failed = true;
        console.warn(`[access] member list of ${clanTag} not refreshed: ${(error as Error).message}`);
        return savedLists;
      }
    }),
  );
  const upper = (tags: string[]) => new Set(tags.map((tag) => tag.toUpperCase()));
  const members: Members = {
    tags: upper(lists.flatMap((l) => l.memberTags)),
    leaderTags: upper(lists.flatMap((l) => l.leaderTags)),
    chiefTags: upper(lists.flatMap((l, i) => (clanTags[i] === primaryClanTag() ? l.chiefTags : []))),
    chiefsByClan: new Map(lists.map((l, i) => [clanTags[i]!, upper(l.chiefTags)])),
  };
  cache = { ...members, expiresAt: Date.now() + (failed ? RETRY_AFTER_FAILURE_MS : ROSTER_TTL_MS) };
  return members;
}

/** Tags of `memberList[]` of a `GET /clans/{tag}` response, those of its leaders and co-leaders, and its leader's. */
function parseMembers(clan: unknown): { memberTags: string[]; leaderTags: string[]; chiefTags: string[] } {
  const memberList = (clan as { memberList?: unknown } | null)?.memberList;
  if (!Array.isArray(memberList)) throw new Error('unexpected clan response: no memberList');
  const members = memberList
    .map((member) => member as { tag?: unknown; role?: unknown } | null)
    .filter((member): member is { tag: string; role?: unknown } => typeof member?.tag === 'string')
    .map((member) => ({ tag: member.tag.toUpperCase(), role: member.role }));
  return {
    memberTags: members.map((m) => m.tag),
    leaderTags: members.filter((m) => typeof m.role === 'string' && LEADER_ROLES.includes(m.role)).map((m) => m.tag),
    chiefTags: members.filter((m) => m.role === CHIEF_ROLE).map((m) => m.tag),
  };
}
