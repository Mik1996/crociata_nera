import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { Icon } from '../icon/icon';
import { IconName } from '../icon/icon-names';

/**
 * A card (`cn-card`) that opens and closes from its title, the chevron on the right. Native
 * `<details>`/`<summary>`: keyboard and screen readers work without code. The content is projected
 * in a column; the page tunes the room with `--crn-collapsible-pad-x`, `--crn-collapsible-pad-y` and
 * `--crn-collapsible-gap` (between the groups of the content).
 */
@Component({
  selector: 'crn-collapsible-card',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'cn-card' },
  templateUrl: './collapsible-card.html',
  styleUrl: './collapsible-card.scss',
})
export class CollapsibleCard {
  /** The title (already translated). */
  readonly heading = input.required<string>();
  /** Shown after the title in brackets, e.g. "up to 25 points" (already translated). */
  readonly note = input<string | null>(null);
  readonly icon = input<IconName | null>(null);
  /** Open by default; `[(open)]` to follow or set it. */
  readonly open = model(true);

  protected onToggle(event: Event): void {
    this.open.set((event.target as HTMLDetailsElement).open);
  }
}
