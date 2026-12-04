import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { siteManifest } from '@/modules/site/site.service';

/**
 * `GET /api/v1/site/manifest` (public; the `<link rel="manifest">` of `src/index.html`):
 * the Web App Manifest of the site, with its name and the icons drawn from its logo.
 */
export const GET = apiHandler({ apiName: ApiName.SITE_READ }, async () =>
  Response.json(await siteManifest(), {
    headers: {
      'Content-Type': 'application/manifest+json',
      // Browsers read it again now and then: a change of name or logo reaches the installed apps.
      'Cache-Control': 'public, max-age=3600',
    },
  }),
);
