import { ClanRole } from './clan.model';

export type Village = 'home' | 'builderBase' | 'clanCapital';

/** Hero, troop, spell, siege machine, pet or hero equipment with its level. */
export interface PlayerUnit {
  name: string;
  village: Village;
  level: number;
  maxLevel: number;
  /** Icon from the game assets, when available. */
  icon?: string;
}

export interface PlayerHero extends PlayerUnit {
  /** Equipment currently assigned to the hero. */
  equipment: PlayerUnit[];
}

/** Named item with an official icon (league, league tier, label). */
export interface IconItem {
  name: string;
  icon?: string;
}

export interface PlayerAchievement {
  name: string;
  /** 0–3 stars. */
  stars: number;
  value: number;
  target: number;
  info: string;
  completionInfo?: string;
  village: Village;
}

/** A Legend League season of the player: `id` is its month (`2026-05`). */
export interface LegendSeason {
  id?: string;
  rank?: number;
  trophies: number;
}

/** Full profile of a player (`GET /players/{tag}`), grouped for display. */
export interface PlayerProfile {
  tag: string;
  name: string;
  role?: ClanRole;
  expLevel: number;
  townHall: number;
  townHallImage?: string;
  townHallWeapon?: number;
  trophies: number;
  /** Highest trophies ever reached in the home village. */
  bestTrophies: number;
  league?: IconItem;
  leagueTier?: IconItem;
  legendTrophies?: number;
  /** Rank in the current Legend League season, if any. */
  legendRank?: number;
  legendBestSeason?: LegendSeason;
  legendPreviousSeason?: LegendSeason;
  warStars: number;
  warPreference?: 'in' | 'out';
  attackWins: number;
  defenseWins: number;
  donations: number;
  donationsReceived: number;
  capitalContributions: number;
  builderHall?: number;
  builderBaseTrophies?: number;
  bestBuilderBaseTrophies?: number;
  builderBaseLeague?: string;
  clan?: { tag: string; name: string; level: number; badgeUrl?: string };
  labels: IconItem[];
  heroes: PlayerHero[];
  /** Home village troops (no super troops, squads, siege machines or pets). */
  troops: PlayerUnit[];
  superTroops: (PlayerUnit & { active: boolean })[];
  squads: PlayerUnit[];
  siegeMachines: PlayerUnit[];
  pets: PlayerUnit[];
  spells: PlayerUnit[];
  heroEquipment: PlayerUnit[];
  builderBaseHeroes: PlayerUnit[];
  builderBaseTroops: PlayerUnit[];
  achievements: PlayerAchievement[];
}
