import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { demoClans } from '../../../core/mock/demo-clans';
import { SiteClan } from '../../../core/clans/site-clan';
import { provideCocApiTest, TEST_CONFIG } from '../../../testing/fixtures';
import { ClanSwitch, shortClanNames } from './clan-switch';

const CLANS = demoClans({ tag: TEST_CONFIG.clanTag, name: TEST_CONFIG.clanName });

@Component({
  imports: [ClanSwitch],
  template: `<crn-clan-switch [clan]="clan()" />`,
})
class Host {
  clan = signal<SiteClan>(CLANS[0]!);
}

describe('ClanSwitch', () => {
  async function create() {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideCocApiTest()] });
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    // The clans of the alliance arrive (`GET /clans`).
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    const buttons = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')];
    return { fixture, navigate, buttons: buttons(), all: buttons };
  }

  it('offers the three clans of the alliance in their colours, the shown one checked', async () => {
    const { buttons } = await create();
    const label = (b: HTMLElement, kind: string) => b.querySelector(`.segment__label--${kind}`)!.textContent!.trim();
    expect(buttons.map((b) => label(b, 'full'))).toEqual([
      'Crociata Nera',
      'Crociata Rossa',
      "Crociata d'Oro",
    ]);
    // On phones: the clans' own word.
    expect(buttons.map((b) => label(b, 'short'))).toEqual(['Nera', 'Rossa', "d'Oro"]);
    expect(buttons.map((b) => b.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
    expect(buttons[1]!.classList).toContain('segment--clan');
    expect(buttons[1]!.classList).toContain('cn-look--red');
  });

  it('puts the chosen clan in the address, dropping the other parameters', async () => {
    const { fixture, navigate, buttons } = await create();
    buttons[2]!.click();
    expect(navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { clan: 'gold' } }));

    fixture.componentInstance.clan.set(CLANS[2]!);
    await fixture.whenStable();
    buttons[0]!.click();
    // Crociata Nera too: without `clan` the page would show the user's own clan.
    expect(navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({ queryParams: { clan: 'black' } }),
    );
  });

  it('offers an archived clan only while it is shown', async () => {
    const { fixture, all } = await create();
    fixture.componentInstance.clan.set({ ...CLANS[1]!, tag: '#OLD', name: 'Crociata Grigia', slug: 'grigia', archived: true });
    await fixture.whenStable();
    expect(all().map((b) => b.querySelector('.segment__label--full')!.textContent!.trim())).toEqual([
      'Crociata Nera',
      'Crociata Rossa',
      "Crociata d'Oro",
      'Crociata Grigia',
    ]);
    expect(all()[3]!.getAttribute('aria-checked')).toBe('true');
  });
});

describe('shortClanNames', () => {
  it('drops the words every name begins with', () => {
    expect(shortClanNames(['Crociata Nera', 'crociata Rossa', "Crociata d'Oro"])).toEqual(['Nera', 'Rossa', "d'Oro"]);
    expect(shortClanNames(['Lupi Neri', 'Orsi Bruni'])).toEqual(['Lupi Neri', 'Orsi Bruni']);
    // A name of only the common words keeps them.
    expect(shortClanNames(['Crociata', 'Crociata Rossa'])).toEqual(['Crociata', 'Crociata Rossa']);
    expect(shortClanNames(['Crociata Nera'])).toEqual(['Crociata Nera']);
  });
});
