import { CdkDrag, CdkDragDrop, CdkDragPlaceholder, CdkDropList } from '@angular/cdk/drag-drop';
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import {
  BackendMessage,
  CwlLineup,
  CwlLineups,
  CwlSelection,
  CwlSelectionPlayer,
  CwlSquad,
} from '../../../core/backend/backend-api.types';
import { backendErrors } from '../../../core/backend/backend-errors';
import { CwlSelectionService } from '../../../core/backend/cwl-selection.service';
import { AllianceClans } from '../../../core/clans/alliance-clans';
import { SiteClan } from '../../../core/clans/site-clan';
import { LanguageService } from '../../../core/i18n/language.service';
import { LocalNumberPipe } from '../../../core/i18n/locale-pipes';
import { takesSlot } from '../../../core/utils/cwl-lineups';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { Icon } from '../../../shared/components/icon/icon';
import { ClanLook } from '../../../shared/directives/clan-look';
import { TownHallIcon } from '../../../shared/game/town-hall-icon';

export interface SelectionDecisionData {
  season: string;
  /** The season as the page shows it (`Dicembre 2026`). */
  label: string;
  /**
   * `close`: closes the open selection (both line-ups can be changed by hand first); `reopen`;
   * `lineup`: picks again one line-up (`squad`) of a closed selection.
   */
  action: 'close' | 'reopen' | 'lineup';
  /**
   * Closing or `lineup`: the ranking as the page shows it now, whose line-ups can be changed by hand
   * before confirming. Left out: the line-ups are the ranking's, unchanged.
   */
  players?: readonly CwlSelectionPlayer[];
  /** Starters the main clan's line-up must have (15 or 30). */
  starters?: number;
  /** The overflow clan's line-up (its clan and starters); `null` or left out: none. */
  overflow?: { clanTag: string; starters: number } | null;
  /** `lineup`: the line-up picked again. */
  squad?: CwlSquad;
}

/** A place in the line-ups: starter or reserve of one of them, or out. */
export type Place = `${CwlSquad}:starter` | `${CwlSquad}:reserve` | 'bench';

/** A column of the board: one place and the players in it. */
interface Lane {
  place: Place;
  squad: CwlSquad | null;
  status: 'starter' | 'reserve' | 'bench';
}

/** The place of a player as the ranking gives it. */
const placeOf = (p: CwlSelectionPlayer): Place =>
  p.squad && (p.status === 'starter' || p.status === 'reserve') ? `${p.squad}:${p.status}` : 'bench';

/**
 * Confirms closing the open selection of the CWL line-up (its ranking is frozen, the drafts of the
 * announcements are prepared, the next season opens), opening a closed one again, or picking again
 * one line-up of a closed selection.
 *
 * Closing and `lineup` show a board: a column for the starters and one for the reserves of each
 * line-up (in its clan's colours) and one for the eligible players left out, as the ranking places
 * them now. Players are dragged between the columns (or moved with their "⋮" menu, on phones and from
 * the keyboard), to either line-up whatever their town halls (a starter of one clan may start or sit
 * in reserve for the other); every column keeps the order of the ranking. Confirming waits, saying why, until every line-up has exactly as many starters as
 * the rules say (15 or 30 each: the backend refuses to close an incomplete one); reserves are free.
 * Closing sends only the line-ups changed (the backend fills the others); the changes live only in
 * the frozen ranking (reopening drops them). Closes with the selection as the backend returns it.
 */
