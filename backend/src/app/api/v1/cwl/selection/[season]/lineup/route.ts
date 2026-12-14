import { apiHandler } from '@/lib/http/api-handler';
import { throwException } from '@/lib/http/api-error';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { MessageKey } from '@/lib/http/message-key';
import { parseBody, validate } from '@/lib/validation/parse';
import { selectionPathSchema, updateLineupSchema } from '@/modules/cwl/cwl-selection.schemas';
import { lineupPermissions, updateLineup } from '@/modules/cwl/cwl-selection.service';

/**
 * `PUT /api/v1/cwl/selection/{season}/lineup`: picks again one line-up of a closed selection
 * (`squad`: `main` or `overflow`), while its clan's CWL has not started. The main clan's line-up:
 * administrators and the leader of the main clan; the overflow clan's: them and its own leader
 * (403 for the others).
 */
export const PUT = apiHandler<{ season: string }, unknown, true>(
  { apiName: ApiName.ADMIN, clanAccess: true },
  async ({ request, params, user }) => {
    const { season } = validate(selectionPathSchema, params);
    const { squad, starters, reserves } = await parseBody(request, updateLineupSchema);
    if (!(await lineupPermissions(user.id)).includes(squad)) throwException(403, MessageKey.CWL_LINEUP_ACCESS_REQUIRED);
    return { result: await updateLineup(season, squad, { starters, reserves }), messages: [{ key: MessageKey.CWL_LINEUP_SAVED }] };
  },
);

export const OPTIONS = preflight;
