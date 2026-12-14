import { clanWithRole, primaryClanTag } from '@/lib/coc/alliance-clans';
import { UserModel } from '@/modules/auth/user.model';
import { ClanRole } from '@/modules/clans/clan.model';
import { DEFAULT_RULES, legacyLineup, SelectionRules } from './cwl-selection.config';
import { CwlSelectionModel } from './cwl-selection.model';
import { CwlSelectionRulesChangeModel, CwlSelectionRulesModel, RULES_KEY } from './cwl-selection-rules.model';
import { selectionRulesSchema } from './cwl-selection.schemas';

/** Saves of the rules shown in their history, newest first. */
export const RULES_HISTORY_SIZE = 30;

/** One value changed by a save (`path` as `war.points`). */
export interface RuleChange {
  path: string;
  from: unknown;
  to: unknown;
}

/** A save of the rules in their history. */
export interface RulesHistoryEntry {
  changedBy: string;
  changedAt: string;
  restoredDefaults: boolean;
  changes: RuleChange[];
}

/** The rules as administrators and the leader of the main clan see them on their page. */
export interface RulesState {
  rules: SelectionRules;
  /** The original rules ("Restore the originals"). */
  defaults: SelectionRules;
  /** Last save; `null` while the original rules were never changed. */
  updatedAt: string | null;
  updatedBy: string | null;
  history: RulesHistoryEntry[];
  /** The clan the overflow line-up is for (role `cwlOverflow`); `null` when no clan has the role. */
  overflowClanTag: string | null;
}

/** The clan with the `cwlOverflow` role (never the main clan); `null` when there is none. */
export function overflowClanTag(): string | null {
  const tag = clanWithRole(ClanRole.CWL_OVERFLOW);
  return tag && tag !== primaryClanTag() ? tag : null;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** `stored` over `defaults`, key by key: a value the code added later takes its original value. */
function overDefaults<T>(defaults: T, stored: unknown): T {
  if (!isObject(defaults) || !isObject(stored)) return (stored === undefined ? defaults : stored) as T;
  const merged: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(defaults)) merged[key] = overDefaults(value, stored[key]);
  return merged as T;
}

/**
 * The rules saved, with the original values for anything added since; the original rules when none
 * was saved, or when the saved ones no longer fit (a rule removed or changed by an update).
 */
export async function currentRules(): Promise<{ rules: SelectionRules; updatedAt: Date | null; updatedBy: string | null }> {
  const doc = await CwlSelectionRulesModel.findOne({ key: RULES_KEY }).lean();
  if (!doc) return { rules: DEFAULT_RULES, updatedAt: null, updatedBy: null };
  const parsed = selectionRulesSchema.safeParse(overDefaults(DEFAULT_RULES, doc.rules));
  if (!parsed.success) {
    console.warn('[cwl-selection] saved rules not valid any more: the original rules apply');
    return { rules: DEFAULT_RULES, updatedAt: null, updatedBy: null };
  }
  return { rules: parsed.data, updatedAt: doc.updatedAt ?? null, updatedBy: doc.updatedBy };
}

/** Every leaf value of the rules by path (`war.points`); lists are a single value. */
function flatten(value: unknown, prefix = '', into = new Map<string, unknown>()): Map<string, unknown> {
  if (isObject(value)) {
    for (const [key, child] of Object.entries(value)) flatten(child, prefix ? `${prefix}.${key}` : key, into);
  } else {
    into.set(prefix, value);
  }
  return into;
}

/** The values that differ between two sets of rules. */
export function diffRules(before: SelectionRules, after: SelectionRules): RuleChange[] {
  const from = flatten(before);
  const changes: RuleChange[] = [];
  for (const [path, to] of flatten(after)) {
    const previous = from.get(path);
    if (JSON.stringify(previous) !== JSON.stringify(to)) changes.push({ path, from: previous ?? null, to });
  }
  return changes;
}

/** The rules with their originals and history (administrators and the leader of the main clan). */
export async function getRulesState(): Promise<RulesState> {
  const [{ rules, updatedAt, updatedBy }, history] = await Promise.all([
    currentRules(),
    CwlSelectionRulesChangeModel.find().sort({ changedAt: -1 }).limit(RULES_HISTORY_SIZE).lean(),
  ]);
  return {
    rules,
    defaults: DEFAULT_RULES,
    updatedAt: updatedAt?.toISOString() ?? null,
    updatedBy,
    history: history.map((h) => ({
      changedBy: h.changedBy,
      changedAt: h.changedAt.toISOString(),
      restoredDefaults: !!h.restoredDefaults,
      changes: h.changes.map((c) => ({ path: c.path, from: c.from ?? null, to: c.to ?? null })),
    })),
    overflowClanTag: overflowClanTag(),
  };
}

/**
 * Saves the rules (already valid): the open selection follows them at once, a closed one keeps its
 * own. A save that changes nothing leaves no trace in the history.
 */
export async function saveRules(rules: SelectionRules, restoredDefaults: boolean, userId: string, now = new Date()): Promise<RulesState> {
  const [{ rules: before }, user] = await Promise.all([currentRules(), UserModel.findById(userId).select('username').lean()]);
  const changes = diffRules(before, rules);
  if (changes.length) {
    const changedBy = user?.username ?? '?';
    await CwlSelectionRulesModel.updateOne({ key: RULES_KEY }, { $set: { rules, updatedBy: changedBy } }, { upsert: true });
    await CwlSelectionRulesChangeModel.create({ changedBy, changedAt: now, restoredDefaults, changes });
  }
  return getRulesState();
}

/**
 * The size of the line-up moved from each selection (`lineupSize`, 15 or 30) into the rules
 * (`lineup`): the rules take the size of the latest selection (the open one) with its usual reserves
 * (3 or 5), so the open selection does not change. No-op once the saved rules have a line-up, or
 * when none was saved and the size is the original one.
 */
export async function migrateLineupIntoRules(): Promise<void> {
  const doc = await CwlSelectionRulesModel.findOne({ key: RULES_KEY }).lean();
  if (doc && isObject(doc.rules) && 'lineup' in doc.rules) return;
  const latest = await CwlSelectionModel.findOne({ lineupSize: { $exists: true } }).sort({ season: -1 }).select('lineupSize').lean();
  const lineup = legacyLineup(latest?.lineupSize ?? DEFAULT_RULES.lineup.starters);
  if (!doc) {
    if (lineup.starters === DEFAULT_RULES.lineup.starters) return;
    await CwlSelectionRulesModel.updateOne(
      { key: RULES_KEY },
      { $setOnInsert: { rules: { ...DEFAULT_RULES, lineup }, updatedBy: 'system' } },
      { upsert: true },
    );
    console.log(`[migrations] CWL line-up of ${lineup.starters} + ${lineup.reserves} moved into the rules`);
    return;
  }
  await CwlSelectionRulesModel.updateOne({ key: RULES_KEY, 'rules.lineup': { $exists: false } }, { $set: { 'rules.lineup': lineup } });
  console.log(`[migrations] CWL line-up of ${lineup.starters} + ${lineup.reserves} added to the saved rules`);
}
