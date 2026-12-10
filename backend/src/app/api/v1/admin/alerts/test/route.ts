import { UserRole } from '@/lib/auth/user-role';
import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { MessageKey } from '@/lib/http/message-key';
import { sendTestAlert } from '@/modules/alerts/alert-test.service';

/** `POST /api/v1/admin/alerts/test` (ADMIN only): sends a test message to the alerts chat. */
export const POST = apiHandler({ apiName: ApiName.ADMIN, roles: [UserRole.ADMIN] }, async () => {
  await sendTestAlert();
  return { result: null, messages: [{ key: MessageKey.ALERT_TEST_SENT }] };
});

export const OPTIONS = preflight;
