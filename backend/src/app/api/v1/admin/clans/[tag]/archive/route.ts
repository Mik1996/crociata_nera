import { UserRole } from '@/lib/auth/user-role';
import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { MessageKey } from '@/lib/http/message-key';
import { validate } from '@/lib/validation/parse';
import { clanTagPathSchema } from '@/modules/clans/clans.schemas';
import { archiveClan } from '@/modules/clans/clans.service';

/** `POST /api/v1/admin/clans/{tag}/archive` (ADMIN only): stops following a clan (its data stay); never the main one. */
export const POST = apiHandler<{ tag: string }, unknown, true>(
  { apiName: ApiName.CLANS_ADMIN, roles: [UserRole.ADMIN] },
  async ({ params }) => {
    const { tag } = validate(clanTagPathSchema, params);
    return { result: await archiveClan(tag), messages: [{ key: MessageKey.CLAN_ARCHIVED }] };
  },
);

export const OPTIONS = preflight;
