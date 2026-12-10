import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatTabGroup, MatTabsModule } from '@angular/material/tabs';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { GAME_ICONS } from '../../core/game/game-assets';
import {
  EQUIPMENT_HERO,
  EQUIPMENT_RARITY_ORDER,
  EquipmentRarity,
  equipmentRarity,
  HOME_HERO_ORDER,
  unitIcon,
} from '../../core/game/units';
import { LanguageService } from '../../core/i18n/language.service';
import { LocalNumberPipe } from '../../core/i18n/locale-pipes';
import { PlayerProfile, PlayerUnit } from '../../core/models';
import { CommendationService } from '../../core/services/commendation.service';
import { PlayerService } from '../../core/services/player.service';
import { CollapsibleCard } from '../../shared/components/collapsible-card/collapsible-card';
import { Icon } from '../../shared/components/icon/icon';
import { LoadState } from '../../shared/components/load-state/load-state';
import { ScrollFade } from '../../shared/directives/scroll-fade';
import { SwipeTabs } from '../../shared/directives/swipe-tabs';
import { LevelBadge } from '../../shared/game/level-badge';
import { UnitNamePipe } from '../../shared/game/unit-name.pipe';
import { UnitTile } from '../../shared/game/unit-tile';
import { KpiCard } from '../../shared/components/kpi-card/kpi-card';
import { PlayerBanner } from './components/player-banner';
import { PlayerProgress } from './components/player-progress';
import { PlayerCommendations } from './components/player-commendations';
import { PlayerWarStats } from './components/player-war-stats';

interface ArmySection {
  /** Id of the card (`army-<id>`), opened from the progress of the Profile tab. */
  id: string;
  /** Translation key of the section title. */
  title: string;
  units: (PlayerUnit & { active?: boolean })[];
  /** Squads: green tiles. */
  squad?: boolean;
  /** Hero equipment only: the pieces grouped by the hero who wears them. */
  heroes?: EquipmentGroup[];
}

type RatedUnit = PlayerUnit & { rarity: EquipmentRarity };

interface EquipmentGroup {
  /** Hero name as the API gives it; `null` for pieces of no known hero. */
  hero: string | null;
  icon?: string;
  /** Common first, then epic, then legendary. */
  units: RatedUnit[];
  /** Columns of the two-row grid. */
  columns: number;
}

/**
 * Hero equipment grouped by hero, in the game's hero order, each group sorted by rarity. A piece
 * missing from `EQUIPMENT_HERO` (released after this code) goes to the hero wearing it, else to a
 * last group without hero.
 */
export function groupEquipment(p: PlayerProfile): EquipmentGroup[] {
  const worn = new Map(p.heroes.flatMap((h) => h.equipment.map((e) => [e.name, h.name] as const)));
  const byHero = new Map<string | null, RatedUnit[]>();
  for (const unit of p.heroEquipment) {
    const hero = EQUIPMENT_HERO[unit.name] ?? worn.get(unit.name) ?? null;
    const units = byHero.get(hero) ?? [];
    units.push({ ...unit, rarity: equipmentRarity(unit.maxLevel) });
    byHero.set(hero, units);
  }
  const rank = (name: string | null) => {
    const i = name === null ? -1 : HOME_HERO_ORDER.indexOf(name);
    return i < 0 ? HOME_HERO_ORDER.length + (name === null ? 1 : 0) : i;
  };
  return [...byHero.entries()]
    .sort(([a], [b]) => rank(a) - rank(b))
    .map(([hero, units]) => ({
      hero,
      icon: hero ? unitIcon('home', hero) : undefined,
      units: units
        .map((unit, index) => ({ unit, index }))
        .sort(
          (a, b) =>
            EQUIPMENT_RARITY_ORDER.indexOf(a.unit.rarity) -
              EQUIPMENT_RARITY_ORDER.indexOf(b.unit.rarity) || a.index - b.index,
        )
        .map(({ unit }) => unit),
      columns: Math.max(1, Math.ceil(units.length / 2)),
    }));
}

