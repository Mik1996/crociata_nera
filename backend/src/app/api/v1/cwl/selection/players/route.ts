import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { parseTableQuery } from '@/lib/table/table-query';
import { parseQuery } from '@/lib/validation/parse';
import { selectionPlayersQuerySchema } from '@/modules/cwl/cwl-selection.schemas';
import { CWL_SELECTION_TABLE, listSelectionPlayers } from '@/modules/cwl/cwl-selection.table';

/**
 * `GET /api/v1/cwl/selection/players?season=YYYY-MM&group=main|overflow|out`: the ranking of a
 * selection (the open one by default), or one of its groups, filtered, sorted and paged. Members of the clans of the alliance.
 */
export const GET = apiHandler({ apiName: ApiName.TABLES_READ, clanAccess: true }, async ({ request }) => {
  const { season, group } = parseQuery(request, selectionPlayersQuerySchema);
  return { result: await listSelectionPlayers(parseTableQuery(request, CWL_SELECTION_TABLE), season, group) };
});

export const OPTIONS = preflight;
