import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { form, FormField, max, min } from '@angular/forms/signals';
import { ShareSlider } from './share-slider';

@Component({
  imports: [ShareSlider, FormField],
  template: `<crn-share-slider
    label="Quality"
    leftLabel="stars"
    rightLabel="destruction"
    [formField]="shares.stars"
  />`,
})
class Host {
  readonly model = signal({ stars: 80 });
  readonly shares = form(this.model, (p) => {
    min(p.stars, 10);
    max(p.stars, 90);
  });
}

describe('ShareSlider', () => {
  async function create() {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const range = el.querySelector('input[type=range]') as HTMLInputElement;
    return { fixture, el, range };
  }

  it('shows the value and the rest of the whole, named, with the form limits', async () => {
    const { el, range } = await create();
    expect(el.querySelector('.share__label')!.textContent).toBe('Quality');
    expect(range.value).toBe('80');
    expect(range.min).toBe('10');
    expect(range.max).toBe('90');
    expect(range.getAttribute('aria-valuetext')).toBe('80% stars, 20% destruction');
    expect(el.querySelector('.share__values')!.textContent!.replace(/\s+/g, ' ').trim()).toBe(
      '80% stars 20% destruction',
    );
  });

  it('writes the value moved on the track into the form', async () => {
    const { fixture, el, range } = await create();
    range.value = '65';
    range.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(fixture.componentInstance.model().stars).toBe(65);
    expect(el.querySelector('.share__right')!.textContent).toContain('35%');
  });
});
