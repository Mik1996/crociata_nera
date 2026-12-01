import { UserRole } from '@/lib/auth/user-role';
import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { MessageKey } from '@/lib/http/message-key';
import { parseBody, parseQuery } from '@/lib/validation/parse';
import { scheduleAnnouncement } from '@/modules/announcements/announcement-schedule.service';
import { languageQuerySchema, scheduleAnnouncementSchema } from '@/modules/announcements/announcements.schemas';

/**
 * `PUT /api/v1/admin/announcements/{id}/schedule?lang=` `{ at }` (ADMIN only): a draft publishes by
 * itself at `at`, in `lang`; `at: null` takes it off the schedule (published by hand only).
 */
export const PUT = apiHandler<{ id: string }, unknown, true>(
  { apiName: ApiName.ADMIN, roles: [UserRole.ADMIN] },
  async ({ request, params, user }) => {
    const { lang } = parseQuery(request, languageQuerySchema);
    const { at } = await parseBody(request, scheduleAnnouncementSchema);
    return {
      result: await scheduleAnnouncement(params.id, at, user.id, lang),
      messages: [{ key: at ? MessageKey.ANNOUNCEMENT_SCHEDULED : MessageKey.ANNOUNCEMENT_UNSCHEDULED }],
    };
  },
);

export const OPTIONS = preflight;
