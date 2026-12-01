import { UserRole } from '@/lib/auth/user-role';
import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { MessageKey } from '@/lib/http/message-key';
import { parseTableQuery } from '@/lib/table/table-query';
import { parseBody, parseQuery } from '@/lib/validation/parse';
import { ANNOUNCEMENT_DRAFTS_TABLE, listAnnouncementDrafts } from '@/modules/announcements/announcement.tables';
import { createWarCallSchema, languageQuerySchema } from '@/modules/announcements/announcements.schemas';
import { createWarCall } from '@/modules/announcements/war-call.service';

/**
 * `GET /api/v1/admin/announcements` (ADMIN only): the drafts of the Telegram announcements (and those
 * being published), filtered, sorted and paged; newest first by default.
 */
export const GET = apiHandler({ apiName: ApiName.ADMIN, roles: [UserRole.ADMIN] }, async ({ request }) => ({
  result: await listAnnouncementDrafts(parseTableQuery(request, ANNOUNCEMENT_DRAFTS_TABLE)),
}));

/**
 * `POST /api/v1/admin/announcements?lang=` (ADMIN only): a new war call, written by the administrator
 * (clan, day and time, kind of war, opponent, words), as a draft; optionally with the "I'm in / I'm
 * out" buttons and a time to publish it by itself (in `lang`).
 */
export const POST = apiHandler<object, unknown, true>(
  { apiName: ApiName.ADMIN, roles: [UserRole.ADMIN] },
  async ({ request, user }) => {
    const { lang } = parseQuery(request, languageQuerySchema);
    const input = await parseBody(request, createWarCallSchema);
    return {
      status: 201,
      result: await createWarCall(input, user.id, lang),
      messages: [{ key: MessageKey.ANNOUNCEMENT_CREATED }],
    };
  },
);

export const OPTIONS = preflight;
