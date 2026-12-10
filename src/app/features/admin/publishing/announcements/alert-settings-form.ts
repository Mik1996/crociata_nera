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
import { AlertsAdminService } from '../../../../core/backend/alerts-admin.service';
import {
  AlertKind,
  AlertSettings,
  AlertSettingsChanges,
  BackendMessage,
} from '../../../../core/backend/backend-api.types';
import { backendErrors } from '../../../../core/backend/backend-errors';
import { AllianceClans } from '../../../../core/clans/alliance-clans';
import { APP_CONFIG } from '../../../../core/config/app-config';
import { LanguageService } from '../../../../core/i18n/language.service';
import { LANGUAGES } from '../../../../core/i18n/languages';
import { Alert } from '../../../../shared/components/alert/alert';
import { Icon } from '../../../../shared/components/icon/icon';
import { IconName } from '../../../../shared/components/icon/icon-names';
import { LoadState } from '../../../../shared/components/load-state/load-state';
import { Select, SelectOption } from '../../../../shared/components/select/select';
import { Toaster } from '../../../../shared/components/toaster/toaster';
import { Busy } from '../../../../shared/directives/busy';
import { ClanLook } from '../../../../shared/directives/clan-look';

/** The kinds of alert, by what they follow. */
export const ALERT_GROUPS: readonly {
  id: 'war' | 'cwl' | 'raid';
  icon: IconName;
  kinds: AlertKind[];
}[] = [
  { id: 'war', icon: 'shield', kinds: ['warPreparation', 'warBattle', 'warReminder', 'warEnd'] },
  {
    id: 'cwl',
    icon: 'emoji_events',
    kinds: ['cwlGroup', 'cwlBattle', 'cwlReminder', 'cwlDayEnd', 'cwlSeasonEnd'],
  },
  { id: 'raid', icon: 'castle', kinds: ['raidWeekend', 'raidReminder', 'raidEnd'] },
];

/** Hours offered for the reminders (the saved value is added when it is another one). */
const WAR_HOURS = [1, 2, 3, 4, 6, 8, 12];
const RAID_HOURS = [2, 4, 6, 8, 12, 18, 24, 36, 48];

const pair = (kind: AlertKind, clanTag: string) => `${kind}@${clanTag}`;

/**
 * The live alerts (administrators): which kinds go out to the alerts channel for each clan (a switch
 * per kind and clan), their language and when the reminders go out, and a test message. The alerts
 * themselves are sent by the backend as wars, CWL and Raid Weekends are played.
 */
