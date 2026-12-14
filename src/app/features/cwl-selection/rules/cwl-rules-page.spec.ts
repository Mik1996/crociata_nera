import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import {
  CwlRanking,
  CwlRulesState,
  CwlSelectionRules,
  CwlSelectionView,
} from '../../../core/backend/backend-api.types';
import { CwlSelectionService } from '../../../core/backend/cwl-selection.service';
import { DEFAULT_CWL_RULES } from '../../../core/utils/cwl-selection-rules';
import { provideCocApiTest } from '../../../testing/fixtures';
import { CwlRulesPage } from './cwl-rules-page';

/** Saved rules a little different from the originals (still worth 100). */
const SAVED: CwlSelectionRules = {
  ...structuredClone(DEFAULT_CWL_RULES),
  war: { ...DEFAULT_CWL_RULES.war, points: 35 },
  heroes: { ...DEFAULT_CWL_RULES.heroes, points: 25 },
};

const STATE: CwlRulesState = {
  rules: SAVED,
  defaults: structuredClone(DEFAULT_CWL_RULES),
  updatedAt: '2026-12-01T10:00:00.000Z',
  updatedBy: 'Chief',
  history: [
    {
      changedAt: '2026-12-01T10:00:00.000Z',
      changedBy: 'Chief',
      restoredDefaults: false,
      changes: [{ path: 'war.points', from: 40, to: 35 }],
    },
  ],
  overflowClanTag: null,
};

const RANKING = { players: [], rules: SAVED } as unknown as CwlRanking;

async function render() {
  const service = {
    getRules: vi.fn(() => of(structuredClone(STATE))),
    get: vi.fn(() => of({ players: [] } as unknown as CwlSelectionView)),
    saveRules: vi.fn((rules: CwlSelectionRules) => of({ ...structuredClone(STATE), rules })),
    previewRules: vi.fn(() => of(RANKING)),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideCocApiTest(),
      { provide: CwlSelectionService, useValue: service },
    ],
  });
  const fixture = TestBed.createComponent(CwlRulesPage);
  await fixture.whenStable();
  const page = fixture.componentInstance;
  const el = fixture.nativeElement as HTMLElement;
  const button = (label: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('.budget__actions button')].find((b) =>
      b.textContent!.includes(label),
    )!;
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
  };
  return { fixture, page, el, service, button, settle };
}

