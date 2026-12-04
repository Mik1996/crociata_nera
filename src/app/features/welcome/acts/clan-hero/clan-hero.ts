import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AllianceClans } from '../../../../core/clans/alliance-clans';
import { SiteClan } from '../../../../core/clans/site-clan';
import { Clan } from '../../../../core/models';
import { Icon } from '../../../../shared/components/icon/icon';
import { Mascot } from '../../../../shared/components/mascot/mascot';
import { clanLookClasses, clanLookColors } from '../../../../shared/directives/clan-look';
import { ScrollyAct } from '../../../../shared/scrolly/scrolly-act';
import { SiteIdentity } from '../../../../core/site/site-identity';

/** Progress from which the motto and the call to action are visible (see `--finale` in the styles). */
const FINALE_AT = 0.6;

/**
 * Pinned stage presenting a clan of the alliance: the flaming name and the badge under a dusk sky;
 * scrolling, the badge settles as a crest, the clan's mascot rises from the fog among the ruins
 * and the clan motto appears with a call to action. Used by the prologue (the main clan) and by
 * the acts of the allied clans, each in its own tones (the `--cn-look-*` tokens of its look).
 *
 * Must be the only content of a {@link ScrollyAct} host: it renders the act's stage.
 */
@Component({
  selector: 'crn-clan-hero',
  imports: [NgTemplateOutlet, Icon, TranslatePipe, Mascot],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './clan-hero.html',
  styleUrl: './clan-hero.scss',
  host: {
    '[class]': 'lookClasses()',
    '[style.--cn-look-base]': 'lookColors()?.base ?? null',
    '[style.--cn-look-accent]': 'lookColors()?.accent ?? null',
  },
})
export class ClanHero {
  private readonly clans = inject(AllianceClans);

  /** Data of the clan in the game. */
  readonly clan = input.required<Clan>();
  /** The clan of the alliance: colours, crest and mascot; the main clan without it. */
  readonly site = input<SiteClan | null>(null);
  protected readonly shown = computed(() => this.site() ?? this.clans.main());
  protected readonly lookClasses = computed(() => clanLookClasses(this.shown()));
  protected readonly lookColors = computed(() => clanLookColors(this.shown()));
  /** `h1` for the clan of the site, `h2` for the others. */
  readonly headingLevel = input<1 | 2>(2);
  readonly titleId = input.required<string>();
  /** Line above the name (e.g. "Act VI · Allied clan"). */
  readonly kicker = input<string | null>(null);
  readonly ctaLabel = input.required<string>();
  readonly ctaHref = input.required<string>();
  /** The call to action opens another site (the game) in a new tab. */
  readonly ctaExternal = input(false);
  /** "Scroll" hint at the bottom, for the first act. */
  readonly hint = input(false);
  /** First act on screen: pictures loaded at once. */
  readonly priority = input(false);
  readonly cta = output<Event>();

  /** Official badge failed to load: the heraldic placeholder is shown instead. */
  protected readonly badgeFailed = signal(false);
  /** Logo of the clan, shown when its official badge is missing or fails to load. */
  private readonly buildCrest = inject(SiteIdentity).crest.src;
  protected readonly crestUrl = computed(() => this.shown().crest?.src ?? this.buildCrest);
  protected readonly crestFailed = signal(false);

  protected readonly embers = Array.from({ length: 14 }, (_, i) => i + 1);

  /** Motto and call to action, faded in late: out of reach (focus, clicks) while invisible. */
  protected readonly finaleShown = signal(false);

  constructor() {
    const stop = inject(ScrollyAct).onFrame((m) => this.finaleShown.set(m.progress >= FINALE_AT));
    inject(DestroyRef).onDestroy(stop);
  }
}
