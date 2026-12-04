import { UserRole } from '@/lib/auth/user-role';
import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { parseQuery } from '@/lib/validation/parse';
import { lookupClanQuerySchema } from '@/modules/clans/clans.schemas';
import { lookupClan } from '@/modules/clans/clans.service';

/** `GET /api/v1/admin/clans/lookup?tag=` (ADMIN only): a clan of the game, read live, before adding it. */
export const GET = apiHandler({ apiName: ApiName.CLANS_ADMIN, roles: [UserRole.ADMIN] }, async ({ request }) => ({
  result: await lookupClan(parseQuery(request, lookupClanQuerySchema).tag),
}));

export const OPTIONS = preflight;
