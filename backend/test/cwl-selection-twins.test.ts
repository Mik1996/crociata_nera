import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CLAN_ROLES,
  DEFAULT_RESERVES,
  DEFAULT_RULES,
  GRADED_BONUS_COMMENDATIONS,
  LEAGUE_BANDS,
  LINEUP_STARTERS,
  MAX_LINEUP_PLAYERS,
  MAX_TOWN_HALL_LEVEL,
  maxPointsByPart,
  OVERFLOW_PRIORITIES,
  SelectionRules,
  SINGLE_BONUS_COMMENDATIONS,
} from '@/modules/cwl/cwl-selection.config';
import { RULE_LIMITS } from '@/modules/cwl/cwl-selection.schemas';

/**
 * The browser's copy of the rules (`src/app/core/utils/cwl-selection-rules.ts`) shows the form and
 * the total of 100: it must stay equal to the backend's, which scores the players.
 */
// Loaded by path: the frontend is type-checked by its own project, not the backend's.
const BROWSER_RULES = path.join(process.cwd(), '..', 'src', 'app', 'core', 'utils', 'cwl-selection-rules.ts');
const browser = (await import(BROWSER_RULES)) as typeof import('@/modules/cwl/cwl-selection.config') & {
  DEFAULT_CWL_RULES: SelectionRules;
  API_ROLES: readonly string[];
  GRADED_BONUS_TYPES: readonly string[];
  SINGLE_BONUS_TYPES: readonly string[];
  RULE_LIMITS: typeof RULE_LIMITS;
  LEAGUE_BANDS: readonly { band: string; id: number | null }[];
};

describe('CWL selection rules twins', () => {
  it('have the same original rules, lists and limits', () => {
    expect(browser.DEFAULT_CWL_RULES).toEqual(DEFAULT_RULES);
    expect(browser.MAX_TOWN_HALL_LEVEL).toBe(MAX_TOWN_HALL_LEVEL);
    expect(browser.OVERFLOW_PRIORITIES).toEqual(OVERFLOW_PRIORITIES);
    expect(browser.API_ROLES).toEqual(CLAN_ROLES);
    expect(browser.GRADED_BONUS_TYPES).toEqual(GRADED_BONUS_COMMENDATIONS);
    expect(browser.SINGLE_BONUS_TYPES).toEqual(SINGLE_BONUS_COMMENDATIONS);
    expect(browser.RULE_LIMITS).toEqual(RULE_LIMITS);
    expect(browser.LINEUP_STARTERS).toEqual(LINEUP_STARTERS);
    expect(browser.MAX_LINEUP_PLAYERS).toBe(MAX_LINEUP_PLAYERS);
    expect(browser.DEFAULT_RESERVES).toEqual(DEFAULT_RESERVES);
    for (const starters of LINEUP_STARTERS) expect(browser.maxReserves(starters)).toBe(MAX_LINEUP_PLAYERS - starters);
    expect(Object.fromEntries(browser.LEAGUE_BANDS.map(({ band, id }) => [band, id]))).toEqual(LEAGUE_BANDS);
    expect(browser.LEAGUE_BANDS.map(({ band }) => band)).toEqual(Object.keys(LEAGUE_BANDS));
  });

  it('count the most points of each part alike', () => {
    const single = { ...DEFAULT_RULES, eligibility: { ...DEFAULT_RULES.eligibility, townHalls: [19] } };
    const withMedals = {
      ...DEFAULT_RULES,
      commendations: {
        ...DEFAULT_RULES.commendations,
        perfect: { bronze: 1, silver: 2, gold: 3, maxCount: 2 },
        perfectWar: { points: 4, maxCount: 3 },
      },
      league: { ...DEFAULT_RULES.league, lower: -5 },
    };
    for (const rules of [DEFAULT_RULES, single, withMedals]) {
      expect(browser.maxPointsByPart(rules)).toEqual(maxPointsByPart(rules));
    }
  });
});
