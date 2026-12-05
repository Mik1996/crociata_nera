import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatTooltip } from '@angular/material/tooltip';
import { By } from '@angular/platform-browser';
import { SegmentedControl, SegmentOption } from './segmented-control';

@Component({
  imports: [SegmentedControl],
  template: `<crn-segmented-control label="Clan" [options]="options" [(value)]="value" />`,
})
class Host {
  options: SegmentOption<string>[] = [
    { value: 'black', label: 'Nera', look: { look: 'black', colors: null } },
    { value: 'red', label: 'Rossa', look: { look: 'custom', colors: { base: '#aa2200', accent: '#ffcc00' } } },
    { value: 'gold', label: 'Oro' },
  ];
  value = signal('black');
}

describe('SegmentedControl', () => {
  async function create() {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const host = fixture.nativeElement.querySelector('crn-segmented-control') as HTMLElement;
    const buttons = [...host.querySelectorAll('button')];
    return { fixture, host, buttons };
  }

  it('is a radio group with the chosen option checked and the only tab stop', async () => {
    const { host, buttons } = await create();
    expect(host.getAttribute('role')).toBe('radiogroup');
    expect(host.getAttribute('aria-label')).toBe('Clan');
    expect(buttons.map((b) => b.textContent!.trim())).toEqual(['Nera', 'Rossa', 'Oro']);
    expect(buttons.map((b) => b.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
    expect(buttons.map((b) => b.tabIndex)).toEqual([0, -1, -1]);
    expect(buttons[0]!.classList).toContain('segment--clan');
    expect(buttons[0]!.classList).toContain('cn-look--black');
    // A clan's own colours, for the tokens of its look.
    expect(buttons[1]!.classList).toContain('cn-look--custom');
    expect(buttons[1]!.style.getPropertyValue('--cn-look-base')).toBe('#aa2200');
    expect(buttons[2]!.classList).toContain('segment--gold');
  });

  it('changes the value on click', async () => {
    const { fixture, buttons } = await create();
    buttons[1]!.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.value()).toBe('red');
    expect(buttons[1]!.getAttribute('aria-checked')).toBe('true');
    expect(buttons[1]!.classList).toContain('segment--checked');
  });

  it('moves the choice with the arrow keys, wrapping around', async () => {
    const { fixture, buttons } = await create();
    buttons[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    await fixture.whenStable();
    expect(fixture.componentInstance.value()).toBe('gold');
    expect(document.activeElement).toBe(buttons[2]);
    buttons[2]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await fixture.whenStable();
    expect(fixture.componentInstance.value()).toBe('black');
  });

  it('shows the full label in a tooltip only where it is cut short', async () => {
    // jsdom lays nothing out: a label is "cut" when it is wider than its box.
    const proto = HTMLElement.prototype;
    const client = vi.spyOn(proto, 'clientWidth', 'get').mockReturnValue(40);
    const scroll = vi
      .spyOn(proto, 'scrollWidth', 'get')
      .mockImplementation(function (this: HTMLElement) {
        return this.textContent === 'Rossa' ? 60 : 40;
      });
    try {
      const { fixture } = await create();
      const tooltips = fixture.debugElement
        .queryAll(By.directive(MatTooltip))
        .map((d) => d.injector.get(MatTooltip));
      expect(tooltips.map((t) => t.message)).toEqual(['Nera', 'Rossa', 'Oro']);
      expect(tooltips.map((t) => t.disabled)).toEqual([true, false, true]);
    } finally {
      client.mockRestore();
      scroll.mockRestore();
    }
  });
});
