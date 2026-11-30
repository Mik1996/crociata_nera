import { UserRole } from '@/lib/auth/user-role';
import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { parseTableQuery } from '@/lib/table/table-query';
import { ANNOUNCEMENT_DRAFTS_TABLE, listAnnouncementDrafts } from '@/modules/announcements/announcement.tables';

/**
 * `GET /api/v1/admin/announcements` (ADMIN only): the drafts of the Telegram announcements (and those
 * being published), filtered, sorted and paged; newest first by default.
 */
export const GET = apiHandler({ apiName: ApiName.ADMIN, roles: [UserRole.ADMIN] }, async ({ request }) => ({
  result: await listAnnouncementDrafts(parseTableQuery(request, ANNOUNCEMENT_DRAFTS_TABLE)),
}));

export const OPTIONS = preflight;