/** Player page in the style of the game profile: banner plus Profile, Army, Achievements, Wars and Commendations tabs. */
@Component({
  selector: 'crn-player-detail-page',
  imports: [
    TranslatePipe,
    LocalNumberPipe,
    RouterLink,
    MatButtonModule,
    Icon,
    MatTabsModule,
    LoadState,
    CollapsibleCard,
    UnitTile,
    UnitNamePipe,
    LevelBadge,
    PlayerBanner,
    PlayerProgress,
    KpiCard,
    PlayerWarStats,
    PlayerCommendations,
    ScrollFade,
    SwipeTabs,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page--fill' },
  templateUrl: './player-detail-page.html',
  styleUrl: './player-detail-page.scss',
})
export class PlayerDetailPage {
  private readonly players = inject(PlayerService);
  private readonly commendationService = inject(CommendationService);

  /** Route parameter `:tag` (bound automatically by the router, already decoded). */
  readonly tag = input.required<string>();

  protected readonly icons = GAME_ICONS;

  /**
   * Tab changed while the tab bar is stuck to the top: brings the scroll back to the start of the
   * new tab, which would otherwise open halfway down (at the old tab's scroll position).
   */
  protected keepTabStart(scroller: HTMLElement, tabs: MatTabGroup): void {
    const group = tabs._elementRef.nativeElement as HTMLElement;
    const tabStart =
      scroller.scrollTop + group.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    if (scroller.scrollTop > tabStart) scroller.scrollTop = tabStart;
  }

  protected readonly profileResource = rxResource({
    params: () => this.tag(),
    stream: ({ params }) => this.players.getPlayerProfile(params),
  });
  protected readonly statsResource = rxResource({
    params: () => this.tag(),
    stream: ({ params }) => this.players.getPlayerStats(params),
  });

  protected readonly commendationsResource = rxResource({
    params: () => this.tag(),
    stream: ({ params }) => this.commendationService.forPlayer(params),
  });

  protected readonly profile = computed(() =>
    this.profileResource.hasValue() ? this.profileResource.value() : null,
  );
  protected readonly stats = computed(() =>
    this.statsResource.hasValue() ? this.statsResource.value() : null,
  );
  /** Commendations are a bonus: while loading or on error the banner simply shows none. */
  protected readonly commendations = computed(() =>
    this.commendationsResource.hasValue() ? this.commendationsResource.value() : null,
  );

  /** Army sections after the heroes (equipment first); empty groups are hidden. */
  protected readonly army = computed<ArmySection[]>(() => {
    const p = this.profile();
    if (!p) return [];
    const sections: Omit<ArmySection, 'id'>[] = [
      { title: 'player.heroEquipment', units: p.heroEquipment, heroes: groupEquipment(p) },
      { title: 'player.troops', units: p.troops },
      { title: 'player.superTroops', units: p.superTroops },
      { title: 'player.spells', units: p.spells },
      { title: 'player.pets', units: p.pets },
      { title: 'player.squads', units: p.squads, squad: true },
      { title: 'player.siegeMachines', units: p.siegeMachines },
      { title: 'player.builderHeroes', units: p.builderBaseHeroes },
      { title: 'player.builderTroops', units: p.builderBaseTroops },
    ];
    return sections
      .filter((s) => s.units.length > 0)
      .map((s) => ({ ...s, id: s.title.slice('player.'.length) }));
  });

  private readonly language = inject(LanguageService);
  private readonly document = inject(DOCUMENT);

  /** Tab shown; the Profile tab opens the Wars and Army tabs from its cards. */
  protected readonly selectedTab = signal(0);
  protected readonly warsTab = 2;
  private readonly armyTab = 3;

  /** Opens the Army tab on the card of a group (`army-<id>`), open and scrolled into view. */
  protected openArmySection(id: string): void {
    this.selectedTab.set(this.armyTab);
    let frames = 0;
    // The tab body is created when the tab is shown: wait for the card a few frames at most.
    const reveal = () => {
      const card = this.document.getElementById(`army-${id}`);
      if (!card) {
        if (++frames < 60) requestAnimationFrame(reveal);
        return;
      }
      const details = card.querySelector('details');
      if (details) details.open = true;
      card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    requestAnimationFrame(reveal);
  }

  /** Best and previous Legend League seasons, with their month in the page's language. */
  protected readonly legendSeasons = computed(() => {
    const p = this.profile();
    const locale = this.language.current();
    const month = (id?: string) => {
      const match = /^(\d{4})-(\d{2})$/.exec(id ?? '');
      if (!match) return null;
      const date = new Date(Date.UTC(+match[1], +match[2] - 1, 1));
      return new Intl.DateTimeFormat(locale, {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(date);
    };
    return [
      { label: 'player.records.legendBest', season: p?.legendBestSeason },
      { label: 'player.records.legendPrevious', season: p?.legendPreviousSeason },
    ]
      .filter((s) => !!s.season)
      .map(({ label, season }) => ({
        label,
        trophies: season!.trophies,
        rank: season!.rank,
        month: month(season!.id),
      }));
  });

  /** Rarity of a piece of equipment, for the colour of its tile. */
  protected readonly rarity = equipmentRarity;

  /** Share of maxed units, per section. */
  protected maxedCount(units: PlayerUnit[]): number {
    return units.filter((u) => u.level >= u.maxLevel).length;
  }

  protected readonly achievementsDone = computed(
    () => this.profile()?.achievements.filter((a) => a.stars >= 3).length ?? 0,
  );
  /** Incomplete achievements first, then the completed ones. */
  protected readonly achievements = computed(() =>
    [...(this.profile()?.achievements ?? [])].sort(
      (a, b) => Number(a.stars >= 3) - Number(b.stars >= 3),
    ),
  );

  protected readonly starSlots = [0, 1, 2];

  protected percent(value: number, max: number): number {
    return max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  }
}
