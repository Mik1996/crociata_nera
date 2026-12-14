import { Busy } from '../../../shared/directives/busy';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { disabled, FormField, form, max, min, SchemaPath, validate } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { Toaster } from '../../../shared/components/toaster/toaster';
import { MatTooltipModule } from '@angular/material/tooltip';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import {
  CwlApiRole,
  CwlGradedBonusType,
  CwlLeagueBand,
  CwlLineupStarters,
  CwlOverflowPriority,
  CwlRanking,
  CwlRulesState,
  CwlSelectionPlayer,
  CwlSelectionRules,
  CwlSelectionStatus,
  CwlSingleBonusType,
} from '../../../core/backend/backend-api.types';
import { backendErrors } from '../../../core/backend/backend-errors';
import { CwlSelectionService } from '../../../core/backend/cwl-selection.service';
import { leagueTierImage } from '../../../core/game/units';
import { AllianceClans } from '../../../core/clans/alliance-clans';
import { LanguageService } from '../../../core/i18n/language.service';
import { LocalDatePipe } from '../../../core/i18n/locale-pipes';
import { HasUnsavedChanges } from '../../../core/utils/unsaved-changes';
import {
  API_ROLES,
  DEFAULT_RESERVES,
  GRADED_BONUS_TYPES,
  LEAGUE_BANDS,
  LINEUP_STARTERS,
  MAX_TOWN_HALL_LEVEL,
  maxReserves,
  OVERFLOW_PRIORITIES,
  maxPointsByPart,
  maxScore,
  RULE_LIMITS,
  SINGLE_BONUS_TYPES,
  townHallCounts,
} from '../../../core/utils/cwl-selection-rules';
import { CollapsibleCard } from '../../../shared/components/collapsible-card/collapsible-card';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadState } from '../../../shared/components/load-state/load-state';
import { Meter, MeterSegment } from '../../../shared/components/meter/meter';
import { PageHeader } from '../../../shared/components/page-header/page-header';
import {
  SegmentedControl,
  SegmentOption,
} from '../../../shared/components/segmented-control/segmented-control';
import { ShareSlider } from '../../../shared/components/share-slider/share-slider';
import { ScrollFade } from '../../../shared/directives/scroll-fade';
import { CommendationMedal } from '../../../shared/game/commendation-medal';
import { TownHallIcon } from '../../../shared/game/town-hall-icon';
import { describeChange } from './rules-text';

/** Parts of the most points, in the order of the form, with the colour of the score bar. */
const BUDGET_PARTS = [
  { part: 'cwl', color: 'var(--cn-gold)' },
  { part: 'commendations', color: 'var(--cn-score-commendations)' },
  { part: 'war', color: 'var(--cn-red-mid)' },
  { part: 'heroes', color: 'var(--cn-chart-series-2)' },
  { part: 'townHall', color: 'var(--cn-text-muted)' },
  { part: 'league', color: 'var(--cn-score-league)' },
] as const;

/** Quick picks of the town halls, from the highest of the game down. */
const TOWN_HALL_PICKS = [1, 2, 3] as const;

/** Wait after the last change before asking the preview, so typing does not flood the backend. */
const PREVIEW_DELAY_MS = 600;

/** How a player's place changes with the rules being edited. */
export interface PreviewMove {
  tag: string;
  name: string;
  before: { rank: number; status: CwlSelectionStatus } | null;
  after: { rank: number; status: CwlSelectionStatus; score: number };
  /** Ranks gained (positive) or lost. */
  delta: number;
}

/** Statuses that take a slot of the line-up. */
const IN_LINEUP: readonly CwlSelectionStatus[] = ['starter', 'reserve'];

/** Limits of a path of numbers: min and max validators. */
function limits(path: SchemaPath<number>, range: { min: number; max: number }): void {
  min(path, range.min);
  max(path, range.max);
}

/**
 * Rules of the CWL line-up ranking, for administrators and the leader of the main clan
 * (`permissions.manage`; the backend refuses the others). One form (Signal Forms) split in cards,
 * a bar always in sight with the most points (valid only at exactly 100), a live preview of the
 * ranking with the rules not saved yet, "Restore the originals" and the history of the changes.
 * Every member reads the rules saved under "How the ranking is computed" of the selection page.
 */
