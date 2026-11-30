import { UserRole } from '@/lib/auth/user-role';
import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { parseTableQuery } from '@/lib/table/table-query';
import { ANNOUNCEMENT_HISTORY_TABLE, listAnnouncementHistory } from '@/modules/announcements/announcement.tables';

/**
 * `GET /api/v1/admin/announcements/history` (ADMIN only): the announcements published or discarded,
 * filtered, sorted and paged (most recent first by default).
 */
export const GET = apiHandler({ apiName: ApiName.ADMIN, roles: [UserRole.ADMIN] }, async ({ request }) => ({
  result: await listAnnouncementHistory(parseTableQuery(request, ANNOUNCEMENT_HISTORY_TABLE)),
}));

export const OPTIONS = preflight;
