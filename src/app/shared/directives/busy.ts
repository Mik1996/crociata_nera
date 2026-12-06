import { afterRenderEffect, Directive, ElementRef, inject, input, Renderer2 } from '@angular/core';

/**
 * A button whose action is running (data on its way to the backend, a file being made):
 * `<button mat-flat-button [crnBusy]="saving()" [disabled]="saving()">`. A spinner turns in front of
 * the label, in place of the leading icon (icon buttons: in place of the icon), in the colour of the
 * text; `aria-busy` tells assistive technology. The button stays as wide as the label allows and the
 * page keeps it disabled itself (`[disabled]`), as before.
 *
 * Every button that sends data waits like this: put it on the one that was pressed, not on every
 * button sharing the same busy state.
 */
@Directive({
  selector: '[crnBusy]',
  host: {
    '[class.cn-busy]': 'crnBusy()',
    '[attr.aria-busy]': "crnBusy() ? 'true' : null",
  },
})
export class Busy {
  readonly crnBusy = input(false);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly renderer = inject(Renderer2);
  private spinner: HTMLElement | null = null;

  constructor() {
    afterRenderEffect(() => {
      if (this.crnBusy()) this.show();
      else this.hide();
    });
  }

  private show(): void {
    if (this.spinner) return;
    const spinner: HTMLElement = this.renderer.createElement('span');
    this.renderer.addClass(spinner, 'cn-busy-spinner');
    this.renderer.setAttribute(spinner, 'aria-hidden', 'true');
    // Material buttons with text wrap it in a label; icon buttons have none.
    const label = this.host.querySelector(':scope > .mdc-button__label');
    const parent = label ?? this.host;
    this.renderer.insertBefore(parent, spinner, parent.firstChild);
    this.spinner = spinner;
  }

  private hide(): void {
    if (!this.spinner) return;
    this.spinner.remove();
    this.spinner = null;
  }
}
