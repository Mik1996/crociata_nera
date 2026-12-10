import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LocalNumberPipe } from '../../../core/i18n/locale-pipes';
import { PlayerProfile, PlayerUnit } from '../../../core/models';
import { Icon } from '../../../shared/components/icon/icon';
import { Meter } from '../../../shared/components/meter/meter';

/** Progress of one group of units: levels reached out of the game's highest levels. */
export interface ProgressRow {
  /** Id of the matching card of the Army tab (`army-<id>`). */
  id: string;
  /** Translation key of the group. */
  title: string;
  /** Sum of the levels (each capped at its highest). */
  levels: number;
  /** Sum of the highest levels. */
  max: number;
  /** Rounded percentage of `levels` out of `max`. */
  percent: number;
  maxed: number;
  total: number;
}

/**
 * Progress of the home village by group (heroes, equipment, troops, spells, pets, siege machines),
 * and overall: the levels of the units out of the highest levels of the game (the API gives no
 * Town Hall caps). Super troops follow their base troop and squads are TH19 only: both left out.
 */
export function villageProgress(p: PlayerProfile): { rows: ProgressRow[]; overall: ProgressRow } {
  const groups: [string, string, PlayerUnit[]][] = [
    ['heroes', 'player.heroes', p.heroes],
    ['heroEquipment', 'player.heroEquipment', p.heroEquipment],
    ['troops', 'player.troops', p.troops],
    ['spells', 'player.spells', p.spells],
    ['pets', 'player.pets', p.pets],
    ['siegeMachines', 'player.siegeMachines', p.siegeMachines],
  ];
  const rows = groups.map(([id, title, units]) => row(id, title, units)).filter((r) => r.total > 0);
  return {
    rows,
    overall: row(
      'overall',
      'player.progress.overall',
      groups.flatMap(([, , units]) => units),
    ),
  };
}

function row(id: string, title: string, units: PlayerUnit[]): ProgressRow {
  const counted = units.filter((u) => u.maxLevel > 0);
  const levels = counted.reduce((sum, u) => sum + Math.min(u.level, u.maxLevel), 0);
  const max = counted.reduce((sum, u) => sum + u.maxLevel, 0);
  return {
    id,
    title,
    levels,
    max,
    percent: max ? Math.round((levels / max) * 100) : 0,
    maxed: counted.filter((u) => u.level >= u.maxLevel).length,
    total: counted.length,
  };
}

/** "Village progress" card of the Profile tab: a bar per group, each opening its Army section. */
@Component({
  selector: 'crn-player-progress',
  imports: [TranslatePipe, LocalNumberPipe, Meter, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './player-progress.html',
  styleUrl: './player-progress.scss',
})
export class PlayerProgress {
  readonly profile = input.required<PlayerProfile>();
  /** A group was chosen: the page opens its card in the Army tab. */
  readonly openSection = output<string>();

  protected readonly progress = computed(() => villageProgress(this.profile()));
}
