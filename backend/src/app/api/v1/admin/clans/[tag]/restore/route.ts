import { UserRole } from '@/lib/auth/user-role';
import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { MessageKey } from '@/lib/http/message-key';
import { validate } from '@/lib/validation/parse';
import { clanTagPathSchema } from '@/modules/clans/clans.schemas';
import { restoreClan } from '@/modules/clans/clans.service';

/** `POST /api/v1/admin/clans/{tag}/restore` (ADMIN only): follows an archived clan again, from now on. */
export const POST = apiHandler<{ tag: string }, unknown, true>(
  { apiName: ApiName.CLANS_ADMIN, roles: [UserRole.ADMIN] },
  async ({ params }) => {
    const { tag } = validate(clanTagPathSchema, params);
    return { result: await restoreClan(tag), messages: [{ key: MessageKey.CLAN_RESTORED }] };
  },
);

export const OPTIONS = preflight;
