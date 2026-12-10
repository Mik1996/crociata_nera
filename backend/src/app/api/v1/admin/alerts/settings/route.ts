import { UserRole } from '@/lib/auth/user-role';
import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { MessageKey } from '@/lib/http/message-key';
import { parseBody } from '@/lib/validation/parse';
import { alertSettings, updateAlertSettings } from '@/modules/alerts/alert-settings.service';
import { updateAlertSettingsSchema } from '@/modules/alerts/alerts.schemas';

/** `GET /api/v1/admin/alerts/settings` (ADMIN only): which live alerts go out, for which clan, in which language. */
export const GET = apiHandler({ apiName: ApiName.ADMIN, roles: [UserRole.ADMIN] }, async () => ({
  result: await alertSettings(),
}));

/**
 * `PUT /api/v1/admin/alerts/settings` `{ language?, warReminderHours?, raidReminderHours?, switches? }` (ADMIN
 * only): changes the settings of the live alerts.
 */
export const PUT = apiHandler({ apiName: ApiName.ADMIN, roles: [UserRole.ADMIN] }, async ({ request }) => {
  const changes = await parseBody(request, updateAlertSettingsSchema);
  return { result: await updateAlertSettings(changes), messages: [{ key: MessageKey.ALERT_SETTINGS_UPDATED }] };
});

export const OPTIONS = preflight;
