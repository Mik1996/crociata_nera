import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { assertDocsAccess } from '@/openapi/docs-access';
import { openApiDocument } from '@/openapi/document';
import { connectToDatabase } from '@/lib/db/mongoose';
import { getSiteIdentity } from '@/modules/site/site.service';

/**
 * `GET /api/v1/openapi.json`: the OpenAPI 3.1 document of the API (generated from `src/openapi`).
 * Public in development; in production for administrators only (see `assertDocsAccess`), so the
 * structure of the API is not published.
 */
export const GET = apiHandler({ apiName: ApiName.API_DOCS, database: false }, async ({ request, user }) => {
  await assertDocsAccess(request, user);
  const document = openApiDocument() as { info: Record<string, unknown> };
  const titled = { ...document, info: { ...document.info, title: `${await siteName()} API` } };
  return new Response(JSON.stringify(titled), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
});

/** The name of the site, for the title; the document is still served without the database. */
async function siteName(): Promise<string> {
  try {
    await connectToDatabase();
    return (await getSiteIdentity()).name;
  } catch {
    return 'Clan site';
  }
}

export const OPTIONS = preflight;
