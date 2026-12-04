import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { SiteIdentity } from '../../../core/site/site-identity';
import { BackendSite } from '../../../core/site/site-info';
import { provideCocApiTest } from '../../../testing/fixtures';
import { TRANSLATIONS } from '../../../testing/i18n';
import { SitePage } from './site-page';

const API = ['', 'api', 'v1'].join('/');

const SITE: BackendSite = {
  name: 'Crociata Nera',
  shortName: 'Crociata',
  domain: 'crociatanera.it',
  images: { logo: { key: 'logokey', width: 351, height: 512 }, group: null },
};

const ok = <T>(result: T) => ({ result, messages: [], status: { code: 200, name: 'HTTP_STATUS.OK' } });

describe('SitePage', () => {
  let httpMock: HttpTestingController;

  async function render(site: BackendSite = SITE) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideCocApiTest({ useMockApi: true }),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(SitePage);
    fixture.detectChanges();
    httpMock.expectOne(`${API}/site`).flush(ok(site));
    fixture.detectChanges();
    // The resources of the editor start after the render.
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
    // The texts of the translation file: the placeholders of the texts.
    httpMock.expectOne('i18n/it-IT.json').flush(TRANSLATIONS['it-IT']);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  afterEach(() => httpMock.verify());

  const input = (el: HTMLElement, name: string) => el.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
  const save = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const type = (field: HTMLInputElement, value: string) => {
    field.value = value;
    field.dispatchEvent(new Event('input'));
  };

  it('shows the names, the address and the pictures of the site', async () => {
    const { el } = await render();
    expect(input(el, 'name').value).toBe('Crociata Nera');
    expect(input(el, 'shortName').value).toBe('Crociata');
    expect(el.textContent).toContain('crociatanera.it');
    const [logo, group] = [...el.querySelectorAll<HTMLElement>('.slot')];
    expect(logo!.querySelector('img')!.getAttribute('src')).toBe(`${API}/clan-images/logokey/256`);
    expect(logo!.textContent).toContain('Rimuovi');
    expect(group!.querySelector('img')).toBeNull();
    // Nothing changed yet: nothing to save.
    expect(save(el).disabled).toBe(true);
  });

  it('saves only the names changed, and the whole site shows them', async () => {
    const { fixture, el } = await render();
    type(input(el, 'name'), '  Lupi Grigi ');
    fixture.detectChanges();
    expect(save(el).disabled).toBe(false);
    save(el).click();
    const request = httpMock.expectOne(`${API}/admin/site`);
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ name: 'Lupi Grigi' });
    request.flush({ ...ok({ ...SITE, name: 'Lupi Grigi' }), messages: [{ key: 'SUCCESS.SITE_UPDATED' }] });
    await fixture.whenStable();
    expect(el.textContent).toContain('Identità del sito aggiornata.');
    expect(TestBed.inject(SiteIdentity).name()).toBe('Lupi Grigi');
    expect(save(el).disabled).toBe(true);
  });

  it('cannot save a name too short', async () => {
    const { fixture, el } = await render();
    type(input(el, 'shortName'), 'x');
    fixture.detectChanges();
    expect(save(el).disabled).toBe(true);
  });

  it('removes a picture: the site falls back on its own', async () => {
    const { fixture, el } = await render();
    el.querySelector<HTMLButtonElement>('.slot--logo .slot__remove')!.click();
    const request = httpMock.expectOne(`${API}/admin/site/images/logo`);
    expect(request.request.method).toBe('DELETE');
    request.flush(ok({ ...SITE, images: { logo: null, group: null } }));
    await fixture.whenStable();
    expect(el.querySelector('.slot--logo img')).toBeNull();
    expect(TestBed.inject(SiteIdentity).logoUrl()).toBe('images/clan-crest-black.webp');
  });

  it('refuses a picture without transparency before sending it', async () => {
    const { fixture, el } = await render();
    const file = input(el, 'name').ownerDocument.querySelector<HTMLInputElement>('.slot--group input[type="file"]')!;
    Object.defineProperty(file, 'files', { value: [new File(['x'], 'group.jpg', { type: 'image/jpeg' })] });
    file.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('.slot--group')!.textContent).toContain('trasparente');
  });

  describe('texts', () => {
    const field = (el: HTMLElement, key: string) =>
      el.querySelector<HTMLTextAreaElement>(`textarea[name="${key}"]`)!;
    const saveTexts = (el: HTMLElement) =>
      [...el.querySelectorAll<HTMLButtonElement>('crn-site-texts-editor button[type="submit"]')][0]!;
    const write = (area: HTMLTextAreaElement, value: string) => {
      area.value = value;
      area.dispatchEvent(new Event('input'));
    };

    it('shows the saved texts, and the file ones as placeholders', async () => {
      const { el } = await render({ ...SITE, texts: { 'it-IT': { 'kicker.players': 'I crociati' } } });
      expect(field(el, 'kicker.players').value).toBe('I crociati');
      expect(field(el, 'seo.home.title').value).toBe('');
      expect(field(el, 'seo.home.title').placeholder).toBe('{{site}} · Clan di Clash of Clans');
      expect(el.textContent).toContain('{{site}}');
      expect(el.textContent).toContain('1 testi riscritti');
      expect(saveTexts(el).disabled).toBe(true);
    });

    it('saves every language at once, without the emptied texts, and the site follows', async () => {
      const { fixture, el } = await render({ ...SITE, texts: { 'it-IT': { 'kicker.players': 'I crociati' }, 'en-US': { 'kicker.players': 'Crusaders' } } });
      write(field(el, 'kicker.players'), '');
      write(field(el, 'site.allianceOf'), '  della Lega ');
      await fixture.whenStable();
      saveTexts(el).click();
      const req = httpMock.expectOne(`${API}/admin/site`);
      expect(req.request.method).toBe('PATCH');
      expect(req.request.body).toEqual({
        texts: { 'it-IT': { 'site.allianceOf': 'della Lega' }, 'en-US': { 'kicker.players': 'Crusaders' } },
      });
      const texts = { 'it-IT': { 'site.allianceOf': 'della Lega' }, 'en-US': { 'kicker.players': 'Crusaders' } };
      req.flush(ok({ ...SITE, texts }));
      await fixture.whenStable();
      expect(TestBed.inject(SiteIdentity).texts()).toEqual(texts);
      expect(el.textContent).toContain('Identità del sito aggiornata');
      expect(saveTexts(el).disabled).toBe(true);
    });

    it('clears a text back to the file with its button, per language', async () => {
      const { fixture, el } = await render({ ...SITE, texts: { 'it-IT': { 'kicker.players': 'I crociati' } } });
      const clear = field(el, 'kicker.players').closest('.text')!.querySelector<HTMLButtonElement>('.text__reset')!;
      clear.click();
      await fixture.whenStable();
      expect(field(el, 'kicker.players').value).toBe('');
      expect(saveTexts(el).disabled).toBe(false);
    });
  });
});
