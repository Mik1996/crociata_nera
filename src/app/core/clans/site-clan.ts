/** Colours of a clan on the site: a preset drawn by hand, or `custom` from its own two colours. */
export type ClanLook = 'black' | 'red' | 'gold' | 'custom';

/** Poses of a clan's mascot (`stand` stands in for a missing one). */
export type MascotPose = 'stand' | 'guard' | 'heart' | 'fist' | 'oath';
export const MASCOT_POSES: readonly MascotPose[] = ['stand', 'guard', 'heart', 'fist', 'oath'];

/** A picture of a clan in its sizes, for `<img [src] [srcset]>`. */
export interface ClanPicture {
  /** The middle size: what browsers without `srcset` show. */
  src: string;
  /** Every size with its width (`… 360w, … 640w`). */
  srcset: string;
  /** Size of the largest variant, in pixels. */
  width: number;
  height: number;
}

/**
 * A clan of the alliance as the pages draw it (`GET /clans`): the main clan (`CLAN_TAG` of the
 * backend) first, then the others in their order, archived ones too (their pages stay).
 */
export interface SiteClan {
  tag: string;
  name: string;
  /** `?clan=` of the clan pages. */
  slug: string;
  look: ClanLook;
  /** The two colours of a `custom` look; `null` for the presets. */
  colors: { base: string; accent: string } | null;
  archived: boolean;
  main: boolean;
  /** Badge in the game, as last read by the backend. */
  badgeUrl: string | null;
  crest: ClanPicture | null;
  mascot: Partial<Record<MascotPose, ClanPicture>>;
}

/** A clan's mascot in a pose: the pose's picture, else the standing one; `null` without a mascot. */
export function mascotPicture(clan: SiteClan | null | undefined, pose: MascotPose): ClanPicture | null {
  return clan?.mascot[pose] ?? clan?.mascot.stand ?? null;
}

/** A picture of `GET /clans` (`images.<slot>`): its key and the size of its largest variant. */
export interface ClanImageKey {
  key: string;
  width: number;
  height: number;
}

/** Sizes of the variants: longest side of a crest, width of a mascot (as the backend writes them). */
const CREST_SIDES = [128, 256, 512];
const MASCOT_WIDTHS = [360, 640, 1024];

/** The sizes of a picture of a clan, from its key (`url(variant)` gives the address of a variant). */
export function clanPicture(
  image: ClanImageKey | null | undefined,
  kind: 'crest' | 'mascot',
  url: (variant: string) => string,
): ClanPicture | null {
  if (!image) return null;
  const sizes = kind === 'crest' ? CREST_SIDES : MASCOT_WIDTHS;
  const longest = Math.max(image.width, image.height);
  // Width of each variant (never enlarged: a small picture keeps its size).
  const width = (size: number) =>
    kind === 'crest'
      ? Math.round(image.width * Math.min(1, size / longest))
      : Math.min(size, image.width);
  return {
    src: url(String(sizes[1])),
    srcset: sizes.map((size) => `${url(String(size))} ${width(size)}w`).join(', '),
    width: image.width,
    height: image.height,
  };
}
