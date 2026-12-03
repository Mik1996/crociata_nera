import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { requestedClan } from '@/lib/coc/alliance-clans';
import { getClan } from '@/modules/clan/clan-live.service';

/** `GET /api/v1/clan?clan=<tag>`: a clan of the alliance with its members, as `GET /clans/{tag}` of the Clash of Clans API. */
export const GET = apiHandler({ apiName: ApiName.COC_READ, clanAccess: true }, async ({ request }) => ({
  result: await getClan(requestedClan(request)),
}));

export const OPTIONS = preflight;
