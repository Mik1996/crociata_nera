import { z } from 'zod';
import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { MessageKey } from '@/lib/http/message-key';
import { parseBody, validate } from '@/lib/validation/parse';
import { playerTagParam } from '@/modules/auth/auth.schemas';
import { placePlayerSchema } from '@/modules/cwl/cwl-selection.schemas';
import { placePlayer, readmitPlayer } from '@/modules/cwl/cwl-selection.service';

const pathSchema = z.object({ tag: playerTagParam });

/**
 * `PUT /api/v1/cwl/selection/placements/{tag}` (tag without `#`; administrators and the leader of the
 * main clan): forces a current member into a place of a line-up of the open selection (starter or
 * reserve of the main or the overflow clan), or of every season (`untilRevoked`), with an optional
 * reason. Replaces an exclusion or another forced place.
 */
export const PUT = apiHandler<{ tag: string }, unknown, true>(
  { apiName: ApiName.ADMIN, chiefAccess: true },
  async ({ request, params, user }) => {
    const { tag } = validate(pathSchema, params);
    const { squad, status, ...options } = await parseBody(request, placePlayerSchema);
    return {
      result: await placePlayer(tag, { squad, status, ...options }, user.id),
      messages: [{ key: MessageKey.PLAYER_PLACED }],
    };
  },
);

/**
 * `DELETE /api/v1/cwl/selection/placements/{tag}` (administrators and the leader of the main clan): the
 * ranking decides the player's place again (their forced place, or exclusion, goes).
 */
export const DELETE = apiHandler<{ tag: string }, unknown, true>(
  { apiName: ApiName.ADMIN, chiefAccess: true },
  async ({ params }) => {
    const { tag } = validate(pathSchema, params);
    await readmitPlayer(tag);
    return { result: null, messages: [{ key: MessageKey.PLAYER_PLACEMENT_REMOVED }] };
  },
);

export const OPTIONS = preflight;
