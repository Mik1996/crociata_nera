import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LoadedAlliedClan } from '../../core/api/allied-clans';
import { AllianceClans } from '../../core/clans/alliance-clans';
import { SiteClan } from '../../core/clans/site-clan';
import { clanProfileLink } from '../../core/game/clan-link';
import { townHallImage } from '../../core/game/units';
import { LanguageService } from '../../core/i18n/language.service';
import { Clan } from '../../core/models';
import { Icon } from '../../shared/components/icon/icon';
import { ClanLook } from '../../shared/directives/clan-look';
import { SiteIdentity } from '../../core/site/site-identity';

/** Clan size limit in Clash of Clans. */
const MAX_MEMBERS = 50;

/** One clan that recruits: open spots, requirements and the in-game link. */
interface Enlistment {
  clan: Clan;
  /** The clan of the alliance: its colours and crest. */
  site: SiteClan;
  /** Crest shown while the official badge is missing or fails to load. */
  crest: string;
  /**
   * Place among the cards side by side: the main clan in the middle, the others alternately on its
   * right and on its left (stacked, the order of the alliance stays, which is the reading order).
   */
  order: number;
  openSlots: number;
  townHallImage?: string;
  joinUrl: string;
}

let nextId = 0;

/**
 * Recruitment pitch and one card per clan of the alliance (the main clan first, then the allied
 * clans, each in its colours): open spots, requirements and the official in-game link that opens the clan profile.
 * Used on the welcome page and on the "Join us" page.
 */
@Component({
  selector: 'crn-recruitment-banner',
  imports: [ClanLook, Icon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './recruitment-banner.html',
  styleUrl: './recruitment-banner.scss',
})
export class RecruitmentBanner {
  /** The main clan. */
  readonly clan = input.required<Clan>();
  /** Allied clans, in display order (those that could not be read are missing). */
  readonly alliedClans = input<readonly LoadedAlliedClan[]>([]);

  private readonly language = inject(LanguageService);
  private readonly clans = inject(AllianceClans);
  /** Crest of a clan without one of its own. */
  private readonly buildCrest = inject(SiteIdentity).crest.src;

  /** Badge URLs that failed to load: a clan falls back to its logo, left out if that fails too. */
  protected readonly failedBadges = signal<ReadonlySet<string>>(new Set());

  protected badgeFailed(url: string): void {
    this.failedBadges.update((failed) => new Set(failed).add(url));
  }

  /** Unique ids: the banner may appear more than once in the app. */
  protected readonly titleId = `recruit-title-${nextId++}`;

  protected readonly enlistments = computed<Enlistment[]>(() => {
    const language = this.language.current();
    const main = this.clans.main();
    const card = (clan: Clan, site: SiteClan, index: number): Enlistment => ({
      clan,
      site,
      crest: site.crest?.src ?? this.buildCrest,
      order: index === 0 ? 0 : index % 2 === 1 ? index : -index,
      openSlots: Math.max(0, MAX_MEMBERS - clan.members.length),
      townHallImage: clan.requiredTownHall ? townHallImage(clan.requiredTownHall) : undefined,
      joinUrl: clanProfileLink(clan.tag, language),
    });
    return [
      card(this.clan(), main, 0),
      ...this.alliedClans().map((s, i) => card(s.clan, s.allied, i + 1)),
    ];
  });

  /** Recruitment is open while at least one of the clans has a free spot. */
  protected readonly open = computed(() => this.enlistments().some((e) => e.openSlots > 0));
}
