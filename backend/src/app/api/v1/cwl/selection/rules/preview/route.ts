import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { parseBody } from '@/lib/validation/parse';
import { previewRulesSchema } from '@/modules/cwl/cwl-selection.schemas';
import { previewRanking } from '@/modules/cwl/cwl-selection.service';

/**
 * `POST /api/v1/cwl/selection/rules/preview` (administrators and the leader of the main clan): the
 * ranking of the open selection with rules not saved yet; nothing is saved.
 */
export const POST = apiHandler<object, unknown, true>(
  { apiName: ApiName.ADMIN, chiefAccess: true },
  async ({ request }) => {
    const { rules } = await parseBody(request, previewRulesSchema);
    return { result: await previewRanking(rules) };
  },
);

export const OPTIONS = preflight;
