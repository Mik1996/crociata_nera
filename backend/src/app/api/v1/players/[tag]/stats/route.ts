import { z } from 'zod';
import { throwException } from '@/lib/http/api-error';
import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { MessageKey } from '@/lib/http/message-key';
import { validate } from '@/lib/validation/parse';
import { playerTagParam } from '@/modules/auth/auth.schemas';
import { getMemberStats } from '@/modules/wars/member-stats.table';

/**
 * `GET /api/v1/players/{tag}/stats`: the war statistics of a member of the clans of the alliance over
 * the last wars of their own clan, with those wars; 404 when the player is in none of the clans.
 */
export const GET = apiHandler<{ tag: string }, unknown, true>(
  { apiName: ApiName.WARS_READ, clanAccess: true },
  async ({ params }) => {
    const { tag } = validate(z.object({ tag: playerTagParam }), params);
    const stats = await getMemberStats(tag);
    if (!stats) throwException(404, MessageKey.PLAYER_NOT_FOUND);
    return { result: stats };
  },
);

export const OPTIONS = preflight;
