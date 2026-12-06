import { Busy } from '../../../shared/directives/busy';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslatePipe } from '@ngx-translate/core';
import { BackendMessage } from '../../../core/backend/backend-api.types';
import { backendErrors } from '../../../core/backend/backend-errors';
import { SiteAdminService, SiteImageSlot } from '../../../core/backend/site-admin.service';
import { SiteInfo } from '../../../core/site/site-info';
import { HasUnsavedChanges } from '../../../core/utils/unsaved-changes';
import { MAX_SOURCE_BYTES, prepareImage } from '../../../core/utils/prepare-image';
import { Alert } from '../../../shared/components/alert/alert';
import { FormErrors } from '../../../shared/components/form-errors/form-errors';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadState } from '../../../shared/components/load-state/load-state';
import { PageHeader } from '../../../shared/components/page-header/page-header';
import { GameButton } from '../../../shared/directives/button';
import { ScrollFade } from '../../../shared/directives/scroll-fade';
import { SiteTextsEditor } from './components/site-texts-editor';

/** Lengths the backend accepts (`backend/src/modules/site/site.model.ts`). */
export const MAX_SITE_NAME = 40;
export const MAX_SITE_SHORT_NAME = 20;

/** Pictures the backend accepts: transparency is needed, so no JPEG. */
const PICTURE_TYPES = ['image/png', 'image/webp'];

/** Longest side the browser shrinks each picture to before sending it. */
const MAX_SIDE: Record<SiteImageSlot, number> = { logo: 1024, group: 2400 };

/**
 * The identity of the site (administrators): its name and short name (header, browser tab, emails,
 * documents, installed app), its pictures, each uploaded as soon as it is chosen: the logo (the
 * favicon and the app icons are drawn from it) and the mascots together (welcome page), and the
 * texts that tell the story of the alliance (`SiteTextsEditor`).
 */
@Component({
  selector: 'crn-site-page',
  imports: [Busy, 
    Alert,
    FormErrors,
    FormsModule,
    GameButton,
    Icon,
    LoadState,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressSpinnerModule,
    PageHeader,
    ScrollFade,
    SiteTextsEditor,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page--fill', '(window:beforeunload)': 'warnBeforeUnload($event)' },
  templateUrl: './site-page.html',
  styleUrl: './site-page.scss',
})
export class SitePage implements HasUnsavedChanges {
  private readonly service = inject(SiteAdminService);
  private readonly texts = viewChild(SiteTextsEditor);

  /** The name or the texts were changed and not saved. */
  hasUnsavedChanges(): boolean {
    return this.dirty() || !!this.texts()?.dirty();
  }

  /** Reload or close with changes not saved: the browser asks first. */
  protected warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
  }

  protected readonly site = rxResource({ stream: () => this.service.get() });
  protected readonly maxName = MAX_SITE_NAME;
  protected readonly maxShortName = MAX_SITE_SHORT_NAME;
  protected readonly pictureTypes = PICTURE_TYPES.join(',');
  protected readonly slots: readonly SiteImageSlot[] = ['logo', 'group'];

  protected readonly name = signal('');
  protected readonly shortName = signal('');
  protected readonly saving = signal(false);
  protected readonly feedback = signal<{
    kind: 'success' | 'error';
    messages: BackendMessage[];
  } | null>(null);

  /** The slot being uploaded or removed. */
  protected readonly pictureBusy = signal<SiteImageSlot | null>(null);
  protected readonly pictureErrors = signal<Partial<Record<SiteImageSlot, BackendMessage>>>({});

  private readonly saved = computed(() => (this.site.hasValue() ? this.site.value() : null));
  private readonly savedName = computed(() => this.saved()?.name ?? null);
  private readonly savedShortName = computed(() => this.saved()?.shortName ?? null);

  protected readonly valid = computed(() => {
    const name = this.name().trim();
    const short = this.shortName().trim();
    return (
      name.length >= 2 &&
      name.length <= MAX_SITE_NAME &&
      short.length >= 2 &&
      short.length <= MAX_SITE_SHORT_NAME
    );
  });
  protected readonly dirty = computed(() => {
    const site = this.saved();
    return (
      !!site && (this.name().trim() !== site.name || this.shortName().trim() !== site.shortName)
    );
  });

  constructor() {
    // The form starts from the saved names and follows them after a save (a new picture, which
    // leaves the names as they are, does not reset what is being typed).
    effect(() => {
      const name = this.savedName();
      if (name !== null) this.name.set(name);
    });
    effect(() => {
      const shortName = this.savedShortName();
      if (shortName !== null) this.shortName.set(shortName);
    });
  }

  protected save(): void {
    const site = this.saved();
    if (!site || !this.valid() || !this.dirty() || this.saving()) return;
    this.saving.set(true);
    this.feedback.set(null);
    const changes: { name?: string; shortName?: string } = {};
    if (this.name().trim() !== site.name) changes.name = this.name().trim();
    if (this.shortName().trim() !== site.shortName) changes.shortName = this.shortName().trim();
    this.service.update(changes).subscribe({
      next: (saved) => {
        this.site.set(saved);
        this.saving.set(false);
        this.feedback.set({ kind: 'success', messages: [{ key: 'SUCCESS.SITE_UPDATED' }] });
      },
      error: (error: unknown) => {
        const { fields, general } = backendErrors(error);
        this.feedback.set({ kind: 'error', messages: [...general, ...fields] });
        this.saving.set(false);
      },
    });
  }

  /** The picture of a slot as the page shows it; `null` without one. */
  protected picture(site: SiteInfo, slot: SiteImageSlot): string | null {
    return slot === 'logo' ? (site.logo?.src ?? null) : (site.group?.src ?? null);
  }

  /** Checks, shrinks and uploads the chosen picture of a slot. */
  protected async pick(slot: SiteImageSlot, input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.pictureBusy()) return;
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
      image = (await prepareImage(file, { maxSide: MAX_SIDE[slot], transparent: true })).blob;
    } catch {
      this.setPictureError(slot, { key: 'ERROR.IMAGE_IS_NOT_VALID' });
      this.pictureBusy.set(null);
      return;
    }
    this.service.setImage(slot, image).subscribe({
      next: (saved) => this.pictureSaved(saved),
      error: (error: unknown) => this.pictureFailed(slot, error),
    });
  }

  protected removePicture(slot: SiteImageSlot): void {
    if (this.pictureBusy()) return;
    this.pictureBusy.set(slot);
    this.setPictureError(slot, null);
    this.service.deleteImage(slot).subscribe({
      next: (saved) => this.pictureSaved(saved),
      error: (error: unknown) => this.pictureFailed(slot, error),
    });
  }

  /** Texts saved: the page shows the identity as it is now. */
  protected textsSaved(site: SiteInfo): void {
    this.site.set(site);
  }

  private pictureSaved(site: SiteInfo): void {
    this.site.set(site);
    this.pictureBusy.set(null);
  }

  private pictureFailed(slot: SiteImageSlot, error: unknown): void {
    const { fields, general } = backendErrors(error);
    const message = [...fields, ...general][0];
    if (message) this.setPictureError(slot, message);
    this.pictureBusy.set(null);
  }

  private setPictureError(slot: SiteImageSlot, message: BackendMessage | null): void {
    this.pictureErrors.update((errors) => {
      const next = { ...errors };
      if (message) next[slot] = message;
      else delete next[slot];
      return next;
    });
  }
}
