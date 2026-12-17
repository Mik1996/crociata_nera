import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { TranslatePipe } from '@ngx-translate/core';
import { AnnouncementsAdminService } from '../../../../core/backend/announcements-admin.service';
import {
  AnnouncementKind,
  AnnouncementKindSetting,
  AnnouncementSettings,
  BackendMessage,
} from '../../../../core/backend/backend-api.types';
import { backendErrors } from '../../../../core/backend/backend-errors';
import { AllianceClans } from '../../../../core/clans/alliance-clans';
import { LanguageService } from '../../../../core/i18n/language.service';
import { LanguageCode } from '../../../../core/i18n/languages';
import { Alert } from '../../../../shared/components/alert/alert';
import { Icon } from '../../../../shared/components/icon/icon';
import { LoadState } from '../../../../shared/components/load-state/load-state';
import { Busy } from '../../../../shared/directives/busy';
import { ClanLook } from '../../../../shared/directives/clan-look';
import { KIND_ICONS } from './announcement-kinds';

/**
 * Form of the Announcements tab, a row per kind of announcement. The first switch turns on or off the
 * drafts the backend prepares: a kind turned off gets no new drafts, and what closes while it is off is
 * not announced once it is on again. Then a switch per clan has the clan's new drafts publish by
 * themselves, in the language the page has when it is turned on.
 */
@Component({
  selector: 'crn-announcement-settings-form',
  imports: [
    Busy,
    MatButtonModule,
    MatSlideToggleModule,
    TranslatePipe,
    Alert,
    ClanLook,
    Icon,
    LoadState,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './announcement-settings-form.html',
  styleUrl: './announcement-settings-form.scss',
})
export class AnnouncementSettingsForm {
  private readonly service = inject(AnnouncementsAdminService);
  private readonly clans = inject(AllianceClans);
  private readonly language = inject(LanguageService);

  protected readonly kindIcons = KIND_ICONS;
  protected readonly settings = rxResource({ stream: () => this.service.settings() });
  /** The settings as being changed in the form. */
  private readonly draft = signal<AnnouncementSettings | null>(null);
  protected readonly saving = signal(false);
  protected readonly feedback = signal<{
    kind: 'success' | 'error';
    messages: BackendMessage[];
  } | null>(null);

  /** The clans of the switches, in the backend's order (a kind may have drafts for some only). */
  protected readonly clanTags = computed(() => [
    ...new Set((this.draft()?.kinds ?? []).flatMap((k) => k.autoPublish.map((c) => c.clanTag))),
  ]);

  /** The rows, in the backend's order: a cell per clan, and what goes out by itself in words. */
  protected readonly rows = computed(() =>
    (this.draft()?.kinds ?? []).map(({ kind, enabled, autoPublish }) => ({
      kind,
      enabled,
      cells: this.clanTags().map((clanTag) => {
        const clan = autoPublish.find((c) => c.clanTag === clanTag);
        return { clanTag, offered: !!clan, on: !!clan?.language };
      }),
      automatic: enabled ? this.byLanguage(autoPublish) : [],
    })),
  );

  /** The kinds that differ from the saved settings, each with only the clans changed. */
  private readonly changes = computed<AnnouncementKindSetting[]>(() => {
    const saved = this.settings.hasValue() ? this.settings.value().kinds : [];
    return (this.draft()?.kinds ?? []).flatMap((now) => {
      const was = saved.find((k) => k.kind === now.kind);
      const autoPublish = now.autoPublish.filter(
        (c) => was?.autoPublish.find((w) => w.clanTag === c.clanTag)?.language !== c.language,
      );
      return was?.enabled === now.enabled && !autoPublish.length ? [] : [{ ...now, autoPublish }];
    });
  });
  protected readonly dirty = computed(() => this.changes().length > 0);

  constructor() {
    effect(() => {
      if (this.settings.hasValue()) this.draft.set(this.settings.value());
    });
  }

  protected clanOf(tag: string) {
    return this.clans.byTag(tag) ?? null;
  }

  protected clanName(tag: string): string {
    return this.clans.byTag(tag)?.name ?? tag;
  }

  protected toggleDrafts(kind: AnnouncementKind, enabled: boolean): void {
    this.change(kind, (k) => ({ ...k, enabled }));
  }

  protected toggleAuto(kind: AnnouncementKind, clanTag: string, on: boolean): void {
    const language = on ? this.language.current() : null;
    this.change(kind, (k) => ({
      ...k,
      autoPublish: k.autoPublish.map((c) => (c.clanTag === clanTag ? { clanTag, language } : c)),
    }));
  }

  protected save(): void {
    if (!this.dirty()) return;
    this.saving.set(true);
    this.feedback.set(null);
    this.service.updateSettings(this.changes()).subscribe({
      next: (settings) => {
        this.settings.set(settings);
        this.saving.set(false);
        this.feedback.set({
          kind: 'success',
          messages: [{ key: 'SUCCESS.ANNOUNCEMENT_SETTINGS_UPDATED' }],
        });
      },
      error: (error: unknown) => {
        const { fields, general } = backendErrors(error);
        this.feedback.set({ kind: 'error', messages: [...general, ...fields] });
        this.saving.set(false);
      },
    });
  }

  /** Back to the saved settings. */
  protected revert(): void {
    if (this.settings.hasValue()) this.draft.set(this.settings.value());
    this.feedback.set(null);
  }

  private change(
    kind: AnnouncementKind,
    update: (setting: AnnouncementKindSetting) => AnnouncementKindSetting,
  ): void {
    this.draft.update((d) => d && { kinds: d.kinds.map((k) => (k.kind === kind ? update(k) : k)) });
  }

  /** The names of the clans that publish by themselves, by language (usually one). */
  private byLanguage(autoPublish: AnnouncementKindSetting['autoPublish']) {
    const names = new Map<LanguageCode, string[]>();
    for (const { clanTag, language } of autoPublish) {
      if (language) names.set(language, [...(names.get(language) ?? []), this.clanName(clanTag)]);
    }
    return [...names].map(([language, clans]) => ({ language, clans: clans.join(', ') }));
  }
}
