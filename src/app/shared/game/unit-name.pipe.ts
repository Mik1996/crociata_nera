import { inject, Pipe, PipeTransform } from '@angular/core';
import { translateUnitName } from '../../core/game/units';
import { LanguageService } from '../../core/i18n/language.service';

/**
 * Name of a troop, spell, hero, pet or piece of equipment in the language of the page, from the
 * English name of the API (`unit.*` keys); a unit without translation keeps the API's name.
 */
@Pipe({ name: 'unitName', pure: false })
export class UnitNamePipe implements PipeTransform {
  private readonly language = inject(LanguageService);

  transform(name: string | null | undefined): string {
    return name ? translateUnitName(name, (key) => this.language.t(key)) : '';
  }
}
