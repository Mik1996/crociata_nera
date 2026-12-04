import { TestBed } from '@angular/core/testing';
import { AppConfig, APP_CONFIG } from '../config/app-config';
import { demoSite } from '../mock/demo-clans';
import { SiteIdentity } from './site-identity';
import { BUILD_GROUP, DEMO_CREST, NEUTRAL_CREST, siteInfo } from './site-info';

describe('SiteIdentity', () => {
  function identity(config: Partial<AppConfig> = { clanName: 'Crociata Nera', demoIdentity: true }) {
    TestBed.configureTestingModule({
      providers: [{ provide: APP_CONFIG, useValue: config as AppConfig }],
    });
    return TestBed.inject(SiteIdentity);
  }

  it('stands in with the name of the configuration and the pictures of the build until it arrives', () => {
    const site = identity();
    expect(site.name()).toBe('Crociata Nera');
    expect(site.shortName()).toBe('Crociata Nera');
    expect(site.logo()).toBeNull();
    expect(site.logoUrl()).toBe(DEMO_CREST.src);
    expect(site.crest).toBe(DEMO_CREST);
    expect(site.group()).toBe(BUILD_GROUP);
  });

  it('stands in with a neutral crest and no group picture outside the demo', () => {
    const site = identity({ clanName: 'Lupi Grigi', demoIdentity: false });
    expect(site.logoUrl()).toBe(NEUTRAL_CREST.src);
    expect(site.crest).toBe(NEUTRAL_CREST);
    expect(site.group()).toBeNull();
  });

  it('puts the icons of the logo in the tab and on the home screen', () => {
    const links = ['icon', 'icon', 'apple-touch-icon'].map((rel) => {
      const link = document.createElement('link');
      link.rel = rel;
      document.head.append(link);
      return link;
    });
    try {
      const site = identity();
      site.set({ ...demoSite('Lupi Grigi'), logo: { ...demoSite('x').logo!, favicon: 'f.png', appleTouch: 'a.png' } });
      TestBed.tick();
      expect(links.map((l) => l.getAttribute('href'))).toEqual(['f.png', 'f.png', 'a.png']);
      expect(links[0]!.type).toBe('image/png');
    } finally {
      links.forEach((l) => l.remove());
    }
  });

  it('reads the sizes and the icons of the pictures from GET /site', () => {
    const info = siteInfo(
      {
        name: 'Lupi Grigi',
        shortName: 'Lupi',
        domain: 'lupi.example',
        images: { logo: { key: 'L', width: 300, height: 400 }, group: { key: 'G', width: 1000, height: 600 } },
      },
      (key, variant) => `${key}/${variant}`,
    );
    expect(info.logo).toEqual({
      src: 'L/256',
      srcset: 'L/128 96w, L/256 192w, L/512 300w',
      width: 300,
      height: 400,
      favicon: 'L/png-32',
      appleTouch: 'L/png-180',
    });
    expect(info.group!.srcset).toBe('G/480 480w, G/800 800w, G/1200 1000w');
  });
});