@Component({
  selector: 'crn-selection-decision-dialog',
  imports: [
    TranslatePipe,
    NgTemplateOutlet,
    ConfirmDialog,
    MatButtonModule,
    MatMenuModule,
    MatTooltipModule,
    CdkDropList,
    CdkDrag,
    CdkDragPlaceholder,
    ClanLook,
    Icon,
    TownHallIcon,
    LocalNumberPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './selection-decision-dialog.html',
  styleUrl: './selection-decision-dialog.scss',
})
export class SelectionDecisionDialog {
  protected readonly data = inject<SelectionDecisionData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<SelectionDecisionDialog, CwlSelection>>(MatDialogRef);
  private readonly service = inject(CwlSelectionService);
  private readonly clans = inject(AllianceClans);
  private readonly language = inject(LanguageService);

  protected readonly busy = signal(false);
  protected readonly errors = signal<BackendMessage[]>([]);

  /** The line-ups this dialog changes: both when closing (one without an overflow clan), or the one picked. */
  protected readonly squads: readonly CwlSquad[] =
    this.data.action === 'lineup'
      ? [this.data.squad ?? 'main']
      : this.data.overflow
        ? ['main', 'overflow']
        : ['main'];
  /** Two line-ups: their places say whose they are. */
  protected readonly twoSquads = this.squads.length > 1;

  /** The columns: starters and reserves of each line-up, then the players left out. */
  protected readonly lanes: readonly Lane[] = [
    ...this.squads.flatMap((squad) =>
      (['starter', 'reserve'] as const).map((status) => ({
        place: `${squad}:${status}` as Place,
        squad,
        status,
      })),
    ),
    { place: 'bench', squad: null, status: 'bench' },
  ];

  /**
   * Ids of the columns' drop lists, each connected to all the others (the columns are drawn by a
   * template declared outside the board, so a `cdkDropListGroup` there would not reach them).
   */
  protected readonly laneIds = this.lanes.map((lane) => this.laneId(lane.place));

  /**
   * The players who can take a slot (neither excluded nor ineligible), whatever their town halls: by
   * hand any of them may join either line-up. Picking one line-up again leaves out who is in the
   * other. Best first.
   */
  protected readonly candidates = (this.data.action === 'reopen' ? [] : (this.data.players ?? []))
    .filter((p) => takesSlot(p))
    .filter((p) => !p.squad || this.squads.includes(p.squad));

  /** The place the ranking gives each candidate. */
  private readonly ranked = new Map(this.candidates.map((p) => [p.tag, placeOf(p)]));
  /** The place chosen for each candidate (the ranking's until changed). */
  protected readonly picks = signal<ReadonlyMap<string, Place>>(this.ranked);

  /** The players of each column, in the order of the ranking. */
  protected readonly lanePlayers = computed(() => {
    const picks = this.picks();
    const lanes = new Map<Place, CwlSelectionPlayer[]>(this.lanes.map((lane) => [lane.place, []]));
    for (const p of this.candidates) lanes.get(picks.get(p.tag)!)?.push(p);
    return lanes;
  });

  /** Line-ups whose players or places changed. */
  protected readonly changedSquads = computed(() =>
    this.squads.filter((squad) =>
      this.candidates.some((p) => {
        const before = this.ranked.get(p.tag)!;
        const now = this.picks().get(p.tag)!;
        return before !== now && (before.startsWith(squad) || now.startsWith(squad));
      }),
    ),
  );
  protected readonly changed = computed(() => this.changedSquads().length > 0);

  /** Starters still missing (positive) or too many (negative) in each line-up. */
  protected readonly missing = computed(
    () =>
      new Map(
        this.squads.map((squad) => [
          squad,
          this.requiredStarters(squad) - this.lanePlayers().get(`${squad}:starter`)!.length,
        ]),
      ),
  );
  /** Line-ups without exactly as many starters as the rules say. */
  protected readonly wrongSquads = computed(() =>
    this.squads.filter((squad) => this.missing().get(squad) !== 0),
  );
  /**
   * It can be confirmed: every line-up has as many starters as it needs (reserves are free);
   * picking one line-up again needs a change. Without the ranking (no board) the backend decides.
   */
  protected readonly complete = computed(
    () =>
      (!this.candidates.length || !this.wrongSquads().length) &&
      (this.data.action !== 'lineup' || this.changed()),
  );
  /** Why confirming waits; `null` when it does not. */
  protected readonly disabledReason = computed(() => {
    if (!this.candidates.length) return null;
    const reasons = this.wrongSquads().map((squad) =>
      this.language.t('cwlSelection.lineupEditor.incomplete', {
        clan: this.squadName(squad),
        n: this.lanePlayers().get(`${squad}:starter`)!.length,
        required: this.requiredStarters(squad),
      }),
    );
    return reasons.length ? reasons.join(' ') : null;
  });

  /** Starters of all the line-ups of the dialog together. */
  protected readonly totalStarters = this.squads.reduce(
    (total, squad) => total + this.requiredStarters(squad),
    0,
  );
  /** The line-ups cannot be completed here: fewer players than starters, all of them together. */
  protected readonly short = this.candidates.length > 0 && this.candidates.length < this.totalStarters;

  /** Starters a line-up must have. */
  protected requiredStarters(squad: CwlSquad): number {
    return squad === 'main' ? (this.data.starters ?? 15) : (this.data.overflow?.starters ?? 15);
  }

  /** The clan of a line-up, for its colours. */
  protected squadLook(squad: CwlSquad | null): SiteClan | undefined {
    if (!squad) return undefined;
    return squad === 'overflow' && this.data.overflow
      ? this.clans.byTag(this.data.overflow.clanTag)
      : this.clans.main();
  }

  /** Name of the clan of a line-up. */
  protected squadName(squad: CwlSquad): string {
    return squad === 'overflow' && this.data.overflow
      ? this.clanName(this.data.overflow.clanTag)
      : this.clans.main().name;
  }

  protected clanName(tag: string): string {
    return this.clans.names().get(tag) ?? tag;
  }

  /** "Titolare" or, with two line-ups, "Titolare · Crociata Rossa". */
  protected placeLabel(place: Place): string {
    const [squad, status] = place === 'bench' ? [null, 'bench'] : place.split(':');
    const label = this.language.t('cwlSelection.statuses.' + status);
    return squad && this.twoSquads ? `${label} · ${this.squadName(squad as CwlSquad)}` : label;
  }

  /** The place the ranking gave a candidate. */
  protected rankedPlace(tag: string): Place {
    return this.ranked.get(tag)!;
  }

  /** The id of a column's drop list. */
  protected laneId(place: Place): string {
    return 'lane-' + place.replace(':', '-');
  }

  /** The places of the "⋮" menu of a candidate: every column but the one it is in. */
  protected movesOf(p: CwlSelectionPlayer): Place[] {
    const now = this.picks().get(p.tag);
    return this.lanes.map((lane) => lane.place).filter((place) => place !== now);
  }

  protected dropped(event: CdkDragDrop<Place, Place, CwlSelectionPlayer>): void {
    if (event.container === event.previousContainer) return;
    this.pick(event.item.data.tag, event.container.data);
  }

  protected pick(tag: string, place: Place): void {
    if (this.busy()) return;
    this.picks.update((picks) => new Map(picks).set(tag, place));
  }

  /** Back to the ranking's line-ups. */
  protected reset(): void {
    this.picks.set(this.ranked);
  }

  protected submit(): void {
    if (this.busy() || (this.data.action !== 'reopen' && !this.complete())) return;
    this.busy.set(true);
    this.errors.set([]);
    const { season, action } = this.data;
    const request =
      action === 'close'
        ? this.service.close(season, this.lineups())
        : action === 'lineup'
          ? this.service.updateLineup(season, this.squads[0]!, this.lineup(this.squads[0]!))
          : this.service.reopen(season);
    request.subscribe({
      next: (selection) => this.ref.close(selection),
      error: (error: unknown) => {
        const { fields, general } = backendErrors(error);
        this.errors.set([...general, ...fields]);
        this.busy.set(false);
      },
    });
  }

  /** The line-ups changed by hand (the others are the ranking's). */
  private lineups(): CwlLineups {
    return Object.fromEntries(this.changedSquads().map((squad) => [squad, this.lineup(squad)]));
  }

  /** A line-up as picked, in the order of the ranking. */
  private lineup(squad: CwlSquad): CwlLineup {
    const lanes = this.lanePlayers();
    const tags = (place: Place) => lanes.get(place)!.map((p) => p.tag);
    return { starters: tags(`${squad}:starter`), reserves: tags(`${squad}:reserve`) };
  }
}
