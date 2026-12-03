import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { requestedClan } from '@/lib/coc/alliance-clans';
import { parseQuery } from '@/lib/validation/parse';
import { listWarsQuerySchema } from '@/modules/wars/wars.schemas';
import { listWars } from '@/modules/wars/wars.service';

/**
 * `GET /api/v1/wars?page=1&limit=20&state=warEnded&clan=<tag>`: war summaries of a clan of the alliance, most recent first.
 * Wars are written only by the backend's war sync (read from the Clash of Clans API).
 */
export const GET = apiHandler({ apiName: ApiName.WARS_READ, clanAccess: true }, async ({ request }) => ({
  result: await listWars(parseQuery(request, listWarsQuerySchema), requestedClan(request)),
}));

export const OPTIONS = preflight;
