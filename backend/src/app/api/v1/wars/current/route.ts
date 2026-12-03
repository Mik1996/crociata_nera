import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { requestedClan } from '@/lib/coc/alliance-clans';
import { getCurrentWar } from '@/modules/clan/clan-live.service';

/** `GET /api/v1/wars/current?clan=<tag>`: the war in progress of a clan of the alliance (`currentwar` format); `null` when not at war. */
export const GET = apiHandler({ apiName: ApiName.COC_READ, clanAccess: true }, async ({ request }) => ({
  result: await getCurrentWar(requestedClan(request)),
}));

export const OPTIONS = preflight;