describe('CwlRulesPage', () => {
  it('fills the form with the saved rules: worth 100, nothing to save', async () => {
    const { page, el, button } = await render();
    expect(el.querySelector('.budget__total')!.textContent!.trim()).toBe('100');
    expect(page['valid']()).toBe(true);
    expect(page.hasUnsavedChanges()).toBe(false);
    expect(button('Salva').disabled).toBe(true);
    expect(button('Ripristina originali').disabled).toBe(false);
    expect(el.querySelector('.history')!.textContent).toContain('40 → 35');
  });

  it('is valid only when the total is exactly 100', async () => {
    const { page, el, button, settle } = await render();
    page['rulesForm'].war.points().value.set(30);
    await settle();
    expect(el.querySelector('.budget__total')!.textContent!.trim()).toBe('95');
    expect(page['valid']()).toBe(false);
    expect(page.hasUnsavedChanges()).toBe(true);
    expect(button('Salva').disabled).toBe(true);

    page['rulesForm'].heroes.points().value.set(30);
    await settle();
    expect(page['valid']()).toBe(true);
    expect(button('Salva').disabled).toBe(false);
  });

  it("sets the overflow clan's line-up: town halls needed only while it is on", async () => {
    const { page, el, service, button, settle } = await render();
    const card = el.querySelector<HTMLElement>('crn-collapsible-card.overflow')!;
    expect(card.textContent).toContain('ruolo «Lega degli esclusi»');
    card.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click();
    await settle();
    expect(page['model']()!.overflow.enabled).toBe(true);
    // Its town halls: picking none is not valid while it is on.
    for (const level of DEFAULT_CWL_RULES.overflow.townHalls) page['toggleOverflowTownHall'](level);
    await settle();
    expect(page['valid']()).toBe(false);
    expect(card.querySelector('.error-text')).not.toBeNull();
    page['toggleOverflowTownHall'](18);
    page['setOverflowStarters'](30);
    page['setOverflowPriority']('overflowStarters');
    await settle();
    // TH 18 is the main clan's too: the best go there.
    expect(card.textContent).toContain('TH 18 vale per entrambe');
    expect(page['valid']()).toBe(true);
    button('Salva').click();
    expect(service.saveRules.mock.calls[0]![0].overflow).toEqual({
      enabled: true,
      starters: 30,
      reserves: 5,
      townHalls: [18],
      priority: 'overflowStarters',
    });
  });

  it('drops the town hall points with a single town hall picked', async () => {
    const { page, settle } = await render();
    page['pickTopTownHalls'](1);
    await settle();
    expect(page['rulesForm'].townHall.points().disabled()).toBe(true);
    expect(page['budget']()!.total).toBe(90);
    expect(page['valid']()).toBe(false);
    // The 10 points go elsewhere.
    page['rulesForm'].war.points().value.set(45);
    await settle();
    expect(page['valid']()).toBe(true);
  });

  it('needs a town hall and a cap of the missed attacks not below one attack', async () => {
    const { page, settle } = await render();
    for (const level of SAVED.eligibility.townHalls) page['toggleTownHall'](level);
    await settle();
    expect(page['rulesForm'].eligibility.townHalls().errors()).toEqual([
      expect.objectContaining({ kind: 'townHallRequired' }),
    ]);
    page['pickTopTownHalls'](2);
    page['rulesForm'].penalties.missedAttacksMax().value.set(2);
    await settle();
    expect(page['rulesForm'].penalties.missedAttacksMax().errors()).toEqual([
      expect.objectContaining({ kind: 'capTooLow' }),
    ]);
  });

  it('puts back the originals and saves them as restored', async () => {
    const { page, service, button, settle } = await render();
    button('Ripristina originali').click();
    await settle();
    expect(page['isDefault']()).toBe(true);
    button('Salva').click();
    await settle();
    expect(service.saveRules).toHaveBeenCalledWith(DEFAULT_CWL_RULES, true);
    expect(page.hasUnsavedChanges()).toBe(false);
  });

  it('picks 15 or 30 starters and up to 50 players with the reserves, outside the 100 points', async () => {
    const { page, el, settle } = await render();
    // The first card: the line-up, then who can be fielded.
    const card = [...el.querySelectorAll('crn-collapsible-card')][0]!;
    const options = card.querySelector('.fields')!.textContent!;
    expect(card.querySelector('.fields')!.querySelectorAll('[role=radio]')).toHaveLength(2);
    expect(card.querySelector('.card__sub')!.textContent).toContain('Chi può essere schierato');
    expect(card.querySelector('.town-halls')).not.toBeNull();
    expect(options).toMatch(/15\s*30/);
    expect(options).toContain('Da 0 a 35.');
    // The default reserves follow the size: 3 ↔ 5.
    page['setStarters'](30);
    await settle();
    expect(page['model']()!.lineup).toEqual({ starters: 30, reserves: 5 });
    expect(page['budget']()!.total).toBe(100);
    expect(page['valid']()).toBe(true);
    expect(el.textContent).toContain('Da 0 a 20.');
    page['setStarters'](15);
    await settle();
    expect(page['model']()!.lineup).toEqual({ starters: 15, reserves: 3 });
    // Reserves picked by hand stay, within the new most.
    page['rulesForm'].lineup.reserves().value.set(30);
    await settle();
    expect(page['valid']()).toBe(true);
    page['setStarters'](30);
    await settle();
    expect(page['model']()!.lineup).toEqual({ starters: 30, reserves: 20 });
    page['rulesForm'].lineup.reserves().value.set(21);
    await settle();
    expect(page['valid']()).toBe(false);
    page['rulesForm'].lineup.reserves().value.set(-1);
    await settle();
    expect(page['valid']()).toBe(false);
    page['rulesForm'].lineup.reserves().value.set(0);
    await settle();
    expect(page['valid']()).toBe(true);
  });

  it('discards the changes', async () => {
    const { page, button, settle } = await render();
    page['rulesForm'].war.points().value.set(10);
    await settle();
    button('Annulla modifiche').click();
    await settle();
    expect(page['model']()).toEqual(SAVED);
    expect(page.hasUnsavedChanges()).toBe(false);
  });

  it('asks the preview of valid changed rules only, after a pause', async () => {
    const { fixture, page, service } = await render();
    vi.useFakeTimers();
    try {
      page['rulesForm'].war.points().value.set(30);
      fixture.detectChanges();
      await vi.advanceTimersByTimeAsync(1000);
      expect(service.previewRules).not.toHaveBeenCalled();
      page['rulesForm'].heroes.points().value.set(30);
      fixture.detectChanges();
      await vi.advanceTimersByTimeAsync(300);
      expect(service.previewRules).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(700);
      expect(service.previewRules).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
