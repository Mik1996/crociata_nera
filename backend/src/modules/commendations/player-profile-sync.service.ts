import { z } from 'zod';
import { untaggedClanTag } from '@/lib/coc/alliance-clans';
import { env } from '@/lib/config/env';
import { CocApiError, fetchPlayer } from '@/lib/coc/coc-client';
import { PlayerModel } from './player.model';

/** A profile is read again after this long. */
export const PROFILE_TTL_MS = 6 * 3_600_000;
/** A profile that could not be read is tried again after this long (the others go first meanwhile). */
export const PROFILE_RETRY_MS = 3_600_000;
/** Most profiles read per run, so a run never floods the Clash of Clans API. */
export const PROFILES_PER_RUN = 15;

const levelSchema = z.object({ name: z.string(), level: z.number(), maxLevel: z.number() }).passthrough();
const profileSchema = z
  .object({
    heroes: z
      .array(levelSchema.extend({ village: z.string().optional(), equipment: z.array(levelSchema).optional() }))
      .default([]),
    warPreference: z.enum(['in', 'out']).optional(),
  })
  .passthrough();

export interface ProfileSyncResult {
  refreshed: number;
  failed: number;
}

/**
 * Reads the profile (`GET /players/{tag}`) of the current members of the main clan never read or read more than
 * {@link PROFILE_TTL_MS} ago, at most {@link PROFILES_PER_RUN}, oldest first, and saves their home
 * village heroes, the equipment the heroes wear and the war preference (CWL line-up). A failure skips that player only,
 * for {@link PROFILE_RETRY_MS}: players that keep failing never hold back the others.
 */
export async function syncPlayerProfiles(now = new Date()): Promise<ProfileSyncResult> {
  const due = await PlayerModel.find({
    // The CWL line-up is of the main clan (players saved before the clan was tracked included).
    inClan: true,
    clanTag: { $in: [untaggedClanTag(), null] },
    $and: [
      { $or: [{ profileSyncedAt: null }, { profileSyncedAt: { $lt: new Date(now.getTime() - PROFILE_TTL_MS) } }] },
      { $or: [{ profileAttemptedAt: null }, { profileAttemptedAt: { $lte: new Date(now.getTime() - PROFILE_RETRY_MS) } }] },
    ],
  })
    .sort({ profileSyncedAt: 1 })
    .limit(PROFILES_PER_RUN)
    .select('tag')
    .lean();
  const result: ProfileSyncResult = { refreshed: 0, failed: 0 };
  for (const { tag } of due) {
    try {
      const { heroes, warPreference } = profileSchema.parse(await fetchPlayer(tag));
      const home = heroes.filter((h) => !h.village || h.village === 'home');
      const level = (l: z.infer<typeof levelSchema>) => ({ name: l.name, level: l.level, maxLevel: l.maxLevel });
      await PlayerModel.updateOne(
        { tag },
        {
          $set: {
            heroes: home.map(level),
            equipment: home.flatMap((h) => (h.equipment ?? []).map(level)),
            warPreference: warPreference ?? null,
            profileSyncedAt: now,
            profileAttemptedAt: now,
          },
        },
      );
      result.refreshed++;
    } catch (error) {
      if (!(error instanceof CocApiError) && !(error instanceof z.ZodError)) throw error;
      result.failed++;
      await PlayerModel.updateOne({ tag }, { $set: { profileAttemptedAt: now } });
      console.warn(`[profiles] ${tag} not read: ${error.message}`);
    }
  }
  return result;
}
