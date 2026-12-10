import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { EquipmentRarity } from '../../core/game/units';
import { PlayerUnit } from '../../core/models';
import { LevelBadge } from './level-badge';
import { UnitNamePipe } from './unit-name.pipe';
import { initials } from '../../core/utils/initials';

/**
 * Game-style unit card: icon on a dark tile with the level badge in the corner
 * (gold when the unit is maxed), on the colour of its rarity for hero equipment. Falls back to the initials when no icon is available.
 */
@Component({
  selector: 'crn-unit-tile',
  imports: [MatTooltipModule, TranslatePipe, LevelBadge, UnitNamePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'listitem',
    '[class.unit--max]': 'maxed()',
    '[class.unit--small]': 'small()',
    '[class.unit--inactive]': 'inactive()',
    '[class.unit--squad]': 'squad()',
    '[class.unit--common]': "rarity() === 'common'",
    '[class.unit--epic]': "rarity() === 'epic'",
    '[class.unit--legendary]': "rarity() === 'legendary'",
  },
  templateUrl: './unit-tile.html',
  styleUrl: './unit-tile.scss',
})
export class UnitTile {
  readonly unit = input.required<PlayerUnit>();
  readonly small = input(false);
  readonly inactive = input(false);
  /** Squads have a green tile (the other units a dark blue one). */
  readonly squad = input(false);
  /** Hero equipment: background of its rarity (blue common, purple epic, yellow legendary). */
  readonly rarity = input<EquipmentRarity | null>(null);

  protected readonly maxed = computed(() => this.unit().level >= this.unit().maxLevel);
  protected readonly rarityLabel = computed(() => `player.rarity.${this.rarity()}`);
  protected readonly initials = computed(() => initials(this.unit().name));
}
