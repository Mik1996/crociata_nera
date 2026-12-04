import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { TranslateLoader, TranslateService, TranslationObject } from '@ngx-translate/core';
import { firstValueFrom, of } from 'rxjs';
import { CocApiService } from '../api/coc-api';
import { demoClans, demoSite } from '../mock/demo-clans';
import { SiteIdentity } from '../site/site-identity';
import { SiteTextNames } from './site-text-parser';
import { SiteTextsLoader, withTexts } from './site-texts-loader';

describe('withTexts', () => {
  const file: TranslationObject = { seo: { home: { title: 'Titolo', description: 'Descrizione' } }, x: 'y' };

  it('puts the rewritten texts in place of the file ones, leaving the file alone', () => {
    const result = withTexts(file, { 'seo.home.title': 'Nuovo', 'seo.home.description': '' });
    expect(result).toEqual({ seo: { home: { title: 'Nuovo', description: 'Descrizione' } }, x: 'y' });
    expect(file['seo']).toEqual({ home: { title: 'Titolo', description: 'Descrizione' } });
    expect(withTexts(file, undefined)).toBe(file);
  });
});

describe('SiteTextsLoader', () => {
  let site = { ...demoSite('Lupi Grigi'), texts: { 'it-IT': { 'kicker.players': 'I lupi' } } };

  beforeEach(() => {
    site = { ...demoSite('Lupi Grigi'), texts: { 'it-IT': { 'kicker.players': 'I lupi' } } };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: TranslateLoader, useClass: SiteTextsLoader },
        {
          provide: CocApiService,
          useValue: {
            getSite: () => of(site),
            getClans: () => of(demoClans({ tag: '#2J8JVVCLC', name: 'Lupi Grigi' })),
          },
        },
      ],
    });
  });

  async function load(lang: string): Promise<TranslationObject> {
    const loaded = firstValueFrom(TestBed.inject(TranslateLoader).getTranslation(lang));
    await Promise.resolve();
    TestBed.inject(HttpTestingController)
      .expectOne(`i18n/${lang}.json`)
      .flush({ kicker: { players: 'I guerrieri' }, nav: { players: 'Giocatori' } });
    return loaded;
  }

  it('lays the texts of the site over the file of the language', async () => {
    expect(await load('it-IT')).toEqual({ kicker: { players: 'I lupi' }, nav: { players: 'Giocatori' } });
    expect(await load('en-US')).toEqual({ kicker: { players: 'I guerrieri' }, nav: { players: 'Giocatori' } });
  });

  it('reads nothing while subscribed: TranslateService asks for its first language while being built', async () => {
    const loader = TestBed.inject(TranslateLoader);
    const http = TestBed.inject(HttpTestingController);
    const loaded = firstValueFrom(loader.getTranslation('it-IT'));
    // The site's requests go through the auth interceptor, which needs TranslateService.
    http.expectNone('i18n/it-IT.json');
    await Promise.resolve();
    http.expectOne('i18n/it-IT.json').flush({});
    await loaded;
  });

  it('sets the languages again when the texts or the names change', async () => {
    await load('it-IT');
    TestBed.tick();
    expect(TestBed.inject(SiteTextNames).names().site).toBe('Lupi Grigi');
    const translate = TestBed.inject(TranslateService);
    const set = vi.spyOn(translate, 'setTranslation');
    TestBed.inject(SiteIdentity).set({ ...site, name: 'Lupi Neri', texts: {} });
    TestBed.tick();
    expect(TestBed.inject(SiteTextNames).names().site).toBe('Lupi Neri');
    // The text rewritten before goes back to the file's.
    expect(set).toHaveBeenCalledWith(
      'it-IT',
      { kicker: { players: 'I guerrieri' }, nav: { players: 'Giocatori' } },
      false,
    );
  });
});
