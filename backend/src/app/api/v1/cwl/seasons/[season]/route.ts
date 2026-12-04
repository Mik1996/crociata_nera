import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { requestedClan } from '@/lib/coc/alliance-clans';
import { getCwlSeason } from '@/modules/cwl/cwl.service';

/** `GET /api/v1/cwl/seasons/{season}?clan=<tag>`: group and wars of a Clan War League season of a clan of the alliance. */
export const GET = apiHandler<{ season: string }, unknown, true>(
  { apiName: ApiName.WARS_READ, clanAccess: true },
  async ({ request, params }) => ({
    result: await getCwlSeason(decodeURIComponent(params.season), requestedClan(request)),
  }),
);

export const OPTIONS = preflight;
