import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { AdminClan } from '../../../core/backend/backend-api.types';
import { provideCocApiTest } from '../../../testing/fixtures';
import { slugOf } from './clan-dialog';
import { ClansPage } from './clans-page';

const LIST_URL = '/api/v1/admin/clans';

const noImages = { crest: null, stand: null, guard: null, heart: null, fist: null, oath: null };
const clan = (tag: string, name: string, extra: Partial<AdminClan> = {}): AdminClan => ({
  tag,
  name,
  slug: name.toLowerCase(),
  look: 'black',
  colors: null,
  order: 0,
  status: 'active',
  roles: [],
  trackedSince: '2026-11-14T00:00:00.000Z',
  archivedAt: null,
  legacy: false,
  main: false,
  badgeUrl: null,
  images: noImages,
  ...extra,
});
const NERA = clan('#2J8JVVCLC', 'Nera', {
  main: true,
  legacy: true,
  images: { ...noImages, crest: { key: 'crestkey', width: 512, height: 512 } },
});
const ROSSA = clan('#2JU8RPR2G', 'Rossa', { look: 'red', order: 1, roles: ['cwlOverflow'] });
const ORO = clan('#2RRYUGQYJ', 'Oro', {
  look: 'custom',
  colors: { base: '#aa8800', accent: '#ffffff' },
  order: 2,
});

const ok = <T>(result: T) => ({
  result,
  messages: [],
  status: { code: 200, name: 'HTTP_STATUS.OK' },
});

