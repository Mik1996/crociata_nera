import { Busy } from '../../../shared/directives/busy';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslatePipe } from '@ngx-translate/core';
import {
  AdminClan,
  BackendMessage,
  CLAN_IMAGE_SLOTS,
  ClanImageSlot,
  ClanLookName,
  ClanLookup,
  ClanSettings,
} from '../../../core/backend/backend-api.types';
import { backendErrors } from '../../../core/backend/backend-errors';
import { ClansAdminService } from '../../../core/backend/clans-admin.service';
import { LanguageService } from '../../../core/i18n/language.service';
import { MAX_SOURCE_BYTES, prepareImage } from '../../../core/utils/prepare-image';
import { GameButton } from '../../../shared/directives/button';
import { FormErrors } from '../../../shared/components/form-errors/form-errors';
import { Icon } from '../../../shared/components/icon/icon';
import { Select, SelectOption } from '../../../shared/components/select/select';
import { PLAYER_TAG_PATTERN } from '../../auth/auth-form';
import { normalizePlayerTag } from '../users/components/link-players-dialog';

export interface ClanDialogData {
  /** The clan to change; `null` to add one. */
  clan: AdminClan | null;
}

/** `?clan=` of the pages: lower case letters, digits and dashes (as the backend checks it). */
export const CLAN_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A slug from a clan's name: `Crociata d'Oro` → `crociata-d-oro` (at most 24 characters). */
export function slugOf(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
    .replace(/-+$/, '');
}

const LOOKS: readonly ClanLookName[] = ['black', 'red', 'gold', 'custom'];
/**
 * Colours a new custom look starts from: values of a form (the clan's own data, saved by the
 * backend as `#rrggbb`), not colours of the site.
 */
const DEFAULT_COLORS = { base: '#1f6fb2', accent: '#e2b24c' }; // color-lint: allow (form data, see above)

/** What each slot asks for, and the size shown in the dialog. */
const SLOT_RULES: Record<
  ClanImageSlot,
  { kind: 'crest' | 'mascot'; preview: string; maxSide: number }
> = {
  crest: { kind: 'crest', preview: '256', maxSide: 1024 },
  stand: { kind: 'mascot', preview: '360', maxSide: 1536 },
  guard: { kind: 'mascot', preview: '360', maxSide: 1536 },
  heart: { kind: 'mascot', preview: '360', maxSide: 1536 },
  fist: { kind: 'mascot', preview: '360', maxSide: 1536 },
  oath: { kind: 'mascot', preview: '360', maxSide: 1536 },
};

/** Pictures the backend accepts: transparency is needed, so no JPEG. */
const PICTURE_TYPES = ['image/png', 'image/webp'];

/**
 * Adds a clan to the alliance (its tag checked in the game first) or changes one: `?clan=` of its
 * pages, colours (a preset or two of its own), duties, and its pictures (crest and mascot poses),
 * uploaded one by one as soon as they are chosen. A new clan gets its pictures once it is added:
 * the dialog stays open for them. Closes with `true` when something changed.
 */
