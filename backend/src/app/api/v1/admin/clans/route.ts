import { UserRole } from '@/lib/auth/user-role';
import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { MessageKey } from '@/lib/http/message-key';
import { parseBody } from '@/lib/validation/parse';
import { createClanSchema } from '@/modules/clans/clans.schemas';
import { createClan, listClans } from '@/modules/clans/clans.service';

/** `GET /api/v1/admin/clans` (ADMIN only): every clan of the alliance, archived ones too, the main one first. */
export const GET = apiHandler({ apiName: ApiName.CLANS_ADMIN, roles: [UserRole.ADMIN] }, async () => ({
  result: await listClans(),
}));

/**
 * `POST /api/v1/admin/clans` `{ tag, slug, look, colors?, roles }` (ADMIN only): starts following a clan
 * of the game, from now on.
 */
export const POST = apiHandler<object, unknown, true>(
  { apiName: ApiName.CLANS_ADMIN, roles: [UserRole.ADMIN] },
  async ({ request }) => {
    const input = await parseBody(request, createClanSchema);
    const clan = await createClan(input);
    return { status: 201, result: clan, messages: [{ key: MessageKey.CLAN_ADDED, params: { name: clan.name } }] };
  },
);

export const OPTIONS = preflight;