@Component({
  selector: 'crn-alert-settings-form',
  imports: [
    Busy,
    MatButtonModule,
    MatSlideToggleModule,
    TranslatePipe,
    Alert,
    ClanLook,
    Icon,
    LoadState,
    Select,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './alert-settings-form.html',
  styleUrl: './alert-settings-form.scss',
})
export class AlertSettingsForm {
  private readonly service = inject(AlertsAdminService);
  private readonly clans = inject(AllianceClans);
  private readonly language = inject(LanguageService);
  private readonly toaster = inject(Toaster);

  protected readonly groups = ALERT_GROUPS;
  protected readonly settings = rxResource({ stream: () => this.service.settings() });
  /** The settings as being changed in the form. */
  protected readonly draft = signal<AlertSettings | null>(null);
  protected readonly saving = signal(false);
  protected readonly testing = signal(false);
  /** "Send samples" exists only in development builds (the backend refuses it in production). */
  protected readonly samplesAvailable = !inject(APP_CONFIG).production;
  protected readonly sendingSamples = signal(false);
  /** Clan of the samples: the first one of the switches until another is chosen. */
  private readonly chosenSampleClan = signal<string | null>(null);
  protected readonly sampleClan = computed(
    () => this.chosenSampleClan() ?? this.clanTags()[0] ?? null,
  );
  protected readonly sampleClans = computed<SelectOption<string>[]>(() =>
    this.clanTags().map((tag) => ({ value: tag, label: this.clanName(tag) })),
  );
  protected readonly error = signal<BackendMessage[] | null>(null);

  /** The clans of the switches, in the backend's order. */
  protected readonly clanTags = computed(() => [
    ...new Set((this.draft()?.switches ?? []).map((s) => s.clanTag)),
  ]);
  private readonly enabledPairs = computed(
    () =>
      new Set(
        (this.draft()?.switches ?? []).filter((s) => s.enabled).map((s) => pair(s.kind, s.clanTag)),
      ),
  );

  protected readonly languages: SelectOption<AlertSettings['language']>[] = LANGUAGES.map((l) => ({
    value: l.code,
    label: l.name,
    image: l.flag,
  }));
  protected readonly warHours = computed(() =>
    this.hourOptions(WAR_HOURS, this.draft()?.warReminderHours),
  );
  protected readonly raidHours = computed(() =>
    this.hourOptions(RAID_HOURS, this.draft()?.raidReminderHours),
  );

  /** What differs from the saved settings (switches: only those changed). */
  protected readonly changes = computed<AlertSettingsChanges>(() => {
    const draft = this.draft();
    const saved = this.settings.hasValue() ? this.settings.value() : null;
    if (!draft || !saved) return {};
    const was = new Map(saved.switches.map((s) => [pair(s.kind, s.clanTag), s.enabled]));
    const switches = draft.switches.filter((s) => was.get(pair(s.kind, s.clanTag)) !== s.enabled);
    return {
      ...(draft.language !== saved.language ? { language: draft.language } : {}),
      ...(draft.warReminderHours !== saved.warReminderHours
        ? { warReminderHours: draft.warReminderHours }
        : {}),
      ...(draft.raidReminderHours !== saved.raidReminderHours
        ? { raidReminderHours: draft.raidReminderHours }
        : {}),
      ...(switches.length ? { switches } : {}),
    };
  });
  protected readonly dirty = computed(() => Object.keys(this.changes()).length > 0);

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

  protected isOn(kind: AlertKind, clanTag: string): boolean {
    return this.enabledPairs().has(pair(kind, clanTag));
  }

  protected toggle(kind: AlertKind, clanTag: string, enabled: boolean): void {
    this.draft.update(
      (d) =>
        d && {
          ...d,
          switches: d.switches.map((s) =>
            s.kind === kind && s.clanTag === clanTag ? { ...s, enabled } : s,
          ),
        },
    );
  }

  protected set<K extends 'language' | 'warReminderHours' | 'raidReminderHours'>(
    field: K,
    value: AlertSettings[K] | undefined,
  ): void {
    if (value === undefined) return;
    this.draft.update((d) => d && { ...d, [field]: value });
  }

  protected save(): void {
    const changes = this.changes();
    if (!Object.keys(changes).length) return;
    this.saving.set(true);
    this.error.set(null);
    this.service.updateSettings(changes).subscribe({
      next: (settings) => {
        this.settings.set(settings);
        this.saving.set(false);
        this.toaster.success(this.language.t('SUCCESS.ALERT_SETTINGS_UPDATED'));
      },
      error: (error: unknown) => {
        const { fields, general } = backendErrors(error);
        this.error.set([...general, ...fields]);
        this.saving.set(false);
      },
    });
  }

  /** Back to the saved settings. */
  protected revert(): void {
    if (this.settings.hasValue()) this.draft.set(this.settings.value());
    this.error.set(null);
  }

  protected sendTest(): void {
    this.testing.set(true);
    this.error.set(null);
    this.service.sendTest().subscribe({
      next: () => {
        this.testing.set(false);
        this.toaster.success(this.language.t('SUCCESS.ALERT_TEST_SENT'));
      },
      error: (error: unknown) => {
        const { fields, general } = backendErrors(error);
        this.error.set([...general, ...fields]);
        this.testing.set(false);
      },
    });
  }

  protected chooseSampleClan(tag: string | undefined): void {
    if (tag) this.chosenSampleClan.set(tag);
  }

  /** Sends a sample of every kind of alert for the chosen clan (development only). */
  protected sendSamples(): void {
    this.sendingSamples.set(true);
    this.error.set(null);
    this.service.sendSamples(this.sampleClan() ?? undefined).subscribe({
      next: (count) => {
        this.sendingSamples.set(false);
        this.toaster.success(this.language.t('SUCCESS.ALERT_SAMPLES_SENT', { count }));
      },
      error: (error: unknown) => {
        const { fields, general } = backendErrors(error);
        this.error.set([...general, ...fields]);
        this.sendingSamples.set(false);
      },
    });
  }

  private hourOptions(hours: number[], current: number | undefined): SelectOption<number>[] {
    const all = current === undefined || hours.includes(current) ? hours : [...hours, current];
    return [...all]
      .sort((a, b) => a - b)
      .map((h) => ({ value: h, label: this.language.t('alertsAdmin.hours', { hours: h }) }));
  }
}