@Component({
  selector: 'crn-cwl-rules-page',
  imports: [Busy, 
    FormField,
    NgTemplateOutlet,
    MatButtonModule,
    MatTooltipModule,
    RouterLink,
    TranslatePipe,
    LocalDatePipe,
    CollapsibleCard,
    Icon,
    LoadState,
    Meter,
    PageHeader,
    ScrollFade,
    ShareSlider,
    SegmentedControl,
    CommendationMedal,
    TownHallIcon,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'page--fill',
    '(window:beforeunload)': 'warnBeforeUnload($event)',
    '[style.--budget-height.px]': 'budgetHeight()',
  },
  templateUrl: './cwl-rules-page.html',
  styleUrl: './cwl-rules-page.scss',
})
export class CwlRulesPage implements HasUnsavedChanges {
  private readonly service = inject(CwlSelectionService);
  private readonly toaster = inject(Toaster);
  private readonly language = inject(LanguageService);
  private readonly clans = inject(AllianceClans);

  protected readonly limits = RULE_LIMITS;
  protected readonly Math = Math;
  protected readonly townHallLevels = Array.from(
    { length: MAX_TOWN_HALL_LEVEL },
    (_, i) => MAX_TOWN_HALL_LEVEL - i,
  );
  protected readonly townHallPicks = TOWN_HALL_PICKS;
  protected readonly gradedTypes = GRADED_BONUS_TYPES;
  protected readonly singleTypes = SINGLE_BONUS_TYPES;
  protected readonly leagueBands = LEAGUE_BANDS;
  protected readonly roles = API_ROLES;
  protected readonly tiers = ['bronze', 'silver', 'gold'] as const;

  /** The rules saved, the originals and the history (`null` until loaded). */
  protected readonly state = rxResource({ stream: () => this.service.getRules() });
  /** The ranking with the rules saved, to compare the preview with. */
  private readonly current = rxResource({ stream: () => this.service.get() });

  /** The rules being edited: a stand-in until the saved ones load (the page waits for them). */
  private readonly rules = signal<CwlSelectionRules>(EMPTY_RULES);
  /** The saved rules are in the form. */
  protected readonly loaded = signal(false);
  /** The rules being edited, `null` until loaded. */
  protected readonly model = computed(() => (this.loaded() ? this.rules() : null));
  /** The rules as saved, to tell whether anything changed. */
  private readonly saved = signal<CwlSelectionRules | null>(null);
  /** The form shows the originals put back and not saved yet. */
  private readonly restoring = signal(false);

  protected readonly rulesForm = form(this.rules, (path) => {
    // Reserves: up to 50 players with the starters.
    min(path.lineup.reserves, RULE_LIMITS.reserves.min);
    max(path.lineup.reserves, ({ valueOf }) => maxReserves(valueOf(path.lineup.starters)));
    validate(path.eligibility.townHalls, ({ value }) =>
      value().length ? undefined : { kind: 'townHallRequired' },
    );
    // The overflow clan's line-up: up to 50 players, a town hall while it is on.
    min(path.overflow.reserves, RULE_LIMITS.reserves.min);
    max(path.overflow.reserves, ({ valueOf }) => maxReserves(valueOf(path.overflow.starters)));
    validate(path.overflow.townHalls, ({ value, valueOf }) =>
      !valueOf(path.overflow.enabled) || value().length ? undefined : { kind: 'townHallRequired' },
    );
    limits(path.eligibility.minWarAttacks, RULE_LIMITS.attacksPerWar);
    limits(path.attackQuality.starsShare, RULE_LIMITS.share);
    for (const p of [
      path.cwl.allAttacks,
      path.cwl.striker.bronze,
      path.cwl.striker.silver,
      path.cwl.striker.gold,
      path.cwl.performance,
      path.war.points,
      path.heroes.points,
      path.townHall.points,
      path.penalties.missedAttack,
      path.penalties.missedAttacksMax,
      path.penalties.newcomer,
    ]) {
      limits(p, RULE_LIMITS.points);
    }
    limits(path.cwl.fullConfidenceAttacks, RULE_LIMITS.cwlAttacks);
    limits(path.war.windowDays, RULE_LIMITS.windowDays);
    limits(path.war.qualityShare, RULE_LIMITS.share);
    limits(path.war.fullConfidenceAttacks, RULE_LIMITS.warAttacks);
    limits(path.heroes.levelsShare, RULE_LIMITS.share);
    limits(path.penalties.newcomerDays, RULE_LIMITS.newcomerDays);
    // One town hall only: its points leave the total (they must go elsewhere).
    disabled(path.townHall.points, ({ valueOf }) => valueOf(path.eligibility.townHalls).length < 2);
    validate(path.penalties.missedAttacksMax, ({ value, valueOf }) =>
      value() >= valueOf(path.penalties.missedAttack) ? undefined : { kind: 'capTooLow' },
    );
    for (const type of GRADED_BONUS_TYPES) {
      const bonus = path.commendations[type];
      for (const p of [bonus.bronze, bonus.silver, bonus.gold]) limits(p, RULE_LIMITS.points);
      limits(bonus.maxCount, RULE_LIMITS.maxCount);
    }
    for (const type of SINGLE_BONUS_TYPES) {
      limits(path.commendations[type].points, RULE_LIMITS.points);
      limits(path.commendations[type].maxCount, RULE_LIMITS.maxCount);
    }
    for (const { band } of LEAGUE_BANDS) limits(path.league[band], RULE_LIMITS.league);
    // The most points a player can get: exactly 100.
    validate(path, ({ value }) => (maxScore(value()) === 100 ? undefined : { kind: 'total' }));
  });

