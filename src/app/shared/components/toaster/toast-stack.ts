import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { TranslatePipe } from '@ngx-translate/core';
import { GameButton } from '../../directives/button';
import { Icon } from '../icon/icon';
import { IconName } from '../icon/icon-names';
import { Toaster, ToastTone } from './toaster';

const ICONS: Record<ToastTone, IconName> = {
  success: 'check_circle',
  error: 'error',
  warning: 'warning_amber',
  info: 'info',
};

/**
 * The toasts of {@link Toaster}, stacked at the bottom of the screen (newest at the bottom). Created by
 * the service in an overlay: pages never place it.
 */
@Component({
  selector: 'crn-toast-stack',
  imports: [MatButtonModule, TranslatePipe, GameButton, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './toast-stack.html',
  styleUrl: './toast-stack.scss',
})
export class ToastStack {
  protected readonly toaster = inject(Toaster);
  protected readonly icons = ICONS;
}
