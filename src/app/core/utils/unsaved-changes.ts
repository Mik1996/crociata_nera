import { inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';
import { LanguageService } from '../i18n/language.service';

/** A page with a form that may hold changes not saved yet. */
export interface HasUnsavedChanges {
  hasUnsavedChanges(): boolean;
}

/**
 * Asks before leaving a page with changes not saved (`canDeactivate` of its route); the page itself
 * asks the browser too on reload or close (`beforeunload`).
 */
export const unsavedChangesGuard: CanDeactivateFn<HasUnsavedChanges> = (page) =>
  !page.hasUnsavedChanges() || confirm(inject(LanguageService).t('common.unsavedConfirm'));
