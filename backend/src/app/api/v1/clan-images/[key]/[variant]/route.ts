import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { throwException } from '@/lib/http/api-error';
import { MessageKey } from '@/lib/http/message-key';
import { readClanPicture } from '@/modules/clans/clans.service';
import { SITE_IMAGE_VARIANT } from '@/modules/site/site-image';

/**
 * `GET /api/v1/clan-images/{key}/{variant}`: a picture of a clan (crest or mascot, WebP) or of the
 * site (logo, its PNG icons, the mascots together), public: it is shown on every page, the welcome
 * page included. A new picture gets a new key, so the response is
 * cached by the browser forever.
 */
export const GET = apiHandler<{ key: string; variant: string }>(
  { apiName: ApiName.CLAN_IMAGES },
  async ({ params }) => {
    const image = SITE_IMAGE_VARIANT.test(params.variant) ? await readClanPicture(params.key, params.variant) : null;
    if (!image) throwException(404, MessageKey.NOT_FOUND);
    return new Response(new Uint8Array(image.data), {
      headers: {
        'Content-Type': image.contentType,
        'Content-Length': String(image.data.length),
        'Cache-Control': 'public, max-age=31536000, immutable',
        // Only this site may embed the pictures.
        'Cross-Origin-Resource-Policy': 'same-origin',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  },
);
