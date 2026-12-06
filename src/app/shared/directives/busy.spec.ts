import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatButtonModule } from '@angular/material/button';
import { Icon } from '../components/icon/icon';
import { Busy } from './busy';

@Component({
  imports: [MatButtonModule, Busy, Icon],
  template: `
    <button mat-flat-button class="text" [crnBusy]="busy()">
      <crn-icon matButtonIcon name="add" />
      Aggiungi
    </button>
    <button mat-icon-button class="icon" aria-label="Altro" [crnBusy]="busy()">
      <crn-icon name="more_vert" />
    </button>
  `,
})
class Host {
  busy = signal(false);
}

describe('Busy', () => {
  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const set = async (busy: boolean) => {
      fixture.componentInstance.busy.set(busy);
      fixture.detectChanges();
      await fixture.whenStable();
    };
    return { el, set };
  }

  it('turns a spinner in front of the label while busy, and tells assistive technology', async () => {
    const { el, set } = render();
    const text = el.querySelector<HTMLElement>('button.text')!;
    expect(text.querySelector('.cn-busy-spinner')).toBeNull();
    expect(text.hasAttribute('aria-busy')).toBe(false);

    await set(true);
    const label = text.querySelector('.mdc-button__label')!;
    expect(label.firstElementChild?.classList).toContain('cn-busy-spinner');
    expect(label.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
    expect(label.textContent).toContain('Aggiungi');
    expect(text.classList).toContain('cn-busy');
    expect(text.getAttribute('aria-busy')).toBe('true');

    await set(false);
    expect(text.querySelector('.cn-busy-spinner')).toBeNull();
    expect(text.classList).not.toContain('cn-busy');
    expect(text.hasAttribute('aria-busy')).toBe(false);
  });

  it('puts the spinner in an icon button itself, once', async () => {
    const { el, set } = render();
    await set(true);
    await set(true);
    const icon = el.querySelector<HTMLElement>('button.icon')!;
    expect(icon.querySelectorAll(':scope > .cn-busy-spinner')).toHaveLength(1);
  });
});
