import { UserRole } from '@/lib/auth/user-role';
import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { MessageKey } from '@/lib/http/message-key';
import { parseBody } from '@/lib/validation/parse';
import { reorderClansSchema } from '@/modules/clans/clans.schemas';
import { reorderClans } from '@/modules/clans/clans.service';

/** `PUT /api/v1/admin/clans/order` `{ tags }` (ADMIN only): the order of every clan but the main one. */
export const PUT = apiHandler<object, unknown, true>(
  { apiName: ApiName.CLANS_ADMIN, roles: [UserRole.ADMIN] },
  async ({ request }) => {
    const { tags } = await parseBody(request, reorderClansSchema);
    return { result: await reorderClans(tags), messages: [{ key: MessageKey.CLANS_REORDERED }] };
  },
);

export const OPTIONS = preflight;