  /** The most points of each part and their total. */
  protected readonly budget = computed(() => {
    const rules = this.model();
    if (!rules) return null;
    const parts = maxPointsByPart(rules);
    const total = maxScore(rules);
    return { parts, total, missing: 100 - total };
  });
  protected readonly budgetSegments = computed<MeterSegment[]>(() => {
    const parts = this.budget()?.parts;
    return parts ? BUDGET_PARTS.map(({ part, color }) => ({ value: parts[part], color })) : [];
  });
  protected readonly budgetParts = BUDGET_PARTS;

  /** The town hall points count only with two or more town halls picked. */
  protected readonly townHallActive = computed(() => {
    const rules = this.model();
    return !!rules && townHallCounts(rules);
  });
  protected readonly topTownHall = computed(() =>
    Math.max(0, ...(this.model()?.eligibility.townHalls ?? [])),
  );

  /** Something differs from the rules saved. */
  protected readonly changed = computed(() => {
    const rules = this.model();
    const saved = this.saved();
    return !!rules && !!saved && JSON.stringify(rules) !== JSON.stringify(saved);
  });
  /** The form holds the originals already (nothing to restore). */
  protected readonly isDefault = computed(() => {
    const rules = this.model();
    const defaults = this.state.hasValue() ? this.state.value().defaults : null;
    return !!rules && !!defaults && JSON.stringify(rules) === JSON.stringify(defaults);
  });
  protected readonly valid = computed(() => !!this.model() && this.rulesForm().valid());
  protected readonly saving = signal(false);

  // --- preview -------------------------------------------------------------

  protected readonly preview = signal<CwlRanking | null>(null);
  protected readonly previewLoading = signal(false);
  protected readonly previewFailed = signal(false);
  private previewRequest: Subscription | null = null;

  /** Players whose rank or place changes with the rules being edited, the biggest moves first. */
  protected readonly moves = computed<PreviewMove[]>(() => {
    const preview = this.preview();
    if (!preview || !this.changed()) return [];
    const before = new Map(
      (this.current.hasValue() ? this.current.value().players : []).map((p) => [p.tag, p]),
    );
    return preview.players
      .map((p): PreviewMove => {
        const old = before.get(p.tag);
        return {
          tag: p.tag,
          name: p.name,
          before: old ? { rank: old.rank, status: old.status } : null,
          after: { rank: p.rank, status: p.status, score: p.score },
          delta: old ? old.rank - p.rank : 0,
        };
      })
      .filter((m) => m.delta !== 0 || m.before?.status !== m.after.status);
  });
  /** Players entering or leaving the line-up (starters and reserves). */
  protected readonly entering = computed(() =>
    this.moves().filter(
      (m) => IN_LINEUP.includes(m.after.status) && !IN_LINEUP.includes(m.before?.status ?? 'bench'),
    ),
  );
  protected readonly leaving = computed(() =>
    this.moves().filter(
      (m) => !IN_LINEUP.includes(m.after.status) && IN_LINEUP.includes(m.before?.status ?? 'bench'),
    ),
  );
  /** The biggest moves in the ranking (entries and exits aside), at most 8. */
  protected readonly shifts = computed(() => {
    const lineupChanges = new Set([...this.entering(), ...this.leaving()].map((m) => m.tag));
    return this.moves()
      .filter((m) => !lineupChanges.has(m.tag) && m.delta !== 0)
      .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
      .slice(0, 8);
  });

