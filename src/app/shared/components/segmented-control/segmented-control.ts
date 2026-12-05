import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';
import { SiteClan } from '../../../core/clans/site-clan';
import { ClanLook } from '../../directives/clan-look';
import { Icon } from '../icon/icon';
import { IconName } from '../icon/icon-names';

/** One choice of a `crn-segmented-control`: the label is shown as it is (already translated). */
export interface SegmentOption<T> {
  value: T;
  label: string;
  /** Shown instead of `label` when the control is narrow (phones); the full label stays for screen readers. */
  shortLabel?: string;
  icon?: IconName;
  /**
   * The colours of a clan of the alliance for the chosen segment (the fill of its buttons, as
   * `crn-tag`'s `clan` tone); gold without it.
   */
  look?: Pick<SiteClan, 'look' | 'colors'>;
}

/**
 * A few mutually exclusive choices side by side, the chosen one filled (e.g. the clan of the
 * alliance a page shows). A radio group for assistive technologies: one tab stop, arrow keys move
 * the choice. Bind `[value]` and `(valueChange)`, or `[(value)]`; `label` names the group. A label
 * cut short by the width (ellipsis) shows the full one in a tooltip.
 */
@Component({
  selector: 'crn-segmented-control',
  imports: [ClanLook, Icon, MatTooltip],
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

  /** Width of the control, so that the cut labels are measured again when it changes. */
  private readonly width = signal(0);
  /** Indexes of the segments whose label is cut short (ellipsis): they get a tooltip. */
  protected readonly clipped = signal<readonly number[]>([], {
    equal: (a, b) => a.length === b.length && a.every((n, i) => n === b[i]),
  });

  constructor() {
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(([entry]) => this.width.set(entry!.contentRect.width));
      observer.observe(this.host.nativeElement);
      inject(DestroyRef).onDestroy(() => observer.disconnect());
    }
    afterRenderEffect({
      read: () => {
        this.options();
        this.width();
        this.clipped.set(this.measureClipped());
      },
    });
  }

  /** The segments whose visible label is wider than its box (the hidden full label is 1px wide). */
  private measureClipped(): number[] {
    const buttons = this.host.nativeElement.querySelectorAll<HTMLButtonElement>('button');
    return [...buttons].flatMap((button, index) =>
      [...button.querySelectorAll<HTMLElement>('.segment__label')].some(
        (label) => label.clientWidth > 1 && label.scrollWidth > label.clientWidth,
      )
        ? [index]
        : [],
    );
  }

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
