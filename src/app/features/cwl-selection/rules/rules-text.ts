import {
  CwlApiRole,
  CwlRulesChange,
  CwlSelectionRules,
} from '../../../core/backend/backend-api.types';
import {
  bonusMaxPoints,
  GRADED_BONUS_TYPES,
  LEAGUE_BANDS,
  maxPointsByPart,
  SINGLE_BONUS_TYPES,
  townHallCounts,
} from '../../../core/utils/cwl-selection-rules';
import { roleKey } from '../../../shared/labels';

/** A translation function (`LanguageService.t`). */
export type Translate = (key: string, params?: Record<string, unknown>) => string;

/** Site roles of the API roles (`admin` is the elder). */
const ROLE_KEYS: Record<CwlApiRole, string> = {
  member: roleKey('member'),
  admin: roleKey('elder'),
  coLeader: roleKey('coLeader'),
  leader: roleKey('leader'),
};

/** Fields shown as percentages. */
const SHARES = new Set(['attackQuality.starsShare', 'war.qualityShare', 'heroes.levelsShare']);

/** `-2` as `−2` and positive numbers as they are. */
const signed = (n: number) => (n < 0 ? `−${Math.abs(n)}` : `${n}`);

/** A part of "How the ranking is computed": a heading, a sentence and a list. */
export interface RuleSection {
  title: string;
  text?: string;
  items: string[];
}

/**
 * Line-up size, for the last part ("the first 15 eligible players are the starters…"): the
 * selection's, which a line-up picked by hand may set apart from the rules'.
 */
export interface LineupSize {
  starters: number;
  reserves: number;
}

/** The overflow clan's line-up of a selection, for the texts: the clans by name and its size. */
export interface OverflowLineupText extends LineupSize {
  /** Name of the overflow clan. */
  clan: string;
  /** Name of the main clan. */
  mainClan: string;
}

/**
 * "How the ranking is computed" with the rules given (every member reads it, the PDF prints it):
 * one section per part, its values as a list; the parts worth no points are left out. Exclusions,
 * the order on equal score and the line-up close it (they do not depend on the rules).
 */