describe('ClansPage', () => {
  let httpMock: HttpTestingController;

  async function render(clans: AdminClan[] = [NERA, ROSSA, ORO]) {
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
    const fixture = TestBed.createComponent(ClansPage);
    fixture.detectChanges();
    httpMock.expectOne(LIST_URL).flush(ok(clans));
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  afterEach(() => {
    httpMock.verify();
    document
      .querySelectorAll('.cdk-overlay-container')
      .forEach((overlay) => (overlay.innerHTML = ''));
  });

  const cards = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('.clan')];
  const button = (card: HTMLElement, label: string) =>
    card.querySelector<HTMLButtonElement>(`button[aria-label^="${label}"]`)!;
  /** The entry `label` of the "more actions" menu of a card (`null` without the menu or entry). */
  async function menuEntry(
    fixture: { whenStable(): Promise<unknown> },
    card: HTMLElement,
    label: string,
  ): Promise<HTMLButtonElement | null> {
    document.querySelector<HTMLElement>('.cdk-overlay-backdrop')?.click();
    await fixture.whenStable();
    const more = button(card, 'Altre azioni');
    if (!more) return null;
    more.click();
    await fixture.whenStable();
    return (
      [...document.querySelectorAll<HTMLButtonElement>('.mat-mdc-menu-panel [mat-menu-item]')].find(
        (e) => e.textContent!.includes(label),
      ) ?? null
    );
  }
  const dialog = () => document.querySelector('mat-dialog-container') as HTMLElement | null;
  /** Lets the dialog close (its `afterClosed` comes in a later task): `whenStable` would wait for the request it starts. */
  const tick = () => new Promise((resolve) => setTimeout(resolve));

  it('shows each clan with its state, colours, duties and crest', async () => {
    const { fixture, el } = await render();
    const [main, red, gold] = cards(el);
    expect(main!.textContent).toContain('Principale');
    expect(main!.querySelector('img')!.getAttribute('src')).toBe(
      '/api/v1/clan-images/crestkey/128',
    );
    // The main clan cannot be moved nor archived.
    expect(await menuEntry(fixture, main!, 'Sposta su')).toBeNull();
    expect(await menuEntry(fixture, main!, 'Archivia')).toBeNull();
    expect(red!.textContent).toContain('Rosso');
    expect(red!.textContent).toContain('Lega degli esclusi');
    // The address of the pages is a setting of the dialog, not shown on the card.
    expect(red!.textContent).not.toContain('?clan=');
    expect(gold!.textContent).toContain('Colori propri');
    expect(gold!.querySelectorAll('.swatch')).toHaveLength(2);
    // Only the clans after the main one move, within their list.
    expect((await menuEntry(fixture, red!, 'Sposta su'))!.disabled).toBe(true);
    expect((await menuEntry(fixture, gold!, 'Sposta giù'))!.disabled).toBe(true);
  });

  it('moves a clan among the others', async () => {
    const { fixture, el } = await render();
    (await menuEntry(fixture, cards(el)[2]!, 'Sposta su'))!.click();
    const request = httpMock.expectOne(`${LIST_URL}/order`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ tags: [ORO.tag, ROSSA.tag] });
    request.flush(ok([NERA, ORO, ROSSA]));
    await fixture.whenStable();
    expect(cards(el).map((c) => c.querySelector('h2')!.textContent)).toEqual([
      expect.stringContaining('Nera'),
      expect.stringContaining('Oro'),
      expect.stringContaining('Rossa'),
    ]);
    expect(el.textContent).toContain('Ordine dei clan salvato.');
  });

  it('archives a clan after asking, and restores it', async () => {
    const { fixture, el } = await render();
    (await menuEntry(fixture, cards(el)[2]!, 'Archivia'))!.click();
    await fixture.whenStable();
    expect(dialog()!.textContent).toContain('Archiviare Oro?');
    dialog()!.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    httpMock
      .expectOne(`${LIST_URL}/${encodeURIComponent(ORO.tag)}/archive`)
      .flush(ok({ ...ORO, status: 'archived', archivedAt: '2026-12-03T10:00:00.000Z' }));
    await fixture.whenStable();
    const gold = cards(el)[2]!;
    expect(gold.classList).toContain('clan--archived');
    expect(gold.textContent).toContain('Archiviato');

    (await menuEntry(fixture, gold, 'Ripristina'))!.click();
    httpMock.expectOne(`${LIST_URL}/${encodeURIComponent(ORO.tag)}/restore`).flush(ok(ORO));
    await fixture.whenStable();
    expect(cards(el)[2]!.classList).not.toContain('clan--archived');
  });

  it('adds a clan found in the game, then takes its pictures', async () => {
    const { fixture, el } = await render();
    el.querySelector<HTMLButtonElement>('crn-page-header button')!.click();
    await fixture.whenStable();
    const tag = dialog()!.querySelector<HTMLInputElement>('input[name="tag"]')!;
    tag.value = '2qqqqqqqq';
    tag.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    [...dialog()!.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent!.includes('Cerca'))!
      .click();
    httpMock
      .expectOne((r) => r.url === `${LIST_URL}/lookup` && r.params.get('tag') === '#2QQQQQQQQ')
      .flush(
        ok({
          tag: '#2QQQQQQQQ',
          name: "Ordine d'Argento",
          clanLevel: 9,
          members: 31,
          badgeUrl: null,
          registered: null,
        }),
      );
    await fixture.whenStable();
    expect(dialog()!.textContent).toContain('Livello 9 · 31 membri');
    // The address is suggested from the name.
    expect(dialog()!.querySelector<HTMLInputElement>('input[name="slug"]')!.value).toBe(
      'ordine-d-argento',
    );

    dialog()!.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    const create = httpMock.expectOne(LIST_URL);
    expect(create.request.method).toBe('POST');
    expect(create.request.body).toEqual({
      tag: '#2QQQQQQQQ',
      slug: 'ordine-d-argento',
      look: 'black',
      colors: null,
      roles: [],
    });
    create.flush(
      ok(clan('#2QQQQQQQQ', "Ordine d'Argento", { slug: 'ordine-d-argento', order: 3 })),
    );
    await fixture.whenStable();
    // Added: the dialog stays open for the pictures.
    expect(dialog()!.querySelectorAll('.slot')).toHaveLength(6);
    [...dialog()!.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent!.includes('Fatto'))!
      .click();
    await tick();
    httpMock
      .expectOne(LIST_URL)
      .flush(ok([NERA, ROSSA, ORO, clan('#2QQQQQQQQ', "Ordine d'Argento")]));
    await fixture.whenStable();
    expect(cards(el)).toHaveLength(4);
  });

  it('does not add a clan already followed', async () => {
    const { fixture, el } = await render();
    el.querySelector<HTMLButtonElement>('crn-page-header button')!.click();
    await fixture.whenStable();
    const tag = dialog()!.querySelector<HTMLInputElement>('input[name="tag"]')!;
    tag.value = ROSSA.tag;
    tag.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    [...dialog()!.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent!.includes('Cerca'))!
      .click();
    httpMock
      .expectOne((r) => r.url === `${LIST_URL}/lookup`)
      .flush(
        ok({
          tag: ROSSA.tag,
          name: 'Rossa',
          clanLevel: 20,
          members: 50,
          badgeUrl: null,
          registered: 'active',
        }),
      );
    await fixture.whenStable();
    expect(dialog()!.textContent).toContain('già seguito');
    expect(dialog()!.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(
      true,
    );
  });

  it('changes the colours of a clan', async () => {
    const { fixture, el } = await render();
    button(cards(el)[2]!, 'Modifica').click();
    await fixture.whenStable();
    expect(dialog()!.querySelectorAll('input[type="color"]')).toHaveLength(2);
    expect(dialog()!.querySelectorAll('.slot')).toHaveLength(6);
    dialog()!.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    const update = httpMock.expectOne(`${LIST_URL}/${encodeURIComponent(ORO.tag)}`);
    expect(update.request.method).toBe('PATCH');
    expect(update.request.body).toEqual({
      slug: 'oro',
      look: 'custom',
      colors: { base: '#aa8800', accent: '#ffffff' },
      roles: [],
    });
    update.flush(ok(ORO));
    await tick();
    httpMock.expectOne(LIST_URL).flush(ok([NERA, ROSSA, ORO]));
    await fixture.whenStable();
    expect(el.textContent).toContain('Clan aggiornato.');
  });
});

describe('slugOf', () => {
  it('makes an address of a name', () => {
    expect(slugOf("Crociata d'Oro")).toBe('crociata-d-oro');
    expect(slugOf('  Ñandú  Élite!! ')).toBe('nandu-elite');
    expect(slugOf('A'.repeat(30))).toHaveLength(24);
  });
});
