import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { MessageKey } from '@/lib/http/message-key';
import { parseBody } from '@/lib/validation/parse';
import { saveRulesSchema } from '@/modules/cwl/cwl-selection.schemas';
import { getRulesState, saveRules } from '@/modules/cwl/cwl-selection-rules.service';

/**
 * `GET /api/v1/cwl/selection/rules` (administrators and the leader of the main clan): the rules of the
 * CWL line-up ranking, the original ones and the history of the changes.
 */
export const GET = apiHandler<object, unknown, true>({ apiName: ApiName.ADMIN, chiefAccess: true }, async () => ({
  result: await getRulesState(),
}));

/**
 * `PUT /api/v1/cwl/selection/rules` (administrators and the leader of the main clan): saves the rules;
 * the open selection follows them at once, closed ones keep theirs.
 */
export const PUT = apiHandler<object, unknown, true>(
  { apiName: ApiName.ADMIN, chiefAccess: true },
  async ({ request, user }) => {
    const { rules, restoredDefaults } = await parseBody(request, saveRulesSchema);
    return { result: await saveRules(rules, restoredDefaults, user.id), messages: [{ key: MessageKey.CWL_RULES_SAVED }] };
  },
);

export const OPTIONS = preflight;