@Component({
  selector: 'crn-clan-dialog',
  imports: [Busy, 
    FormsModule,
    FormErrors,
    GameButton,
    Icon,
    MatButtonModule,
    MatCheckboxModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressSpinnerModule,
    Select,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './clan-dialog.html',
  styleUrl: './clan-dialog.scss',
})
export class ClanDialog {
  private readonly data = inject<ClanDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<ClanDialog, boolean>>(MatDialogRef);
  private readonly service = inject(ClansAdminService);
  private readonly language = inject(LanguageService);

  /** The clan as saved: `null` until a new one is added. */
  protected readonly clan = signal<AdminClan | null>(this.data.clan);
  protected readonly adding = this.data.clan === null;
  /** Something was saved: the page reads the clans again. */
  private changed = false;

  // --- The clan of the game (adding only) ---
  protected readonly tag = signal('');
  protected readonly found = signal<ClanLookup | null>(null);
  protected readonly looking = signal(false);
  protected readonly tagValid = computed(() => PLAYER_TAG_PATTERN.test(this.tag().trim()));

  // --- Settings ---
  protected readonly slug = signal(this.data.clan?.slug ?? '');
  protected readonly look = signal<ClanLookName>(this.data.clan?.look ?? 'black');
  protected readonly base = signal(this.data.clan?.colors?.base ?? DEFAULT_COLORS.base);
  protected readonly accent = signal(this.data.clan?.colors?.accent ?? DEFAULT_COLORS.accent);
  protected readonly cwlOverflow = signal(this.data.clan?.roles.includes('cwlOverflow') ?? false);
  protected readonly slugValid = computed(() => {
    const slug = this.slug().trim().toLowerCase();
    return slug.length >= 2 && slug.length <= 24 && CLAN_SLUG_PATTERN.test(slug);
  });

  protected readonly lookOptions = computed<SelectOption<ClanLookName>[]>(() => {
    this.language.current();
    return LOOKS.map((look) => ({
      value: look,
      label: this.language.t(`clansAdmin.look.${look}`),
    }));
  });

  protected readonly busy = signal(false);
  protected readonly errors = signal<BackendMessage[]>([]);

  // --- Pictures ---
  protected readonly slots = CLAN_IMAGE_SLOTS;
  protected readonly rules = SLOT_RULES;
  protected readonly pictureTypes = PICTURE_TYPES.join(',');
  /** The slot being uploaded or removed. */
  protected readonly pictureBusy = signal<ClanImageSlot | null>(null);
  protected readonly pictureErrors = signal<Partial<Record<ClanImageSlot, BackendMessage>>>({});

  /** The settings can be saved: a valid slug, and for a new clan a clan found in the game. */
  protected readonly canSave = computed(
    () =>
      this.slugValid() &&
      (!this.adding || this.clan() !== null || this.found()?.registered === null),
  );

  protected title(): string {
    const clan = this.clan();
    return clan
      ? this.language.t('clansAdmin.dialog.editTitle', { name: clan.name })
      : this.language.t('clansAdmin.dialog.addTitle');
  }

  /** Reads the clan of the typed tag in the game. */
  protected lookUp(): void {
    if (!this.tagValid() || this.looking()) return;
    this.looking.set(true);
    this.errors.set([]);
    this.found.set(null);
    this.service.lookup(normalizePlayerTag(this.tag())).subscribe({
      next: (clan) => {
        this.found.set(clan);
        if (!this.slug()) this.slug.set(slugOf(clan.name));
        this.looking.set(false);
      },
      error: (error: unknown) => {
        this.showErrors(error);
        this.looking.set(false);
      },
    });
  }

  protected tagChanged(value: string): void {
    this.tag.set(value);
    this.found.set(null);
  }

  private settings(): ClanSettings {
    const look = this.look();
    return {
      slug: this.slug().trim().toLowerCase(),
      look,
      colors: look === 'custom' ? { base: this.base(), accent: this.accent() } : null,
      roles: this.cwlOverflow() ? ['cwlOverflow'] : [],
    };
  }

  /** Adds the clan (then the pictures can be chosen) or saves its settings. */
  protected save(): void {
    if (!this.canSave() || this.busy()) return;
    const clan = this.clan();
    const found = this.found();
    const request = clan
      ? this.service.update(clan.tag, this.settings())
      : found
        ? this.service.create(found.tag, this.settings())
        : null;
    if (!request) return;
    this.busy.set(true);
    this.errors.set([]);
    request.subscribe({
      next: (saved) => {
        this.changed = true;
        this.busy.set(false);
        if (clan) this.ref.close(true);
        else this.clan.set(saved);
      },
      error: (error: unknown) => {
        this.showErrors(error);
        this.busy.set(false);
      },
    });
  }

  protected close(): void {
    this.ref.close(this.changed);
  }

  protected pictureUrl(slot: ClanImageSlot): string | null {
    const image = this.clan()?.images[slot];
    return image ? this.service.imageUrl(image.key, SLOT_RULES[slot].preview) : null;
  }

  /** Checks, shrinks and uploads the chosen picture of a slot. */
  protected async pick(slot: ClanImageSlot, input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    const clan = this.clan();
    if (!file || !clan || this.pictureBusy()) return;
    this.setPictureError(slot, null);
    if (!PICTURE_TYPES.includes(file.type)) {
      this.setPictureError(slot, { key: 'ERROR.CLAN_IMAGE_NEEDS_TRANSPARENCY' });
      return;
    }
    if (file.size > MAX_SOURCE_BYTES) {
      this.setPictureError(slot, {
        key: 'ERROR.IMAGE_IS_TOO_LARGE',
        params: { max: MAX_SOURCE_BYTES / 1024 / 1024 },
      });
      return;
    }
    this.pictureBusy.set(slot);
    let image: Blob;
    try {
      image = (await prepareImage(file, { maxSide: SLOT_RULES[slot].maxSide, transparent: true }))
        .blob;
    } catch {
      this.setPictureError(slot, { key: 'ERROR.IMAGE_IS_NOT_VALID' });
      this.pictureBusy.set(null);
      return;
    }
    this.service.setImage(clan.tag, slot, image).subscribe({
      next: (saved) => this.pictureSaved(saved),
      error: (error: unknown) => this.pictureFailed(slot, error),
    });
  }

  protected removePicture(slot: ClanImageSlot): void {
    const clan = this.clan();
    if (!clan || this.pictureBusy()) return;
    this.pictureBusy.set(slot);
    this.setPictureError(slot, null);
    this.service.deleteImage(clan.tag, slot).subscribe({
      next: (saved) => this.pictureSaved(saved),
      error: (error: unknown) => this.pictureFailed(slot, error),
    });
  }

  private pictureSaved(clan: AdminClan): void {
    this.changed = true;
    this.clan.set(clan);
    this.pictureBusy.set(null);
  }

  private pictureFailed(slot: ClanImageSlot, error: unknown): void {
    const { fields, general } = backendErrors(error);
    const message = [...fields, ...general][0];
    if (message) this.setPictureError(slot, message);
    this.pictureBusy.set(null);
  }

  private setPictureError(slot: ClanImageSlot, message: BackendMessage | null): void {
    this.pictureErrors.update((errors) => {
      const next = { ...errors };
      if (message) next[slot] = message;
      else delete next[slot];
      return next;
    });
  }

  private showErrors(error: unknown): void {
    const { fields, general } = backendErrors(error);
    this.errors.set([...general, ...fields]);
  }
}
