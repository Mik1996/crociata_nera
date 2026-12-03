import { inject, Injectable } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of } from 'rxjs';
import { CocApiService } from './coc-api';

/**
 * Official badge of the clan (`badgeUrls.large`), from the public data of the clans: header and the
 * empty states. `null` until loaded, when missing or when it cannot be read (callers show the logo of
 * the site).
 */
@Injectable({ providedIn: 'root' })
export class ClanBadge {
  // Optional: components used in isolation (tests) work without the API.
  private readonly api = inject(CocApiService, { optional: true });

  // A plain subscription, not a resource: the header does not hold the app back from being stable.
  readonly url = toSignal(
    this.api
      ? this.api.getWelcome().pipe(
          map((data) => data.clan.badgeUrl ?? null),
          catchError(() => of(null)),
        )
      : of(null),
    { initialValue: null },
  );
}
