import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { SiteIdentity } from '../../../core/site/site-identity';
import { BackendSite } from '../../../core/site/site-info';
import { provideCocApiTest } from '../../../testing/fixtures';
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
});
