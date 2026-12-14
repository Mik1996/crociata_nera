import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { parseQuery } from '@/lib/validation/parse';
import { userHasChiefAccess, userHasLeaderAccess } from '@/modules/access/clan-access.service';
import { selectionQuerySchema } from '@/modules/cwl/cwl-selection.schemas';
import { getCwlSelection, lineupPermissions } from '@/modules/cwl/cwl-selection.service';

/**
 * `GET /api/v1/cwl/selection?season=YYYY-MM`: the selection of a season for the Clan War League
 * line-up (starters and reserves as its rules say), the open one by default: live ranking while open, frozen
 * once closed. Every member of the clans of the alliance reads it; `permissions` tells the page what
 * the caller may do besides reading (decide: administrators and the leader of the main clan; export:
 * administrators, leaders and co-leaders; `lineups`: the line-ups of a closed selection the caller may
 * change, the overflow clan's for its leader too).
 */
export const GET = apiHandler<object, unknown, true>(
  { apiName: ApiName.WARS_READ, clanAccess: true },
  async ({ request, user }) => {
    const { season } = parseQuery(request, selectionQuerySchema);
    const [selection, manage, exportLineup, lineups] = await Promise.all([
      getCwlSelection(season),
      userHasChiefAccess(user.id),
      userHasLeaderAccess(user.id),
      lineupPermissions(user.id),
    ]);
    return { result: { ...selection, permissions: { manage, export: exportLineup, lineups } } };
  },
);

export const OPTIONS = preflight;
