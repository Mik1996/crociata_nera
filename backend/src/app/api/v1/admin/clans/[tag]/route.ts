import { UserRole } from '@/lib/auth/user-role';
import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { MessageKey } from '@/lib/http/message-key';
import { parseBody, validate } from '@/lib/validation/parse';
import { clanTagPathSchema, updateClanSchema } from '@/modules/clans/clans.schemas';
import { updateClan } from '@/modules/clans/clans.service';

/** `PATCH /api/v1/admin/clans/{tag}` `{ slug?, look?, colors?, roles? }` (ADMIN only): changes a clan. */
export const PATCH = apiHandler<{ tag: string }, unknown, true>(
  { apiName: ApiName.CLANS_ADMIN, roles: [UserRole.ADMIN] },
  async ({ request, params }) => {
    const { tag } = validate(clanTagPathSchema, params);
    const input = await parseBody(request, updateClanSchema);
    return { result: await updateClan(tag, input), messages: [{ key: MessageKey.CLAN_UPDATED }] };
  },
);

export const OPTIONS = preflight;
