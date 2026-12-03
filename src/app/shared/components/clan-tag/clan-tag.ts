import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { AllianceClans } from '../../../core/clans/alliance-clans';
import { ClanLook } from '../../directives/clan-look';
import { Tag } from '../tag/tag';

/**
 * The name of a clan of the alliance in a tag of its colours (the "Clan" columns of the tables).
 * A clan the site does not know shows its tag, in the main clan's colours.
 */
@Component({
  selector: 'crn-clan-tag',
  imports: [ClanLook, Tag],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './clan-tag.html',
  styleUrl: './clan-tag.scss',
})
export class ClanTag {
  private readonly clans = inject(AllianceClans);

  /** Tag of the clan in the game. */
  readonly clanTag = input.required<string>();

  protected readonly clan = computed(() => this.clans.byTag(this.clanTag()) ?? null);
}
