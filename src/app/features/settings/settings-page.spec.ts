import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { SettingsPage } from './settings-page';

describe('SettingsPage', () => {
  afterEach(() => {
    TestBed.inject(TranslateService).use('it-IT');
    localStorage.clear();
  });

  async function render() {
    const fixture = TestBed.createComponent(SettingsPage);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('offers no theme choice: the colours follow the clan shown', async () => {
    const { el } = await render();
    expect(el.querySelector('#settings-theme')).toBeNull();
  });

  it('switches language', async () => {
    const { fixture, el } = await render();
    const options = Array.from(el.querySelectorAll<HTMLButtonElement>('.option--language'));
    expect(options.map((o) => o.querySelector('.option__label')?.textContent?.trim())).toEqual([
      'Italiano',
      'English',
      'Español',
    ]);

    options[1].click();
    await fixture.whenStable();
    expect(el.querySelector('#settings-language')!.textContent).toContain('Language');
    expect(options[1].getAttribute('aria-checked')).toBe('true');
  });
});
