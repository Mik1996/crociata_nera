import { ChangeDetectionStrategy, Component, ElementRef, inject, input, model } from '@angular/core';
import { Icon } from '../icon/icon';
import { IconName } from '../icon/icon-names';

/**
 * Colour of the chosen segment: `gold` (default) or the colours of a clan of the alliance (the fill
 * of its buttons, as `crn-tag`'s clan tones).
 */
export type SegmentTone = 'gold' | 'clan-black' | 'clan-red' | 'clan-gold';

/** One choice of a `crn-segmented-control`: the label is shown as it is (already translated). */
export interface SegmentOption<T> {
  value: T;
  label: string;
  /** Shown instead of `label` when the control is narrow (phones); the full label stays for screen readers. */
  shortLabel?: string;
  icon?: IconName;
  tone?: SegmentTone;
}

/**
 * A few mutually exclusive choices side by side, the chosen one filled (e.g. the clan of the
 * alliance a page shows). A radio group for assistive technologies: one tab stop, arrow keys move
 * the choice. Bind `[value]` and `(valueChange)`, or `[(value)]`; `label` names the group.
 */
@Component({
  selector: 'crn-segmented-control',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'radiogroup', '[attr.aria-label]': 'label()' },
  templateUrl: './segmented-control.html',
  styleUrl: './segmented-control.scss',
})
export class SegmentedControl<T> {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly label = input.required<string>();
  readonly options = input.required<readonly SegmentOption<T>[]>();
  readonly disabled = input(false);
  readonly value = model<T>();

  protected choose(option: SegmentOption<T>): void {
    if (!this.disabled()) this.value.set(option.value);
  }

  /** Arrow keys, Home and End move the choice (and the focus) as in a radio group. */
  protected onKeydown(event: KeyboardEvent, index: number): void {
    const count = this.options().length;
    const next =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? (index + 1) % count
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? (index - 1 + count) % count
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? count - 1
              : null;
    if (next === null) return;
    event.preventDefault();
    this.choose(this.options()[next]!);
    this.host.nativeElement.querySelectorAll<HTMLButtonElement>('button')[next]?.focus();
  }
}
