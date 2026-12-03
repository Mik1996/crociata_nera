import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { currentCommendations } from '@/modules/commendations/current-commendations.service';

/**
 * `GET /api/v1/commendations/current`: the commendations held now by the players of the clans of
 * the alliance (Crociata Nera, Rossa and d'Oro), with the period of each kind.
 */
export const GET = apiHandler({ apiName: ApiName.WARS_READ, clanAccess: true }, async () => ({
  result: await currentCommendations(),
}));

export const OPTIONS = preflight;
