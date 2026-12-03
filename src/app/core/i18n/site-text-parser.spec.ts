import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { useSiteTexts } from '../../testing/i18n';
import { SiteTextNames } from './site-text-parser';

describe('SiteTextParser', () => {
  const t = (key: string, params?: Record<string, unknown>) =>
    TestBed.inject(TranslateService).instant(key, params) as string;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    TestBed.inject(SiteTextNames).names.set({
      site: 'Lupi Grigi',
      clans: ['Lupi Grigi', 'Lupi Bianchi', 'Lupi Neri'],
      mainClan: 'Lupi Grigi',
    });
    TestBed.inject(TranslateService).setTranslation(
      'it-IT',
      {
        x: {
          site: 'Benvenuti in {{site}}',
          and: 'Clan: {{clans}}',
          or: 'In {{clansOr}}?',
          main: 'Capo di {{mainClan}}',
          of: 'I clan {{allianceOf}}',
          own: 'Ciao {{name}} da {{site}}',
        },
      },
      true,
    );
  });

  it('fills the parameters of the site without the page passing them', () => {
    expect(t('x.site')).toBe('Benvenuti in Lupi Grigi');
    expect(t('x.and')).toBe('Clan: Lupi Grigi, Lupi Bianchi e Lupi Neri');
    expect(t('x.or')).toBe('In Lupi Grigi, Lupi Bianchi o Lupi Neri?');
    expect(t('x.main')).toBe('Capo di Lupi Grigi');
    expect(t('x.of')).toBe("I clan dell'alleanza");
  });

  it('lets the parameters of the page win, and keeps them', () => {
    expect(t('x.own', { name: 'Ada' })).toBe('Ciao Ada da Lupi Grigi');
    expect(t('x.own', { name: 'Ada', site: 'Altro' })).toBe('Ciao Ada da Altro');
  });

  it('lists the clans in the language of the text, and names the alliance as the site does', () => {
    TestBed.inject(TranslateService).setTranslation('en-US', { x: { and: 'Clans: {{clans}}' } }, true);
    TestBed.inject(TranslateService).use('en-US');
    expect(t('x.and')).toBe('Clans: Lupi Grigi, Lupi Bianchi, and Lupi Neri');
    TestBed.inject(TranslateService).use('it-IT');
    useSiteTexts({ 'it-IT': { 'site.allianceOf': 'del Branco' } });
    TestBed.inject(TranslateService).setTranslation('it-IT', { x: { of: 'I clan {{allianceOf}}' } }, true);
    expect(t('x.of')).toBe('I clan del Branco');
  });
});
