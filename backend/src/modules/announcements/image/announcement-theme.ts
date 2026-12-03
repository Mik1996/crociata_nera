/**
 * Colours of the announcement pictures: the "iron" look of the PDFs. Copied from the `--cn-pdf-*`
 * tokens of `src/styles/_color-palette.scss` (the frontend's single source of colours, which the
 * backend does not read at run time, as it is not in its image): {@link PALETTE_TOKENS} names the
 * token of each, and a test fails when the two drift apart.
 */
export const IRON_THEME = {
  /** `--cn-pdf-iron-bg`: page. */
  background: '#0d0a0b',
  /** `--cn-pdf-iron-plate`: panels. */
  plate: '#1b1718',
  /** `--cn-pdf-iron-stripe`: lighter side of the brushed plate. */
  stripe: '#241e1f',
  /** `--cn-pdf-iron-tile`: tiles of the figures. */
  tile: '#2a2425',
  /** `--cn-pdf-iron-edge`: outlines of panels and tiles. */
  edge: '#4a3a22',
  /** `--cn-pdf-iron-line`: lines between rows. */
  line: '#342b2c',
  /** `--cn-pdf-iron-text`: body text. */
  text: '#f2ead8',
  /** `--cn-pdf-iron-muted`: labels, notes. */
  muted: '#b9aa9a',
  /** `--cn-pdf-iron-ember`: glow at the foot of the page, thin rule under the header. */
  ember: '#ff6e1e',
  /** `--cn-pdf-iron-crimson`: vignette. */
  crimson: '#6a1216',
  /** `--cn-pdf-gold`: frame, studs, rules. */
  gold: '#d9a93f',
  /** `--cn-pdf-gold-text`: titles and values. */
  goldText: '#f0c96a',
  /** `--cn-pdf-danger`: values that need attention. */
  danger: '#ff7a6b',
  /** `--cn-pdf-reserve`: good news (victories). */
  good: '#4ed97a',
  /** Electro leagues (promotions): `--cn-pdf-starter` and its lighter and darker shades. */
  electro: '#4fa8ff',
  electroLight: '#c4e6ff',
  electroDeep: '#0b2747',
  /** Legend leagues (promotions): fire orange and its lighter and darker shades. */
  legend: '#ff8a1e',
  legendLight: '#ffd27a',
  legendDeep: '#5a1d04',
  /** Division tag of the Legend league badges (as the game draws it): box, its edge, the numerals. */
  divisionBox: '#151413',
  divisionEdge: '#5c5853',
  divisionNumeral: '#f8efc2',
} as const;

/** Colours of the banner of a war call, in the colour of the clan's mascot. */
export interface WarCallBanner {
  /** Gradient of the cloth, top to bottom. */
  top: string;
  bottom: string;
  /** Small labels ("Search starts"), the day and month, the big figures, the note under the time. */
  label: string;
  text: string;
  value: string;
  muted: string;
  /** Outline of the banner and its inner line. */
  trim: string;
  /** Vignette of the page around the mascot. */
  vignette: string;
}

/**
 * The banners of the war calls, by the mascot of the clan: black (Crociata Nera), red (Rossa),
 * gold (d'Oro, dark words on the gold cloth). Colours of the pictures only: no palette token.
 */
export const WAR_CALL_BANNERS: Readonly<Record<'black' | 'red' | 'gold', WarCallBanner>> = {
  black: {
    top: '#2e292a',
    bottom: '#0b0909',
    label: IRON_THEME.gold,
    text: IRON_THEME.text,
    value: IRON_THEME.goldText,
    muted: IRON_THEME.muted,
    trim: IRON_THEME.gold,
    vignette: IRON_THEME.crimson,
  },
  red: {
    top: '#9a1b22',
    bottom: '#2a0709',
    label: IRON_THEME.goldText,
    text: IRON_THEME.text,
    value: IRON_THEME.goldText,
    muted: '#e0c3b0',
    trim: IRON_THEME.gold,
    vignette: '#7a1419',
  },
  gold: {
    top: '#f0c96a',
    bottom: '#a8781f',
    label: '#4a2f08',
    text: '#21160a',
    value: '#21160a',
    muted: '#4a3412',
    trim: '#fff0c2',
    vignette: '#6b4a12',
  },
};

/** `#rrggbb` mixed with another colour: `amount` 0 keeps it, 1 gives the other. */
function mix(color: string, other: string, amount: number): string {
  const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const a = channels(color);
  const b = channels(other);
  return `#${a.map((v, i) => Math.round(v + (b[i]! - v) * amount).toString(16).padStart(2, '0')).join('')}`;
}

/** Relative luminance of `#rrggbb` (0 black, 1 white). */
function luminance(color: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(color.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/**
 * The banner of a clan's war calls: a preset's, or one worked out from the two colours of a
 * `custom` look (cloth of the clan's colour, trim of its accent, dark words on a light cloth).
 */
export function warCallBanner(look: string, colors: { base: string; accent: string } | null): WarCallBanner {
  if (look === 'red' || look === 'gold' || look === 'black') return WAR_CALL_BANNERS[look];
  if (!colors) return WAR_CALL_BANNERS.black;
  const light = luminance(colors.base) > 0.4;
  const ink = light ? mix(colors.base, '#000000', 0.85) : IRON_THEME.text;
  return {
    top: mix(colors.base, '#ffffff', 0.08),
    bottom: mix(colors.base, '#000000', 0.7),
    label: light ? ink : colors.accent,
    text: ink,
    value: light ? ink : mix(colors.accent, '#ffffff', 0.25),
    muted: light ? mix(colors.base, '#000000', 0.65) : IRON_THEME.muted,
    trim: colors.accent,
    vignette: mix(colors.base, '#000000', 0.45),
  };
}

/**
 * Token of `src/styles/_color-palette.scss` each colour is copied from (`test/announcement-theme.test.ts`
 * compares them). Colours of the pictures only (league shades, division tags) have none.
 */
export const PALETTE_TOKENS: Partial<Record<keyof typeof IRON_THEME, string>> = {
  background: '--cn-pdf-iron-bg',
  plate: '--cn-pdf-iron-plate',
  stripe: '--cn-pdf-iron-stripe',
  tile: '--cn-pdf-iron-tile',
  edge: '--cn-pdf-iron-edge',
  line: '--cn-pdf-iron-line',
  text: '--cn-pdf-iron-text',
  muted: '--cn-pdf-iron-muted',
  ember: '--cn-pdf-iron-ember',
  crimson: '--cn-pdf-iron-crimson',
  gold: '--cn-pdf-gold',
  goldText: '--cn-pdf-gold-text',
  danger: '--cn-pdf-danger',
  good: '--cn-pdf-reserve',
  electro: '--cn-pdf-starter',
};
