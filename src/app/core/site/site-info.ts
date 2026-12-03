import { ClanImageKey, ClanPicture } from '../clans/site-clan';
import { SiteTexts } from './site-texts';

/** The logo of the build (`public/images/`): until the identity arrives, or when the site has none. */
export const BUILD_LOGO_URL = 'images/clan-crest-black.webp';

/** The mascots together of the build (`public/images/crusader/`): when the site has no picture of its own. */
export const BUILD_GROUP: ClanPicture = {
  src: 'images/crusader/crusader-trio-800.webp',
  srcset: [480, 800, 1200].map((w) => `images/crusader/crusader-trio-${w}.webp ${w}w`).join(', '),
  width: 1200,
  height: 1023,
};

/** The logo of the site in its sizes, with the icons the browsers show (PNG). */
export interface SiteLogo extends ClanPicture {
  /** Icon of the browser tab, 32 px. */
  favicon: string;
  /** Icon of the iOS home screen, 180 px, opaque. */
  appleTouch: string;
}

/** The identity of the site (`GET /site`): its names, address and pictures. */
export interface SiteInfo {
  name: string;
  /** Short name: installed app, narrow headers. */
  shortName: string;
  /** Host of the site's address, as printed on documents and share cards. */
  domain: string;
  logo: SiteLogo | null;
  /** The mascots together (welcome page). */
  group: ClanPicture | null;
  /** Texts rewritten by the administrators, laid over the translation files. */
  texts: SiteTexts;
}

/** `GET /site` as the backend gives it. */
export interface BackendSite {
  name: string;
  shortName: string;
  domain: string;
  images: Record<'logo' | 'group', ClanImageKey | null>;
  texts?: SiteTexts;
}

/** Sizes of the variants, as the backend writes them: longest side of the logo, width of the group. */
const LOGO_SIDES = [128, 256, 512];
const GROUP_WIDTHS = [480, 800, 1200];

/** The identity of the site from `GET /site`; `url(key, variant)` gives the address of a picture. */
export function siteInfo(site: BackendSite, url: (key: string, variant: string) => string): SiteInfo {
  const { logo, group } = site.images;
  return {
    name: site.name,
    shortName: site.shortName,
    domain: site.domain,
    logo: logo
      ? {
          ...sizes(logo, LOGO_SIDES, true, (v) => url(logo.key, v)),
          favicon: url(logo.key, 'png-32'),
          appleTouch: url(logo.key, 'png-180'),
        }
      : null,
    group: group ? sizes(group, GROUP_WIDTHS, false, (v) => url(group.key, v)) : null,
    texts: site.texts ?? {},
  };
}

function sizes(
  image: ClanImageKey,
  steps: number[],
  longestSide: boolean,
  url: (variant: string) => string,
): ClanPicture {
  const longest = Math.max(image.width, image.height);
  // Width of each variant (never enlarged: a small picture keeps its size).
  const width = (size: number) =>
    longestSide
      ? Math.round(image.width * Math.min(1, size / longest))
      : Math.min(size, image.width);
  return {
    src: url(String(steps[1])),
    srcset: steps.map((size) => `${url(String(size))} ${width(size)}w`).join(', '),
    width: image.width,
    height: image.height,
  };
}
