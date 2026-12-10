import { UserRole } from '@/lib/auth/user-role';
import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { MessageKey } from '@/lib/http/message-key';
import { parseBody } from '@/lib/validation/parse';
import { sendAlertSamples } from '@/modules/alerts/alert-samples.service';
import { alertSamplesSchema } from '@/modules/alerts/alerts.schemas';

/**
 * `POST /api/v1/admin/alerts/samples` `{ clanTag? }` (ADMIN only, development only: 404 in production):
 * sends a sample of every kind of live alert to the alerts chat.
 */
export const POST = apiHandler({ apiName: ApiName.ADMIN, roles: [UserRole.ADMIN] }, async ({ request }) => {
  const { clanTag } = await parseBody(request, alertSamplesSchema);
  const count = await sendAlertSamples(clanTag);
  return { result: { count }, messages: [{ key: MessageKey.ALERT_SAMPLES_SENT, params: { count } }] };
});

export const OPTIONS = preflight;