  constructor() {
    // Only administrators and the leader of the main clan: the others go back to the selection.
    const router = inject(Router);
    effect(() => {
      const error = this.state.error() as { cause?: unknown } | undefined;
      const http = error instanceof HttpErrorResponse ? error : error?.cause;
      if (http instanceof HttpErrorResponse && http.status === 403) {
        untracked(() => void router.navigate(['/cwl-selection']));
      }
    });
    // The rules saved fill the form once (and again after a save).
    effect(() => {
      if (!this.state.hasValue()) return;
      const { rules } = this.state.value();
      untracked(() => {
        this.saved.set(structuredClone(rules));
        if (!this.loaded()) {
          this.rules.set(structuredClone(rules));
          this.loaded.set(true);
        }
      });
    });
    // Live preview: a while after the last change, when the rules are valid and differ from the saved ones.
    let timer: ReturnType<typeof setTimeout> | undefined;
    effect(() => {
      const rules = this.model();
      const ready = this.changed() && this.valid();
      clearTimeout(timer);
      untracked(() => {
        this.previewRequest?.unsubscribe();
        if (!rules || !ready) {
          this.previewLoading.set(false);
          return;
        }
        this.previewLoading.set(true);
        timer = setTimeout(() => this.loadPreview(rules), PREVIEW_DELAY_MS);
      });
    });
    // The preview sticks under the bar of the points, whose height changes with its width and texts.
    const resize =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(([entry]) =>
            this.budgetHeight.set((entry!.target as HTMLElement).offsetHeight),
          );
    effect((onCleanup) => {
      const bar = this.budgetBar()?.nativeElement;
      if (!bar || !resize) return;
      resize.observe(bar);
      onCleanup(() => resize.unobserve(bar));
    });
    inject(DestroyRef).onDestroy(() => {
      resize?.disconnect();
      clearTimeout(timer);
      this.previewRequest?.unsubscribe();
    });
  }

  /** The sticky bar of the points and its height (px), for the preview sticking under it. */
  private readonly budgetBar = viewChild<ElementRef<HTMLElement>>('budgetBar');
  protected readonly budgetHeight = signal(0);

  hasUnsavedChanges(): boolean {
    return this.changed() && !this.saving();
  }