export function rulesExplanation(
  rules: CwlSelectionRules,
  lineup: LineupSize,
  t: Translate,
  overflow: OverflowLineupText | null = null,
): RuleSection[] {
  const max = maxPointsByPart(rules);
  const sections: RuleSection[] = [];
  const k = (key: string, params?: Record<string, unknown>) =>
    t(`cwlSelection.rules.${key}`, params);
  /** "1 punto", "−3 punti". */
  const points = (n: number) => k(Math.abs(n) === 1 ? 'point' : 'points', { n: signed(n) });
  const item = (label: string, value: string) => k('item', { label, value });
  const upTo = (key: string, n: number) => k('upTo', { title: k(`${key}.title`), n });

  // Eligibility.
  const { minWarAttacks, warPreferenceIn, maxCwlMissedAttacks } = rules.eligibility;
  sections.push({
    title: k('eligibility.title'),
    text: k('eligibility.text'),
    items: [
      overflow
        ? k('eligibility.townHallTwo', {
            townHalls: townHallList(rules.eligibility.townHalls),
            main: overflow.mainClan,
            overflowTownHalls: townHallList(rules.overflow.townHalls),
            clan: overflow.clan,
          })
        : k('eligibility.townHall', { townHalls: townHallList(rules.eligibility.townHalls) }),
      minWarAttacks > 0
        ? k(minWarAttacks > 1 ? 'eligibility.attacksBoth' : 'eligibility.attacksOne', {
            days: rules.war.windowDays,
          })
        : null,
      warPreferenceIn ? k('eligibility.preference') : null,
      maxCwlMissedAttacks !== null ? k('eligibility.missed', { n: maxCwlMissedAttacks }) : null,
      k('eligibility.notExcluded'),
    ].filter((i): i is string => !!i),
  });

  // Last CWL.
  if (max.cwl > 0) {
    const { allAttacks, striker, performance, fullConfidenceAttacks } = rules.cwl;
    sections.push({
      title: upTo('cwl', max.cwl),
      text: k('cwl.text'),
      items: [
        allAttacks > 0 ? item(t('commendations.cwlAllAttacks.name'), points(allAttacks)) : null,
        ...(['bronze', 'silver', 'gold'] as const).map((tier) =>
          striker[tier] > 0
            ? item(t(`commendations.cwlStriker.${tier}`), points(striker[tier]))
            : null,
        ),
        performance > 0 ? k('cwl.performance', { value: points(performance) }) : null,
        performance > 0 && fullConfidenceAttacks > 0
          ? k('cwl.scaled', { n: fullConfidenceAttacks })
          : null,
      ].filter((i): i is string => !!i),
    });
  }

  // Other commendations.
  if (max.commendations > 0) {
    const times = (n: number) => (n > 1 ? ` (${k('commendations.times', { n })})` : '');
    const tier = (name: 'bronze' | 'silver' | 'gold', n: number) =>
      `${t(`commendations.tiers.${name}`).toLowerCase()} ${signed(n)}`;
    sections.push({
      title: upTo('commendations', max.commendations),
      text: k('commendations.text', { days: rules.war.windowDays }),
      items: [
        ...SINGLE_BONUS_TYPES.filter((type) => bonusMaxPoints(rules.commendations[type]) > 0).map(
          (type) => {
            const bonus = rules.commendations[type];
            return item(
              t(`commendations.${type}.name`),
              points(bonus.points) + times(bonus.maxCount),
            );
          },
        ),
        ...GRADED_BONUS_TYPES.filter((type) => bonusMaxPoints(rules.commendations[type]) > 0).map(
          (type) => {
            const bonus = rules.commendations[type];
            const tiers = (['bronze', 'silver', 'gold'] as const).map((name) =>
              tier(name, bonus[name]),
            );
            return item(
              t(`cwlRules.commendations.${type}`),
              tiers.join(', ') + times(bonus.maxCount),
            );
          },
        ),
      ],
    });
  }

  // Regular wars and the quality of an attack.
  if (rules.war.points > 0 || max.cwl > 0) {
    const { points: warPoints, windowDays, qualityShare, fullConfidenceAttacks } = rules.war;
    sections.push({
      title: upTo('war', warPoints),
      text: k('war.text', { days: windowDays }),
      items: [
        item(k('war.quality'), `${qualityShare}%`),
        item(k('war.used'), `${100 - qualityShare}%`),
        fullConfidenceAttacks > 0 ? k('war.scaled', { n: fullConfidenceAttacks }) : null,
        max.cwl > 0 ? k('war.noCwl', { cwl: max.cwl, total: warPoints + max.cwl }) : null,
      ].filter((i): i is string => !!i),
    });
    sections.push({
      title: k('attackQuality.title'),
      text: k('attackQuality.text'),
      items: [
        item(k('attackQuality.stars'), `${rules.attackQuality.starsShare}%`),
        item(k('attackQuality.destruction'), `${100 - rules.attackQuality.starsShare}%`),
      ],
    });
  }

  // Heroes, town hall, league.
  if (rules.heroes.points > 0) {
    sections.push({
      title: upTo('heroes', rules.heroes.points),
      text: k('heroes.text'),
      items: [
        item(k('heroes.levels'), `${rules.heroes.levelsShare}%`),
        item(k('heroes.equipment'), `${100 - rules.heroes.levelsShare}%`),
      ],
    });
  }
  if (townHallCounts(rules) && rules.townHall.points > 0) {
    sections.push({
      title: k('townHall.title'),
      text: k('townHall.text', {
        points: points(rules.townHall.points),
        level: Math.max(...rules.eligibility.townHalls),
      }),
      items: [],
    });
  }
  const bands = [...LEAGUE_BANDS].reverse();
  const scored = bands.filter(({ band }) => rules.league[band] !== 0);
  if (scored.length) {
    const unscored = bands.filter(({ band }) => rules.league[band] === 0);
    sections.push({
      title: max.league > 0 ? upTo('league', max.league) : k('league.title'),
      items: [
        ...scored.map(({ band }) =>
          item(t(`cwlRules.leagues.${band}`), points(rules.league[band])),
        ),
        ...(unscored.length
          ? [
              k('league.none', {
                list: unscored.map(({ band }) => t(`cwlRules.leagues.${band}`)).join(', '),
              }),
            ]
          : []),
      ],
    });
  }

  // Penalties.
  const { missedAttack, missedAttacksMax, newcomer, newcomerDays, newcomerRoles } = rules.penalties;
  const penalties = [
    missedAttack > 0 && missedAttacksMax > 0
      ? k('penalties.missed', { points: points(-missedAttack), max: points(-missedAttacksMax) })
      : null,
    newcomer > 0 && newcomerRoles.length
      ? k('penalties.newcomer', {
          points: points(-newcomer),
          days: newcomerDays,
          roles: newcomerRoles.map((role) => t(ROLE_KEYS[role])).join(', '),
        })
      : null,
  ].filter((p): p is string => !!p);
  if (penalties.length) sections.push({ title: k('penalties.title'), items: penalties });

  // What the rules do not change.
  sections.push({ title: k('exclusions.title'), text: k('exclusions.text'), items: [] });
  sections.push({
    title: k('order.title'),
    text: k('order.text'),
    items: [k('order.townHall'), k('order.league'), k('order.role')],
  });
  sections.push({
    title: overflow ? k('lineup.titleOf', { clan: overflow.mainClan }) : k('lineup.title'),
    text: lineupText(lineup, t, 'cwlSelection.rules.lineup.text'),
    items: [],
  });
  if (overflow) {
    sections.push({
      title: k('lineup.titleOf', { clan: overflow.clan }),
      text: k(`overflow.${rules.overflow.priority}`, {
        clan: overflow.clan,
        main: overflow.mainClan,
        lineup: lineupSummary(overflow, t),
        townHalls: townHallList(rules.overflow.townHalls),
      }),
      items: [k('overflow.onlyOne'), k('overflow.move', { clan: overflow.clan, main: overflow.mainClan })],
    });
  }

  return sections;
}

