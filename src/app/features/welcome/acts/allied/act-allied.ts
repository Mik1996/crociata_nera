import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SiteClan } from '../../../../core/clans/site-clan';
import { clanProfileLink } from '../../../../core/game/clan-link';
import { LanguageService } from '../../../../core/i18n/language.service';
import { Clan } from '../../../../core/models';
import { ScrollyAct } from '../../../../shared/scrolly/scrolly-act';
import { ClanHero } from '../clan-hero/clan-hero';

/**
 * An allied clan (a clan of the alliance other than the main one), presented like the prologue
 * with its own crest, mascot and tones ({@link ClanHero}); the call to action opens the clan in the game.
 */
@Component({
  selector: 'crn-act-allied',
  imports: [TranslatePipe, ClanHero],
  changeDetection: ChangeDetectionStrategy.OnPush,
  hostDirectives: [{ directive: ScrollyAct, inputs: ['actId', 'actLabel', 'actLength'] }],
  templateUrl: './act-allied.html',
  styleUrl: './act-allied.scss',
})
export class ActAllied {
  /** Data of the clan, from the Clash of Clans API. */
  readonly clan = input.required<Clan>();
  readonly allied = input.required<SiteClan>();

  protected readonly act = inject(ScrollyAct);
  private readonly language = inject(LanguageService);

  protected readonly link = computed(() => clanProfileLink(this.clan().tag, this.language.current()));
}
