import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SiteClan } from '../clans/site-clan';
import { PreferredClan } from '../../shared/components/clan-switch/preferred-clan';
import { CLAN_THEME_STORAGE_KEY, ClanTheme, ShownClans } from './clan-theme';

const clan = (tag: string, look: SiteClan['look'], colors: SiteClan['colors'] = null) =>
  ({ tag, name: tag, slug: tag, look, colors, mascot: {} }) as unknown as SiteClan;
const BLACK = clan('#B', 'black');
const RED = clan('#R', 'red');
const CUSTOM = clan('#C', 'custom', { base: '#f0f0f0', accent: '#123456' });

describe('ClanTheme', () => {
  const preferred = signal<SiteClan | undefined>(undefined);
  const html = document.documentElement;
  const looks = () => [...html.classList].filter((c) => c.startsWith('cn-look--'));

  // Other specs of the same worker (the shell) may leave colours on <html>: start from none.
  const reset = () => {
    localStorage.removeItem(CLAN_THEME_STORAGE_KEY);
    html.classList.remove(...looks());
    html.style.removeProperty('--cn-look-base');
    html.style.removeProperty('--cn-look-accent');
  };

  beforeEach(() => {
    reset();
    preferred.set(undefined);
    TestBed.configureTestingModule({
      providers: [{ provide: PreferredClan, useValue: { clan: preferred } }],
    });
  });

  afterEach(reset);

  it("wears the user's clan on pages without one, and remembers it for the next start", () => {
    const theme = TestBed.inject(ClanTheme);
    TestBed.tick();
    expect(looks()).toEqual([]); // nothing known yet: the colours of the inline script stay
    preferred.set(RED);
    TestBed.tick();
    expect(looks()).toEqual(['cn-look--red']);
    expect(theme.current()).toBe(RED);
    expect(JSON.parse(localStorage.getItem(CLAN_THEME_STORAGE_KEY)!)).toEqual({
      classes: 'cn-look--red',
    });
  });

  it('wears the clan a page shows while the page lives, keeping the last one while it is read', () => {
    preferred.set(BLACK);
    TestBed.inject(ClanTheme);
    const shown = signal<SiteClan | undefined>(RED);
    const release = TestBed.inject(ShownClans).show(shown);
    TestBed.tick();
    expect(looks()).toEqual(['cn-look--red']);

    shown.set(undefined); // another clan asked, still being read
    TestBed.tick();
    expect(looks()).toEqual(['cn-look--red']);

    shown.set(CUSTOM);
    TestBed.tick();
    expect(looks()).toEqual(['cn-look--custom', 'cn-look--light']);
    expect(html.style.getPropertyValue('--cn-look-base')).toBe('#f0f0f0');
    expect(html.style.getPropertyValue('--cn-look-accent')).toBe('#123456');

    release(); // the page is left: back to the user's clan
    TestBed.tick();
    expect(looks()).toEqual(['cn-look--black']);
    expect(html.style.getPropertyValue('--cn-look-base')).toBe('');
  });

  it('cross-fades a change with a View Transition, but not the first colours', () => {
    const start = vi.fn((update: () => void) => update());
    Object.assign(document, { startViewTransition: start });
    try {
      TestBed.inject(ClanTheme);
      preferred.set(BLACK);
      TestBed.tick();
      expect(start).not.toHaveBeenCalled();
      preferred.set(RED);
      TestBed.tick();
      expect(start).toHaveBeenCalledTimes(1);
      expect(looks()).toEqual(['cn-look--red']);
      preferred.set(clan('#R2', 'red')); // same colours: nothing to fade
      TestBed.tick();
      expect(start).toHaveBeenCalledTimes(1);
    } finally {
      delete (document as Partial<Document>).startViewTransition;
    }
  });
});