  protected warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
  }

  // --- editing helpers -----------------------------------------------------

  private update(change: (rules: CwlSelectionRules) => void): void {
    const rules = this.model();
    if (!rules) return;
    const next = structuredClone(rules);
    change(next);
    this.rules.set(next);
    this.restoring.set(false);
  }

  protected toggleTownHall(level: number): void {
    this.update((rules) => {
      const levels = new Set(rules.eligibility.townHalls);
      if (levels.has(level)) levels.delete(level);
      else levels.add(level);
      rules.eligibility.townHalls = [...levels].sort((a, b) => a - b);
    });
  }

  /** Picks the `count` highest town halls of the game. */
  protected pickTopTownHalls(count: number): void {
    this.update((rules) => {
      rules.eligibility.townHalls = Array.from(
        { length: count },
        (_, i) => MAX_TOWN_HALL_LEVEL - count + 1 + i,
      );
    });
  }

  protected hasTownHall(level: number): boolean {
    return this.model()?.eligibility.townHalls.includes(level) ?? false;
  }

  // --- overflow clan's line-up ---------------------------------------------

  /** Name of the clan the overflow line-up is for; `null` when no clan has the `cwlOverflow` role. */
  protected readonly overflowClan = computed(() => {
    const tag = this.state.hasValue() ? this.state.value().overflowClanTag : null;
    return tag ? (this.clans.names().get(tag) ?? tag) : null;
  });
  protected readonly mainClan = computed(() => this.clans.main().name);
  /** Most reserves of the overflow line-up with its starters. */
  protected readonly overflowMaxReserves = computed(() =>
    maxReserves(this.model()?.overflow.starters ?? 15),
  );
  /** Town halls picked for both line-ups: their best players go to the main clan. */
  protected readonly sharedTownHalls = computed(() => {
    const rules = this.model();
    if (!rules?.overflow.enabled) return [];
    return rules.overflow.townHalls.filter((level) => rules.eligibility.townHalls.includes(level));
  });
  /** Choices of what comes after the main clan's starters. */
  protected readonly priorityOptions = computed<SegmentOption<CwlOverflowPriority>[]>(() =>
    OVERFLOW_PRIORITIES.map((priority) => ({
      value: priority,
      label: this.language.t(`cwlRules.overflow.priority.${priority}`, {
        main: this.mainClan(),
        clan: this.overflowClan() ?? '',
      }),
    })),
  );

  protected toggleOverflow(on: boolean): void {
    this.update((rules) => {
      rules.overflow.enabled = on;
    });
  }

  protected toggleOverflowTownHall(level: number): void {
    this.update((rules) => {
      const levels = new Set(rules.overflow.townHalls);
      if (levels.has(level)) levels.delete(level);
      else levels.add(level);
      rules.overflow.townHalls = [...levels].sort((a, b) => a - b);
    });
  }

  protected hasOverflowTownHall(level: number): boolean {
    return this.model()?.overflow.townHalls.includes(level) ?? false;
  }

  /** Switches the overflow line-up between 15 and 30 starters, reserves as for the main one. */
  protected setOverflowStarters(value: CwlLineupStarters | undefined): void {
    if (!value) return;
    this.update((rules) => {
      const { starters, reserves } = rules.overflow;
      if (starters === value) return;
      rules.overflow.starters = value;
      rules.overflow.reserves =
        reserves === DEFAULT_RESERVES[starters]
          ? DEFAULT_RESERVES[value]
          : Math.min(reserves, maxReserves(value));
    });
  }

  protected setOverflowPriority(value: CwlOverflowPriority | undefined): void {
    if (!value) return;
    this.update((rules) => {
      rules.overflow.priority = value;
    });
  }

  protected toggleRole(role: CwlApiRole): void {
    this.update((rules) => {
      const roles = new Set(rules.penalties.newcomerRoles);
      if (roles.has(role)) roles.delete(role);
      else roles.add(role);
      rules.penalties.newcomerRoles = API_ROLES.filter((r) => roles.has(r));
    });
  }

  protected hasRole(role: CwlApiRole): boolean {
    return this.model()?.penalties.newcomerRoles.includes(role) ?? false;
  }

  /** Choices of the starters of the line-up: 15 or 30. */
  protected readonly startersOptions = computed<SegmentOption<CwlLineupStarters>[]>(() =>
    LINEUP_STARTERS.map((n) => ({ value: n, label: `${n}` })),
  );
  /** Most reserves with the starters picked. */
  protected readonly maxReserves = computed(() => maxReserves(this.model()?.lineup.starters ?? 15));

  /**
   * Switches between 15 and 30 starters: reserves left as the default of the old size take the new
   * one (3 ↔ 5); reserves picked by hand stay, within the new most.
   */
  protected setStarters(value: CwlLineupStarters | undefined): void {
    if (!value) return;
    this.update((rules) => {
      const { starters, reserves } = rules.lineup;
      if (starters === value) return;
      rules.lineup = {
        starters: value,
        reserves:
          reserves === DEFAULT_RESERVES[starters]
            ? DEFAULT_RESERVES[value]
            : Math.min(reserves, maxReserves(value)),
      };
    });
  }

  /** Choices of the attacks needed in every regular war: none, one, both. */
  protected readonly attacksPerWarOptions = computed<SegmentOption<number>[]>(() =>
    [0, 1, 2].map((n) => ({
      value: n,
      label: this.language.t(`cwlRules.eligibility.attacksPerWar.${n}`),
      shortLabel: this.language.t(`cwlRules.eligibility.attacksPerWarShort.${n}`),
    })),
  );

  protected setMinWarAttacks(value: number | undefined): void {
    this.update((rules) => {
      rules.eligibility.minWarAttacks = value ?? 0;
    });
  }

  /** Turns the limit of the league attacks missed on (1 by default) or off. */
  protected toggleMissedLimit(on: boolean): void {
    this.update((rules) => {
      rules.eligibility.maxCwlMissedAttacks = on ? 1 : null;
    });
  }

  protected setMissedLimit(value: string): void {
    const number = Math.round(Number(value));
    if (!Number.isFinite(number)) return;
    this.update((rules) => {
      const { min: low, max: high } = RULE_LIMITS.cwlAttacks;
      rules.eligibility.maxCwlMissedAttacks = Math.min(high, Math.max(low, number));
    });
  }

  /** Points of a graded commendation at its best medal, times the medals counted. */
  protected gradedMax(type: CwlGradedBonusType): number {
    const bonus = this.model()?.commendations[type];
    return bonus ? Math.max(bonus.bronze, bonus.silver, bonus.gold, 0) * bonus.maxCount : 0;
  }

  protected singleMax(type: CwlSingleBonusType): number {
    const bonus = this.model()?.commendations[type];
    return bonus ? Math.max(0, bonus.points) * bonus.maxCount : 0;
  }

  protected leagueImage(id: number | null): string | null {
    return leagueTierImage(id);
  }

  /** The best league band: it is the one that counts in the total. */
  protected isBestLeague(band: CwlLeagueBand): boolean {
    const league = this.model()?.league;
    if (!league) return false;
    const best = Math.max(...Object.values(league));
    return best > 0 && league[band] === best;
  }

  // --- actions -------------------------------------------------------------

  /** Puts the original rules in the form (saved only with "Save"). */
  protected restoreDefaults(): void {
    if (!this.state.hasValue()) return;
    this.rules.set(structuredClone(this.state.value().defaults));
    this.restoring.set(true);
  }

  /** Back to the rules saved. */
  protected discard(): void {
    const saved = this.saved();
    if (saved) this.rules.set(structuredClone(saved));
    this.restoring.set(false);
  }

  protected save(): void {
    const rules = this.model();
    if (!rules || !this.valid() || this.saving()) return;
    this.saving.set(true);
    this.service.saveRules(rules, this.restoring() && this.isDefault()).subscribe({
      next: (state) => {
        this.saving.set(false);
        this.restoring.set(false);
        this.saved.set(structuredClone(state.rules));
        this.rules.set(structuredClone(state.rules));
        this.state.set(state);
        this.current.reload();
        this.preview.set(null);
        this.toaster.success(this.language.t('SUCCESS.CWL_RULES_SAVED'));
      },
      error: (error: unknown) => {
        this.saving.set(false);
        const [first] = [...backendErrors(error).general, ...backendErrors(error).fields];
        if (first) {
          this.toaster.error(this.language.t(first.key, first.params));
        }
      },
    });
  }

  private loadPreview(rules: CwlSelectionRules): void {
    this.previewRequest?.unsubscribe();
    this.previewRequest = this.service.previewRules(rules).subscribe({
      next: (ranking) => {
        this.preview.set(ranking);
        this.previewFailed.set(false);
        this.previewLoading.set(false);
      },
      error: () => {
        this.previewFailed.set(true);
        this.previewLoading.set(false);
      },
    });
  }

  // --- texts ---------------------------------------------------------------

  protected statusLabel(status: CwlSelectionStatus): string {
    return this.language.t(`cwlSelection.statuses.${status}`);
  }

  protected changeText(change: CwlRulesState['history'][number]['changes'][number]): string {
    return describeChange(change, (key, params) => this.language.t(key, params));
  }

  protected trackMove(_: number, move: PreviewMove): string {
    return move.tag;
  }

  protected playerOf(move: PreviewMove): Pick<CwlSelectionPlayer, 'tag' | 'name'> {
    return { tag: move.tag, name: move.name };
  }
}

