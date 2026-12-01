import { UserRole } from '@/lib/auth/user-role';
import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { MessageKey } from '@/lib/http/message-key';
import { parseBody, parseQuery } from '@/lib/validation/parse';
import { languageQuerySchema, rsvpButtonsSchema } from '@/modules/announcements/announcements.schemas';
import { setRsvpButtons } from '@/modules/announcements/war-call.service';

/**
 * `PUT /api/v1/admin/announcements/{id}/rsvp?lang=` `{ enabled }` (ADMIN only): puts the "I'm in /
 * I'm out" buttons on a war call or takes them off; a published one has its post changed at once.
 */
export const PUT = apiHandler<{ id: string }, unknown, true>(
  { apiName: ApiName.ADMIN, roles: [UserRole.ADMIN] },
  async ({ request, params }) => {
    const { lang } = parseQuery(request, languageQuerySchema);
    const { enabled } = await parseBody(request, rsvpButtonsSchema);
    return {
      result: await setRsvpButtons(params.id, enabled, lang),
      messages: [{ key: enabled ? MessageKey.RSVP_BUTTONS_ADDED : MessageKey.RSVP_BUTTONS_REMOVED }],
    };
  },
);

export const OPTIONS = preflight;
