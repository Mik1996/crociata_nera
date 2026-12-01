import { UserRole } from '@/lib/auth/user-role';
import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { MessageKey } from '@/lib/http/message-key';
import { parseBody, parseQuery } from '@/lib/validation/parse';
import { languageQuerySchema, warCallSchema } from '@/modules/announcements/announcements.schemas';
import { updateWarCall } from '@/modules/announcements/war-call.service';

/**
 * `PUT /api/v1/admin/announcements/{id}/war-call?lang=` (ADMIN only): changes what a war call says
 * (clan, day and time, kind of war, opponent, words), while it is a draft.
 */
export const PUT = apiHandler<{ id: string }, unknown, true>(
  { apiName: ApiName.ADMIN, roles: [UserRole.ADMIN] },
  async ({ request, params }) => {
    const { lang } = parseQuery(request, languageQuerySchema);
    const input = await parseBody(request, warCallSchema);
    return { result: await updateWarCall(params.id, input, lang), messages: [{ key: MessageKey.ANNOUNCEMENT_UPDATED }] };
  },
);

export const OPTIONS = preflight;
