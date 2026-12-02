import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { Announcement } from '../../../../core/backend/backend-api.types';
import { provideCocApiTest } from '../../../../testing/fixtures';
import { atTime, deviceTimeZone, WarCallDialog, WarCallDialogData } from './war-call-dialog';

const URL_BASE = '/api/v1/admin/announcements';

const ok = <T>(result: T) => ({
  result,
  messages: [],
  status: { code: 200, name: 'HTTP_STATUS.OK' },
});

describe('WarCallDialog', () => {
  let httpMock: HttpTestingController | undefined;
  let close: ReturnType<typeof vi.fn>;

  function render(data: WarCallDialogData = {}) {
    close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideCocApiTest({ useMockApi: true }),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close } },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(WarCallDialog);
    fixture.detectChanges();
    // The form is set directly: the pickers are Material's.
    const form = (fixture.componentInstance as unknown as { form: FormGroup }).form;
    return { fixture, form, el: fixture.nativeElement as HTMLElement };
  }

  const submit = (el: HTMLElement) =>
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));

  afterEach(() => {
    httpMock?.verify();
    httpMock = undefined;
  });

  it('puts the day and the time together in the time zone of the device', () => {
    const at = atTime(new Date(2026, 11, 6), new Date(2000, 0, 1, 21, 15));
    expect([at.getFullYear(), at.getMonth(), at.getDate(), at.getHours(), at.getMinutes()]).toEqual(
      [2026, 11, 6, 21, 15],
    );
  });

  it('writes a new war call with its buttons and its publication time', async () => {
    const { fixture, form, el } = render();
    expect(el.textContent).toContain('Nuovo annuncio di guerra');
    const confirm = () =>
      [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
        b.textContent!.includes('Crea bozza'),
      )!;
    expect(confirm().disabled).toBe(true);
    expect(el.textContent).toContain('Scegli giorno e ora della guerra.');

    const next = new Date();
    next.setDate(next.getDate() + 2);
    form.patchValue({
      clanTag: '#2JU8RPR2G',
      warType: 'friendly',
      day: next,
      time: new Date(2000, 0, 1, 21, 0),
      opponent: '  Les Invincibles ',
      message: ' Tutti dentro! ',
      scheduleOn: true,
      scheduleDay: next,
      scheduleTime: new Date(2000, 0, 1, 18, 0),
    });
    fixture.detectChanges();
    expect(confirm().disabled).toBe(false);
    submit(el);

    const req = httpMock!.expectOne((r) => r.url === URL_BASE);
    expect(req.request.method).toBe('POST');
    expect(req.request.params.get('lang')).toBe('it-IT');
    expect(req.request.body).toEqual({
      clanTag: '#2JU8RPR2G',
      startsAt: atTime(next, new Date(2000, 0, 1, 21, 0)).toISOString(),
      warType: 'friendly',
      opponent: 'Les Invincibles',
      message: 'Tutti dentro!',
      rsvpButtons: true,
      scheduledAt: atTime(next, new Date(2000, 0, 1, 18, 0)).toISOString(),
    });
    req.flush(ok({ id: 'w1' }));
    await fixture.whenStable();
    expect(close).toHaveBeenCalledWith({ id: 'w1' });
  });

  it('refuses a publication time already passed', () => {
    const { fixture, form, el } = render();
    form.patchValue({
      time: new Date(2000, 0, 1, 21, 0),
      scheduleOn: true,
      scheduleDay: new Date(2020, 0, 1),
      scheduleTime: new Date(2000, 0, 1, 8, 0),
    });
    fixture.detectChanges();
    expect(el.textContent).toContain("L'ora di pubblicazione deve essere nel futuro.");
    // The time picked is read in the device's time zone, which the hint names.
    expect(el.textContent).toContain(`Ora del tuo dispositivo (${deviceTimeZone()}).`);
  });

  it('warns that a caption written by hand goes back to the generated one, only when something changed', () => {
    const warCall = {
      startsAt: '2026-12-06T20:00:00.000Z',
      warType: 'regular',
      opponent: null,
      message: null,
    };
    const written = render({
      announcement: {
        id: 'w1',
        clanTag: '#2J8JVVCLC',
        captionEdited: true,
        warCall,
      } as Announcement,
    });
    const alert = () => written.el.querySelector('crn-alert');
    // Saved unchanged, the caption written by hand stays: no warning.
    expect(alert()).toBeNull();
    written.form.patchValue({ opponent: 'Les Invincibles' });
    written.fixture.detectChanges();
    expect(alert()?.textContent).toContain('La didascalia scritta a mano tornerà quella generata');
    written.form.patchValue({ opponent: '  ' });
    written.fixture.detectChanges();
    expect(alert()).toBeNull();

    TestBed.resetTestingModule();
    const generated = render({
      announcement: {
        id: 'w1',
        clanTag: '#2J8JVVCLC',
        captionEdited: false,
        warCall,
      } as Announcement,
    });
    generated.form.patchValue({ opponent: 'Les Invincibles' });
    generated.fixture.detectChanges();
    expect(generated.el.querySelector('crn-alert')).toBeNull();
  });

  it('changes a war call, without the switches of a new one', async () => {
    const announcement = {
      id: 'w1',
      clanTag: '#2J8JVVCLC',
      warCall: {
        startsAt: '2026-12-06T20:00:00.000Z',
        warType: 'regular',
        opponent: null,
        message: 'Prima',
      },
    } as Announcement;
    const { fixture, form, el } = render({ announcement });
    expect(el.textContent).toContain('Modifica annuncio di guerra');
    expect(el.querySelector('mat-slide-toggle')).toBeNull();
    form.patchValue({ message: 'Dopo' });
    fixture.detectChanges();
    submit(el);
    const req = httpMock!.expectOne((r) => r.url === `${URL_BASE}/w1/war-call`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      clanTag: '#2J8JVVCLC',
      startsAt: '2026-12-06T20:00:00.000Z',
      warType: 'regular',
      opponent: null,
      message: 'Dopo',
    });
    req.flush(ok(announcement));
    await fixture.whenStable();
    expect(close).toHaveBeenCalled();
  });
});
