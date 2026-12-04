import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { requestedClan } from '@/lib/coc/alliance-clans';
import { getWarLog } from '@/modules/clan/clan-live.service';

/** `GET /api/v1/wars/warlog?clan=<tag>`: the war log of a clan of the alliance, as the Clash of Clans API lists it (empty when private). */
export const GET = apiHandler({ apiName: ApiName.COC_READ, clanAccess: true }, async ({ request }) => ({
  result: await getWarLog(requestedClan(request)),
}));

export const OPTIONS = preflight;
