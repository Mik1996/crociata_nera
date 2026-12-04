import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { listPublicClans } from '@/modules/clans/clans.service';

/**
 * `GET /api/v1/clans` (public): the clans of the alliance, archived ones too, the main one first,
 * with their `?clan=` slug, colours, pictures and badge: every page draws the clans with them (the
 * clan switch, the welcome page, tags, mascots).
 */
export const GET = apiHandler({ apiName: ApiName.CLANS_READ }, async () => ({
  result: await listPublicClans(),
}));

export const OPTIONS = preflight;