/** A text about the line-up in its form for the reserves: `<key>`, `<key>One` or `<key>None`. */
function lineupText(lineup: LineupSize, t: Translate, key: string): string {
  const suffix = lineup.reserves === 0 ? 'None' : lineup.reserves === 1 ? 'One' : '';
  return t(`${key}${suffix}`, { ...lineup });
}

/** "15 titolari e 3 riserve", "15 titolari, nessuna riserva". */
export function lineupSummary(lineup: LineupSize, t: Translate): string {
  const form = lineup.reserves === 0 ? 'none' : lineup.reserves === 1 ? 'one' : 'many';
  return t(`cwlSelection.lineup.${form}`, { ...lineup });
}

/** Name of a value of the rules (`war.points` → "Guerre normali · Punti"). */
export function pathLabel(path: string, t: Translate): string {
  const [section = '', ...rest] = path.split('.');
  const sectionLabel = t(`cwlRules.sections.${section}`);
  let field: string;
  if (section === 'commendations') {
    const [type = '', key = ''] = rest;
    const name = (SINGLE_BONUS_TYPES as readonly string[]).includes(type)
      ? t(`commendations.${type}.name`)
      : t(`cwlRules.commendations.${type}`);
    field = `${name} · ${t(`cwlRules.fields.bonus.${key}`)}`;
  } else if (section === 'league') {
    field = t(`cwlRules.leagues.${rest[0]}`);
  } else {
    field = t(`cwlRules.fields.${section}.${rest.join('.')}`);
  }
  return `${sectionLabel} · ${field}`;
}

/** A value of the rules as text. */
function valueText(path: string, value: unknown, t: Translate): string {
  if (value === null || value === undefined) return t('cwlRules.history.none');
  if (typeof value === 'boolean') return t(value ? 'cwlRules.history.yes' : 'cwlRules.history.no');
  if ((path === 'eligibility.townHalls' || path === 'overflow.townHalls') && Array.isArray(value))
    return townHallList(value as number[]);
  if (path === 'overflow.priority') return t(`cwlRules.history.priority.${String(value)}`);
  if (path === 'penalties.newcomerRoles' && Array.isArray(value)) {
    return value.length
      ? (value as CwlApiRole[]).map((role) => t(ROLE_KEYS[role])).join(', ')
      : t('cwlRules.history.none');
  }
  if (typeof value === 'number') return SHARES.has(path) ? `${value}%` : signed(value);
  return String(value);
}

/** A change of the history: "Guerre normali · Punti: 40 → 35". */
export function describeChange(change: CwlRulesChange['changes'][number], t: Translate): string {
  const { path, from, to } = change;
  return `${pathLabel(path, t)}: ${valueText(path, from, t)} → ${valueText(path, to, t)}`;
}

/** The town halls picked, highest first, as ranges: `TH 19–17, 15`. */
export function townHallList(levels: readonly number[]): string {
  const sorted = [...levels].sort((a, b) => b - a);
  const ranges: string[] = [];
  for (let i = 0; i < sorted.length;) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j]! - 1) j++;
    ranges.push(j === i ? `${sorted[i]}` : `${sorted[i]}–${sorted[j]}`);
    i = j + 1;
  }
  return ranges.length ? `TH ${ranges.join(', ')}` : '—';
}
