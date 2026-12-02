import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ReplaySubject } from 'rxjs';
import { CocApiService } from '../../../core/api/coc-api';
import { AuthService } from '../../../core/backend/auth.service';
import { Membership } from '../../../core/models';
import { provideCocApiTest } from '../../../testing/fixtures';
import { injectShownClan, PreferredClan } from './preferred-clan';

const NERA = '#TEST';
const ROSSA = '#2JU8RPR2G';
const ORO = '#2RRYUGQYJ';

describe('PreferredClan', () => {
  function setup(playerTags: string[]) {
    const tags = signal(new Set(playerTags));
    // Replayed: the resource subscribes a moment after asking.
    const answer = new ReplaySubject<Membership[]>(1);
    TestBed.configureTestingModule({
      providers: [provideCocApiTest(), { provide: AuthService, useValue: { playerTags: tags } }],
    });
    const getMemberships = vi
      .spyOn(TestBed.inject(CocApiService), 'getMemberships')
      .mockReturnValue(answer);
    const preferred = TestBed.inject(PreferredClan);
    return { preferred, answer, getMemberships };
  }
  /** Lets the resource receive the answer. */
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
  };
  const member = (tag: string, clanTag: string) =>
    ({ tag, name: tag, role: 'member', townHallLevel: 16, clanTag, clanName: clanTag }) as Membership;

  it('is Crociata Nera without linked accounts, without asking the clans', () => {
    const { preferred, getMemberships } = setup([]);
    TestBed.tick();
    expect(preferred.clan()?.order).toBe('black');
    expect(getMemberships).not.toHaveBeenCalled();
  });

  it('waits for the clans of the accounts, then takes Nera, then Rossa, then d’Oro', async () => {
    const { preferred, answer, getMemberships } = setup(['#A', '#B']);
    TestBed.tick();
    expect(preferred.clan()).toBeUndefined();
    expect(getMemberships).toHaveBeenCalled();

    answer.next([member('#A', ORO), member('#B', ROSSA)]);
    await settle();
    expect(preferred.clan()?.order).toBe('red');
  });

  it('is Crociata Nera when one of the accounts is in it', async () => {
    const { preferred, answer } = setup(['#A', '#B']);
    TestBed.tick();
    answer.next([member('#A', ORO), member('#B', NERA)]);
    await settle();
    expect(preferred.clan()?.order).toBe('black');
  });

  it('is Crociata Nera when no account is in a clan of the Crusade', async () => {
    const { preferred, answer } = setup(['#A']);
    TestBed.tick();
    answer.next([]);
    await settle();
    expect(preferred.clan()?.order).toBe('black');
  });

  it('gives way to the clan asked by the address', async () => {
    const { answer } = setup(['#A']);
    const asked = signal<string | undefined>('gold');
    const shown = TestBed.runInInjectionContext(() => injectShownClan(asked));
    TestBed.tick();
    expect(shown()?.order).toBe('gold');
    asked.set(undefined);
    expect(shown()).toBeUndefined();
    answer.next([member('#A', ROSSA)]);
    await settle();
    expect(shown()?.order).toBe('red');
  });
});
