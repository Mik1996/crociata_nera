import { clanCastleCapacity } from './clan-castle';
import { TRANSLATIONS } from '../../testing/i18n';
import { UNIT_ICONS } from './game-assets';
import { isSquad, leagueTierImage, townHallImage, unitNameKey } from './units';

describe('townHallImage', () => {
  it('returns the picture of each known level', () => {
    expect(townHallImage(1)).toBe('game/town-halls/th-1.webp');
    expect(townHallImage(18)).toBe('game/town-halls/th-18.webp');
    expect(townHallImage(19)).toBe('game/town-halls/th-19.webp');
  });

  it('falls back to the highest picture for a town hall newer than the assets', () => {
    expect(townHallImage(20)).toBe('game/town-halls/th-19.webp');
  });

  it('falls back to the lowest picture below level 1', () => {
    expect(townHallImage(0)).toBe('game/town-halls/th-1.webp');
  });
});

describe('clanCastleCapacity', () => {
  it('has no castle before TH3', () => {
    expect(clanCastleCapacity(2)).toBe(0);
  });

  it('holds 60 spaces at TH19', () => {
    expect(clanCastleCapacity(19)).toBe(60);
  });

  it('uses the highest known capacity for town halls not in the table yet', () => {
    expect(clanCastleCapacity(20)).toBe(60);
  });
});

describe('isSquad', () => {
  it('recognises the known squads and future ones by the " Squad" suffix', () => {
    expect(isSquad('Barch Squad')).toBe(true);
    expect(isSquad('P.E.K.K.A Titan Squad')).toBe(true);
    expect(isSquad('Some Future Squad')).toBe(true);
    expect(isSquad('Barbarian')).toBe(false);
  });
});

describe('leagueTierImage', () => {
  it('points to the local badge of a known league tier, null otherwise', () => {
    expect(leagueTierImage(105000000)).toBe('game/league-tiers/105000000.webp');
    expect(leagueTierImage(105000036)).toBe('game/league-tiers/105000036.webp');
    expect(leagueTierImage(105000037)).toBeNull();
    expect(leagueTierImage(29000022)).toBeNull();
    expect(leagueTierImage(null)).toBeNull();
  });
});

describe('unitNameKey', () => {
  it('keeps only lowercase letters and digits of the English name', () => {
    expect(unitNameKey('Barbarian King')).toBe('unit.barbarianking');
    expect(unitNameKey('P.E.K.K.A Titan Squad')).toBe('unit.pekkatitansquad');
    expect(unitNameKey('L.A.S.S.I')).toBe('unit.lassi');
  });

  it('has a translation for every unit with an icon, in every language', () => {
    const files = Object.values(TRANSLATIONS) as unknown as { unit: object }[];
    const names = Object.keys(UNIT_ICONS).map((key) => key.split('|')[1]);
    for (const name of names) {
      const key = unitNameKey(name).slice('unit.'.length);
      for (const file of files) expect(file.unit, name).toHaveProperty([key]);
    }
  });
});
