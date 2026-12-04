import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Meta, Title } from '@angular/platform-browser';
import { provideRouter, Router, TitleStrategy } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { AppConfig, APP_CONFIG } from '../config/app-config';
import { demoSite } from '../mock/demo-clans';
import { SiteIdentity } from '../site/site-identity';
import DEMO_TEXTS from '../mock/demo-texts.json';
import { useSiteTexts } from '../../testing/i18n';
import { PageTitleStrategy } from './page-title-strategy';

@Component({ template: '' })
class Blank {}

describe('PageTitleStrategy', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: '',
            pathMatch: 'full',
            title: 'nav.welcome',
            data: { seo: 'seo.home' },
            component: Blank,
          },
          { path: 'join', title: 'nav.join', data: { seo: 'seo.join' }, component: Blank },
          { path: 'players', title: 'nav.players', component: Blank },
        ]),
        { provide: TitleStrategy, useClass: PageTitleStrategy },
        { provide: APP_CONFIG, useValue: { clanName: 'Crociata Nera' } as AppConfig },
      ],
    });
  });

  const description = () => TestBed.inject(Meta).getTag('name="description"')?.content;

  it('uses the texts for search engines on the public pages', async () => {
    await TestBed.inject(Router).navigateByUrl('/join');
    expect(TestBed.inject(Title).getTitle()).toBe(
      'Unisciti a Crociata Nera · Clan di Clash of Clans',
    );
    expect(description()).toContain('Cerchiamo giocatori leali');
  });

  it('uses the texts the site rewrote', async () => {
    useSiteTexts(DEMO_TEXTS);
    await TestBed.inject(Router).navigateByUrl('/join');
    expect(TestBed.inject(Title).getTitle()).toBe(
      'Unisciti a Crociata Nera · Clan italiano di Clash of Clans',
    );
  });

  it('titles the other pages "<Page> · Crociata Nera", with the home page description', async () => {
    await TestBed.inject(Router).navigateByUrl('/players');
    expect(TestBed.inject(Title).getTitle()).toBe('Giocatori · Crociata Nera');
    expect(description()).toContain("Crociata Nera è un'alleanza di clan");
  });

  it('follows the name of the site', async () => {
    await TestBed.inject(Router).navigateByUrl('/players');
    TestBed.inject(SiteIdentity).set(demoSite('Lupi Grigi'));
    TestBed.tick();
    expect(TestBed.inject(Title).getTitle()).toBe('Giocatori · Lupi Grigi');
  });

  it('rewrites both when the language changes', async () => {
    await TestBed.inject(Router).navigateByUrl('/');
    TestBed.inject(TranslateService).use('en-US');
    expect(TestBed.inject(Title).getTitle()).toBe('Crociata Nera · Clash of Clans clan');
    expect(description()).toContain('Crociata Nera is an alliance of Clash of Clans clans');
    TestBed.inject(TranslateService).use('it-IT');
  });
});
