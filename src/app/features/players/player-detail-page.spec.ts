import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom, of } from 'rxjs';
import { CocApiService } from '../../core/api/coc-api';
import { provideCocApiTest } from '../../testing/fixtures';
import { PlayerProfile } from '../../core/models';
import { groupEquipment, PlayerDetailPage } from './player-detail-page';

describe('PlayerDetailPage', () => {
  async function render(tag?: string) {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideCocApiTest()] });
    const api = TestBed.inject(CocApiService);
    const member = (await firstValueFrom(api.getClan())).members[0];
    const fixture = TestBed.createComponent(PlayerDetailPage);
    fixture.componentRef.setInput('tag', tag ?? member.tag);
    await fixture.whenStable();
    return { el: fixture.nativeElement as HTMLElement, member, fixture };
  }

  it('shows the game-style banner with name, Town Hall and experience level', async () => {
    const { el, member } = await render();
    expect(el.querySelector('#player-name')?.textContent).toContain(member.name);
    expect(el.querySelector('.banner__th-label')?.textContent).toContain(
      `Municipio ${member.townHall}`,
    );
    expect(el.querySelector('crn-xp-badge')?.getAttribute('aria-label')).toBe(
      `Livello esperienza ${member.expLevel}`,
    );
  });

  it('offers the Profile, Commendations, Wars, Army and Achievements tabs, with heroes first in the army', async () => {
    const { el, fixture } = await render();
    const tabs = Array.from(el.querySelectorAll<HTMLElement>('.mdc-tab'));
    expect(tabs.map((t) => t.textContent?.trim())).toEqual([
      'Profilo',
      'Encomi',
      'Guerre',
      'Esercito',
      'Obiettivi',
    ]);
    expect(el.querySelector('.stat__label')?.textContent).toContain('Stelle di guerra');
    // The profile sums the village up: progress, wars, statistics, records.
    expect(
      Array.from(el.querySelectorAll('crn-collapsible-card h2')).map(
        (h) => h.textContent?.trim().split(' (')[0],
      ),
    ).toEqual(['Progressi del villaggio', 'Riepilogo guerre', 'Statistiche', 'Record']);
    expect(el.querySelectorAll('crn-player-progress .row').length).toBeGreaterThan(0);
    expect(el.querySelector('.hero')).toBeNull();
    el.querySelectorAll<HTMLElement>('.mat-mdc-tab')[3].click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 600)); // the tab body slides in
    await fixture.whenStable();
    const cards = Array.from(el.querySelectorAll('crn-collapsible-card h2'));
    expect(cards.slice(0, 3).map((c) => c.textContent?.trim().split(' (')[0])).toEqual([
      'Eroi',
      'Equipaggiamento eroi',
      'Truppe',
    ]);
    expect(el.querySelectorAll('.hero').length).toBeGreaterThan(0);
    // Hero names come from the API in English and are shown in the language of the page.
    expect(el.querySelector('.hero__name')?.textContent?.trim()).toBe('Re barbaro');
  });

  it('explains when the player is not a clan member', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideCocApiTest()] });
    vi.spyOn(TestBed.inject(CocApiService), 'getPlayer').mockReturnValue(of(null));
    const fixture = TestBed.createComponent(PlayerDetailPage);
    fixture.componentRef.setInput('tag', '#NOPE');
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Giocatore non trovato');
  });
});

describe('groupEquipment', () => {
  const unit = (name: string, maxLevel: number) => ({
    name,
    maxLevel,
    level: 1,
    village: 'home' as const,
  });

  it('groups the pieces by hero in the game order, common before epic before legendary', () => {
    const profile = {
      heroes: [{ ...unit('Archer Queen', 100), equipment: [unit('Brand New Arrow', 27)] }],
      heroEquipment: [
        unit('Blizzard Axe', 33),
        unit('Giant Gauntlet', 27),
        unit('Archer Puppet', 18),
        unit('Barbarian Puppet', 18),
        unit('Brand New Arrow', 27),
        unit('Mystery Item', 18),
      ],
    } as unknown as PlayerProfile;

    const groups = groupEquipment(profile);

    expect(groups.map((g) => g.hero)).toEqual(['Barbarian King', 'Archer Queen', null]);
    expect(groups[0].units.map((u) => [u.name, u.rarity])).toEqual([
      ['Barbarian Puppet', 'common'],
      ['Giant Gauntlet', 'epic'],
      ['Blizzard Axe', 'legendary'],
    ]);
    expect(groups[0].columns).toBe(2);
    // An unknown piece joins the hero wearing it.
    expect(groups[1].units.map((u) => u.name)).toEqual(['Archer Puppet', 'Brand New Arrow']);
    expect(groups[2].units.map((u) => u.name)).toEqual(['Mystery Item']);
  });
});
