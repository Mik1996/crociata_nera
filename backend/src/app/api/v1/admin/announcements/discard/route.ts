import { UserRole } from '@/lib/auth/user-role';
import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { MessageKey } from '@/lib/http/message-key';
import { parseBody } from '@/lib/validation/parse';
import { discardAnnouncementsSchema } from '@/modules/announcements/announcements.schemas';
import { discardAnnouncements } from '@/modules/announcements/announcements.service';

/**
 * `POST /api/v1/admin/announcements/discard` `{ ids }` (ADMIN only): drops several drafts at once; the
 * ids no longer drafts are left out. Answers the ids discarded.
 */
export const POST = apiHandler<Record<string, never>, unknown, true>(
  { apiName: ApiName.ADMIN, roles: [UserRole.ADMIN] },
  async ({ request, user }) => {
    const { ids } = await parseBody(request, discardAnnouncementsSchema);
    const discarded = await discardAnnouncements(ids, user.id);
    return {
      result: { discarded },
      messages: [{ key: MessageKey.ANNOUNCEMENTS_DISCARDED, params: { n: discarded.length } }],
    };
  },
);

export const OPTIONS = preflight;
