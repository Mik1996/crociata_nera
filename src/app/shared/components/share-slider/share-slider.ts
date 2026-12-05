import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import { FormValueControl } from '@angular/forms/signals';

/**
 * Two shares of a whole on one slider: the value is the left share, the rest (`total − value`)
 * the right one, both written under the track with their names (e.g. "75% quality · 25% attacks
 * used"). A Signal Forms control: bind it with `[formField]`, or `[(value)]`.
 */
@Component({
  selector: 'crn-share-slider',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './share-slider.html',
  styleUrl: './share-slider.scss',
})
export class ShareSlider implements FormValueControl<number> {
  /** Name of the slider, shown above it (already translated). */
  readonly label = input.required<string>();
  /** Names of the two shares (already translated). */
  readonly leftLabel = input.required<string>();
  readonly rightLabel = input.required<string>();
  /** The whole the two shares make up. */
  readonly total = input(100);
  /** Unit after each share (`%` by default). */
  readonly unit = input('%');

  readonly value = model(0);
  readonly disabled = input(false);
  readonly min = input<number | undefined>(undefined);
  readonly max = input<number | undefined>(undefined);
  readonly touch = output<void>();

  protected readonly rest = computed(() => this.total() - this.value());
  /** Both shares, for screen readers (the line under the track is hidden from them). */
  protected readonly valueText = computed(
    () =>
      `${this.value()}${this.unit()} ${this.leftLabel()}, ${this.rest()}${this.unit()} ${this.rightLabel()}`,
  );

  protected onInput(raw: string): void {
    const n = Number(raw);
    if (Number.isFinite(n)) this.value.set(n);
  }
}
