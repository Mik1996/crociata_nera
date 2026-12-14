import { CwlSelectionRules } from '../../../core/backend/backend-api.types';
import { DEFAULT_CWL_RULES } from '../../../core/utils/cwl-selection-rules';
import {
  describeChange,
  lineupSummary,
  pathLabel,
  rulesExplanation,
  townHallList,
} from './rules-text';

/** Writes the key and its parameters, so the tests read what each paragraph says. */
const t = (key: string, params?: Record<string, unknown>) =>
  params ? `${key}${JSON.stringify(params)}` : key;

const rulesWith = (change: (rules: CwlSelectionRules) => void): CwlSelectionRules => {
  const rules = structuredClone(DEFAULT_CWL_RULES);
  change(rules);
  return rules;
};

describe('rules texts', () => {
  it('writes the town halls as ranges, highest first', () => {
    expect(townHallList([19, 18])).toBe('TH 19–18');
    expect(townHallList([15, 17, 19, 18])).toBe('TH 19–17, 15');
    expect(townHallList([12])).toBe('TH 12');
    expect(townHallList([])).toBe('—');
  });

  const LINEUP = { starters: 15, reserves: 3 };
  const explain = (rules: CwlSelectionRules) => rulesExplanation(rules, LINEUP, t);
  const section = (rules: CwlSelectionRules, key: string) =>
    explain(rules).find((s) => s.title.includes(`cwlSelection.rules.${key}.title`));

  it('explains the original rules part by part, each with its list', () => {
    expect(explain(DEFAULT_CWL_RULES).map((s) => s.title)).toEqual([
      'cwlSelection.rules.eligibility.title',
      'cwlSelection.rules.upTo{"title":"cwlSelection.rules.cwl.title","n":25}',
      'cwlSelection.rules.upTo{"title":"cwlSelection.rules.war.title","n":40}',
      'cwlSelection.rules.attackQuality.title',
      'cwlSelection.rules.upTo{"title":"cwlSelection.rules.heroes.title","n":20}',
      'cwlSelection.rules.townHall.title',
      'cwlSelection.rules.upTo{"title":"cwlSelection.rules.league.title","n":5}',
      'cwlSelection.rules.penalties.title',
      'cwlSelection.rules.exclusions.title',
      'cwlSelection.rules.order.title',
      'cwlSelection.rules.lineup.title',
    ]);
    expect(section(DEFAULT_CWL_RULES, 'eligibility')!.items).toEqual([
      'cwlSelection.rules.eligibility.townHall{"townHalls":"TH 19–18"}',
      'cwlSelection.rules.eligibility.notExcluded',
    ]);
    expect(section(DEFAULT_CWL_RULES, 'cwl')!.items).toHaveLength(6);
    expect(section(DEFAULT_CWL_RULES, 'lineup')!.text).toBe(
      'cwlSelection.rules.lineup.text{"starters":15,"reserves":3}',
    );
  });

  it('lists every league with points, and the ones without in a single line', () => {
    const league = section(DEFAULT_CWL_RULES, 'league')!.items;
    expect(league).toHaveLength(7);
    expect(league[0]).toContain('cwlRules.leagues.legend1');
    expect(league.at(-1)).toBe(
      'cwlSelection.rules.league.none{"list":"cwlRules.leagues.dragon30, cwlRules.leagues.dragon29, cwlRules.leagues.dragon28, cwlRules.leagues.lower"}',
    );
    // Every league counted: no line of leagues without points.
    const all = rulesWith((r) => {
      r.league = { ...r.league, lower: -5, dragon28: -3, dragon29: -2, dragon30: -1 };
    });
    const items = section(all, 'league')!.items;
    expect(items).toHaveLength(10);
    expect(items.join()).not.toContain('league.none');
    expect(items.at(-1)).toContain('−5');
  });

  it('writes one point in the singular', () => {
    const rules = rulesWith((r) => {
      r.commendations.perfectWar = { points: 1, maxCount: 3 };
      r.war.points -= 3;
    });
    expect(section(rules, 'commendations')!.items).toEqual([
      'cwlSelection.rules.item{"label":"commendations.perfectWar.name","value":"cwlSelection.rules.point{\\"n\\":\\"1\\"} (cwlSelection.rules.commendations.times{\\"n\\":3})"}',
    ]);
  });

  it('leaves out the parts worth no points and the town hall of a single pick', () => {
    const rules = rulesWith((r) => {
      r.eligibility.townHalls = [19];
      r.heroes.points = 0;
      r.league = {
        ...r.league,
        electro31: 0,
        electro32: 0,
        electro33: 0,
        legend3: 0,
        legend2: 0,
        legend1: 0,
      };
      r.penalties.newcomer = 0;
      r.penalties.missedAttack = 0;
    });
    const titles = explain(rules)
      .map((s) => s.title)
      .join('\n');
    for (const key of ['heroes', 'townHall', 'league', 'penalties']) {
      expect(titles).not.toContain(`rules.${key}.title`);
    }
  });

  it('lists the extra conditions and the commendations', () => {
    const rules = rulesWith((r) => {
      r.eligibility.minWarAttacks = 2;
      r.eligibility.warPreferenceIn = true;
      r.eligibility.maxCwlMissedAttacks = 2;
      r.commendations.perfect = { bronze: 1, silver: 2, gold: 3, maxCount: 1 };
    });
    const eligibility = section(rules, 'eligibility')!.items.join('\n');
    expect(eligibility).toContain('rules.eligibility.attacksBoth');
    expect(eligibility).toContain('rules.eligibility.preference');
    expect(eligibility).toContain('rules.eligibility.missed{"n":2}');
    const commendations = section(rules, 'commendations')!;
    expect(commendations.title).toContain('"n":3');
    expect(commendations.items[0]).toContain('cwlRules.commendations.perfect');
    expect(commendations.items[0]).toContain('commendations.tiers.gold 3');
  });

  it('says the line-up with several reserves, one or none', () => {
    const text = (reserves: number) =>
      rulesExplanation(DEFAULT_CWL_RULES, { starters: 30, reserves }, t).at(-1)!.text;
    expect(text(5)).toBe('cwlSelection.rules.lineup.text{"starters":30,"reserves":5}');
    expect(text(1)).toBe('cwlSelection.rules.lineup.textOne{"starters":30,"reserves":1}');
    expect(text(0)).toBe('cwlSelection.rules.lineup.textNone{"starters":30,"reserves":0}');
    expect(lineupSummary({ starters: 15, reserves: 3 }, t)).toBe(
      'cwlSelection.lineup.many{"starters":15,"reserves":3}',
    );
    expect(lineupSummary({ starters: 15, reserves: 1 }, t)).toContain('cwlSelection.lineup.one');
    expect(lineupSummary({ starters: 15, reserves: 0 }, t)).toContain('cwlSelection.lineup.none');
  });

  it('describes the changes of the history', () => {
    expect(describeChange({ path: 'lineup.starters', from: 15, to: 30 }, t)).toBe(
      'cwlRules.sections.lineup · cwlRules.fields.lineup.starters: 15 → 30',
    );
    expect(pathLabel('war.points', t)).toBe('cwlRules.sections.war · cwlRules.fields.war.points');
    expect(describeChange({ path: 'war.qualityShare', from: 75, to: 60 }, t)).toBe(
      'cwlRules.sections.war · cwlRules.fields.war.qualityShare: 75% → 60%',
    );
    expect(describeChange({ path: 'league.lower', from: 0, to: -3 }, t)).toBe(
      'cwlRules.sections.league · cwlRules.leagues.lower: 0 → −3',
    );
    expect(
      describeChange({ path: 'eligibility.townHalls', from: [18, 19], to: [17, 18, 19] }, t),
    ).toContain('TH 19–18 → TH 19–17');
    expect(
      describeChange({ path: 'eligibility.maxCwlMissedAttacks', from: null, to: 1 }, t),
    ).toContain('cwlRules.history.none → 1');
  });
  it("explains the overflow clan's line-up and names its changes in the history", () => {
    const rules = rulesWith((r) => {
      r.overflow = { ...r.overflow, enabled: true, townHalls: [16, 17], priority: 'overflowStarters' };
    });
    const overflow = { clan: 'Rossa', mainClan: 'Nera', starters: 15, reserves: 3 };
    const sections = rulesExplanation(rules, LINEUP, t, overflow);
    expect(sections[0]!.items[0]).toBe(
      'cwlSelection.rules.eligibility.townHallTwo{"townHalls":"TH 19–18","main":"Nera","overflowTownHalls":"TH 17–16","clan":"Rossa"}',
    );
    const last = sections.at(-1)!;
    expect(last.title).toBe('cwlSelection.rules.lineup.titleOf{"clan":"Rossa"}');
    expect(last.text).toContain('cwlSelection.rules.overflow.overflowStarters');
    expect(sections.at(-2)!.title).toBe('cwlSelection.rules.lineup.titleOf{"clan":"Nera"}');
    // Without the overflow line-up: as before.
    expect(rulesExplanation(rules, LINEUP, t).at(-1)!.title).toBe('cwlSelection.rules.lineup.title');
    expect(describeChange({ path: 'overflow.townHalls', from: [16], to: [16, 17] }, t)).toBe(
      'cwlRules.sections.overflow · cwlRules.fields.overflow.townHalls: TH 16 → TH 17–16',
    );
    expect(describeChange({ path: 'overflow.priority', from: 'mainReserves', to: 'overflowStarters' }, t)).toBe(
      'cwlRules.sections.overflow · cwlRules.fields.overflow.priority: cwlRules.history.priority.mainReserves → cwlRules.history.priority.overflowStarters',
    );
  });
});
