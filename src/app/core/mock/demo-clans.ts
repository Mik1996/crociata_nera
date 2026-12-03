import { ClanPicture, MascotPose, SiteClan } from '../clans/site-clan';
import { BUILD_GROUP, BUILD_LOGO_URL, SiteInfo } from '../site/site-info';
import DEMO_TEXTS from './demo-texts.json';

/** A picture of the demo in `public/images/` (crests: one size; mascots: 360, 640, 1024 wide). */
function demoCrest(file: string): ClanPicture {
  return { src: file, srcset: `${file} 512w`, width: 512, height: 512 };
}

function demoMascot(name: string): ClanPicture {
  const file = (width: number) => `images/crusader/crusader-${name}-${width}.webp`;
  return {
    src: file(640),
    srcset: [360, 640, 1024].map((w) => `${file(w)} ${w}w`).join(', '),
    width: 1024,
    height: 1536,
  };
}

const BLACK_POSES: MascotPose[] = ['stand', 'guard', 'heart', 'fist', 'oath'];

/** An allied clan of the demo (Crociata Nera is the main clan, `AppConfig.clanTag`). */
export interface DemoAlliedClan {
  tag: string;
  name: string;
  look: 'red' | 'gold';
}

/** Allied clans of the demo, in display order: the second CWL, then the parallel wars during the CWL. */
export const DEMO_ALLIED_CLANS: readonly DemoAlliedClan[] = [
  { tag: '#2JU8RPR2G', name: 'Crociata Rossa', look: 'red' },
  { tag: '#2RRYUGQYJ', name: "Crociata d'Oro", look: 'gold' },
];

/** Names of the clans of the demo by tag, the main one first. */
export function demoClanNames(main: { tag: string; name: string }): Map<string, string> {
  return new Map([[main.tag, main.name], ...DEMO_ALLIED_CLANS.map((c) => [c.tag, c.name] as [string, string])]);
}

/**
 * The clans of the demo (`npm run start:mock`, end-to-end tests): Crociata Nera (the main clan,
 * `AppConfig.clanTag`), Crociata Rossa and Crociata d'Oro, with their crowned helmets and
 * Crusaders, in display order.
 */
export function demoClans(main: { tag: string; name: string }): SiteClan[] {
  return [
    {
      tag: main.tag,
      name: main.name,
      slug: 'black',
      look: 'black',
      colors: null,
      archived: false,
      main: true,
      badgeUrl: null,
      crest: demoCrest('images/clan-crest-black.webp'),
      mascot: Object.fromEntries(BLACK_POSES.map((pose) => [pose, demoMascot(pose)])),
    },
    ...DEMO_ALLIED_CLANS.map(
      (allied): SiteClan => ({
        tag: allied.tag,
        name: allied.name,
        slug: allied.look,
        look: allied.look,
        colors: null,
        archived: false,
        main: false,
        badgeUrl: null,
        crest: demoCrest(`images/clan-crest-${allied.look}.webp`),
        mascot: { stand: demoMascot(`${allied.look}-stand`) },
      }),
    ),
  ];
}

/**
 * The identity of the demo's site: named after its main clan, with the crowned helmet (and the
 * icons drawn from it, `public/icons/`), the three Crusaders together and the words of Crociata Nera
 * (`demo-texts.json`, the same the backend imported for it).
 */
export function demoSite(name: string): SiteInfo {
  return {
    name,
    shortName: name,
    domain: 'crociatanera.it',
    logo: {
      ...demoCrest(BUILD_LOGO_URL),
      favicon: 'icons/favicon-32.png',
      appleTouch: 'icons/apple-touch-icon.png',
    },
    group: BUILD_GROUP,
    texts: DEMO_TEXTS,
  };
}
