import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CollapsibleCard } from './collapsible-card';

@Component({
  imports: [CollapsibleCard],
  template: `<crn-collapsible-card heading="Heroes" [note]="note()" [(open)]="open">
    <p class="content">Fields</p>
  </crn-collapsible-card>`,
})
class Host {
  readonly note = signal<string | null>('up to 20 points');
  readonly open = signal(true);
}

describe('CollapsibleCard', () => {
  async function create() {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const details = el.querySelector('details')!;
    return { fixture, el, details };
  }

  it('is an open card with the title, the note in brackets and the content', async () => {
    const { el, details } = await create();
    expect(el.querySelector('crn-collapsible-card')!.classList).toContain('cn-card');
    expect(details.open).toBe(true);
    expect(el.querySelector('h2')!.textContent!.replace(/\s+/g, ' ').trim()).toBe(
      'Heroes (up to 20 points)',
    );
    expect(el.querySelector('.collapsible__body .content')).not.toBeNull();
  });

  it('leaves the brackets out without a note', async () => {
    const { fixture, el } = await create();
    fixture.componentInstance.note.set(null);
    await fixture.whenStable();
    expect(el.querySelector('h2')!.textContent!.trim()).toBe('Heroes');
  });

  it('follows the toggle of the details both ways', async () => {
    const { fixture, details } = await create();
    details.open = false;
    details.dispatchEvent(new Event('toggle'));
    await fixture.whenStable();
    expect(fixture.componentInstance.open()).toBe(false);
    fixture.componentInstance.open.set(true);
    await fixture.whenStable();
    expect(details.open).toBe(true);
  });
});
