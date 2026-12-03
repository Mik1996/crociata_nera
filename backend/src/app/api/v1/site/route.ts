import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { getSiteIdentity } from '@/modules/site/site.service';

/**
 * `GET /api/v1/site` (public): the identity of the site (name, short name, domain, logo and the
 * picture of the mascots together), read by every page at the start.
 */
export const GET = apiHandler({ apiName: ApiName.SITE_READ }, async () => ({ result: await getSiteIdentity() }));

export const OPTIONS = preflight;