/** Stand-in of the form until the rules load (never shown). */
const EMPTY_RULES: CwlSelectionRules = {
  lineup: { starters: 15, reserves: 0 },
  overflow: { enabled: false, starters: 15, reserves: 0, townHalls: [], priority: 'mainReserves' },
  eligibility: {
    townHalls: [],
    minWarAttacks: 0,
    warPreferenceIn: false,
    maxCwlMissedAttacks: null,
  },
  attackQuality: { starsShare: 0 },
  cwl: {
    allAttacks: 0,
    striker: { bronze: 0, silver: 0, gold: 0 },
    performance: 0,
    fullConfidenceAttacks: 0,
  },
  commendations: Object.fromEntries([
    ...GRADED_BONUS_TYPES.map((t) => [t, { bronze: 0, silver: 0, gold: 0, maxCount: 1 }]),
    ...SINGLE_BONUS_TYPES.map((t) => [t, { points: 0, maxCount: 1 }]),
  ]) as CwlSelectionRules['commendations'],
  war: { points: 0, windowDays: 90, qualityShare: 0, fullConfidenceAttacks: 0 },
  heroes: { points: 0, levelsShare: 0 },
  townHall: { points: 0 },
  league: Object.fromEntries(LEAGUE_BANDS.map((b) => [b.band, 0])) as CwlSelectionRules['league'],
  penalties: {
    missedAttack: 0,
    missedAttacksMax: 0,
    newcomer: 0,
    newcomerDays: 1,
    newcomerRoles: [],
  },
};
