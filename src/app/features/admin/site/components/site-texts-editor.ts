import { Busy } from '../../../../shared/directives/busy';
import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { TranslatePipe } from '@ngx-translate/core';
import { BackendMessage } from '../../../../core/backend/backend-api.types';
import { backendErrors } from '../../../../core/backend/backend-errors';
import { SiteAdminService } from '../../../../core/backend/site-admin.service';
import { noCache } from '../../../../core/http/http-cache';
import { SITE_TEXT_PARAMS } from '../../../../core/i18n/site-text-parser';
import { LanguageCode, LANGUAGES } from '../../../../core/i18n/languages';
import { LanguageService } from '../../../../core/i18n/language.service';
import { SiteInfo } from '../../../../core/site/site-info';
import {
  MAX_SITE_TEXT,
  SITE_TEXT_KEYS,
  SiteTextKey,
  SiteTexts,
} from '../../../../core/site/site-texts';
import { Alert } from '../../../../shared/components/alert/alert';
import { Icon } from '../../../../shared/components/icon/icon';
import {
  SegmentedControl,
  SegmentOption,
} from '../../../../shared/components/segmented-control/segmented-control';
import { GameButton } from '../../../../shared/directives/button';

/** The texts in groups, as the site uses them. */
const GROUPS: readonly { id: string; keys: readonly SiteTextKey[] }[] = [
  {
    id: 'alliance',
    keys: [
      'site.allianceOf',
      'nav.group.alliance',
      'kicker.players',
      'join.subtitle',
      'profile.access.notMember',
    ],
  },
  { id: 'seo', keys: SITE_TEXT_KEYS.filter((k) => k.startsWith('seo.')) },
  {
    id: 'welcome',
    keys: SITE_TEXT_KEYS.filter((k) => k.startsWith('welcome.') && !k.startsWith('welcome.rules.')),
  },
  { id: 'rules', keys: SITE_TEXT_KEYS.filter((k) => k.startsWith('welcome.rules.')) },
];

/**
 * The texts of the site the administrators may rewrite (`SITE_TEXT_KEYS`), one language at a time:
 * each field shows the text of the translation file as placeholder, an empty field keeps it. Saves
 * every language at once (`PATCH /admin/site` replaces the saved texts).
 */
@Component({
  selector: 'crn-site-texts-editor',
  imports: [Busy, 
    Alert,
    GameButton,
    Icon,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    SegmentedControl,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './site-texts-editor.html',
  styleUrl: './site-texts-editor.scss',
})
export class SiteTextsEditor {
  private readonly http = inject(HttpClient);
  private readonly service = inject(SiteAdminService);

  readonly site = input.required<SiteInfo>();
  readonly saved = output<SiteInfo>();

  protected readonly groups = GROUPS;
  protected readonly max = MAX_SITE_TEXT;
  /** `{{site}}`, `{{clans}}`…: written as they are, never translated. */
  protected readonly params = SITE_TEXT_PARAMS.map((p) => `{{${p}}}`).join(' · ');
  protected readonly language = signal<LanguageCode>(inject(LanguageService).current());
  protected readonly languages: SegmentOption<LanguageCode>[] = LANGUAGES.map((l) => ({
    value: l.code,
    label: l.name,
    shortLabel: l.code.slice(0, 2).toUpperCase(),
  }));

  /** The translation file of the language shown: its texts are the placeholders. */
  protected readonly file = rxResource({
    params: () => this.language(),
    stream: ({ params }) =>
      this.http.get<Record<string, unknown>>(`i18n/${params}.json`, { context: noCache() }),
  });

  /** The texts being written, every language. */
  protected readonly draft = signal<SiteTexts>({});
  protected readonly saving = signal(false);
  protected readonly feedback = signal<{
    kind: 'success' | 'error';
    messages: BackendMessage[];
  } | null>(null);

  readonly dirty = computed(
    () => same(compact(this.draft()), compact(this.site().texts)) === false,
  );
  protected readonly valid = computed(() =>
    Object.values(this.draft()).every((texts) =>
      Object.values(texts ?? {}).every((t) => (t ?? '').trim().length <= MAX_SITE_TEXT),
    ),
  );
  /** Rewritten texts by language: the count beside each language. */
  protected readonly rewritten = computed(() => {
    const texts = compact(this.draft());
    return (code: LanguageCode) => Object.keys(texts[code] ?? {}).length;
  });

  constructor() {
    // Starts from the saved texts, and follows them after a save.
    effect(() => this.draft.set(structuredClone(this.site().texts)));
  }

  /** Texts of a group rewritten in the language shown. */
  protected rewrittenIn(keys: readonly SiteTextKey[]): number {
    const texts = this.draft()[this.language()] ?? {};
    return keys.filter((key) => (texts[key] ?? '').trim()).length;
  }

  /** Drops what was written since the last save. */
  protected revert(): void {
    this.draft.set(structuredClone(this.site().texts));
    this.feedback.set(null);
  }

  protected text(key: SiteTextKey): string {
    return this.draft()[this.language()]?.[key] ?? '';
  }

  /** The text of the translation file, placeholders and all. */
  protected fileText(key: SiteTextKey): string {
    let node: unknown = this.file.hasValue() ? this.file.value() : null;
    for (const part of key.split('.'))
      node = node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : null;
    return typeof node === 'string' ? node : '';
  }

  protected write(key: SiteTextKey, value: string): void {
    const language = this.language();
    this.draft.update((draft) => ({ ...draft, [language]: { ...draft[language], [key]: value } }));
  }

  protected save(): void {
    if (!this.dirty() || !this.valid() || this.saving()) return;
    this.saving.set(true);
    this.feedback.set(null);
    this.service.update({ texts: compact(this.draft()) }).subscribe({
      next: (site) => {
        this.saving.set(false);
        this.feedback.set({ kind: 'success', messages: [{ key: 'SUCCESS.SITE_UPDATED' }] });
        this.saved.emit(site);
      },
      error: (error: unknown) => {
        const { fields, general } = backendErrors(error);
        this.feedback.set({ kind: 'error', messages: [...general, ...fields] });
        this.saving.set(false);
      },
    });
  }
}

/** The texts as the backend keeps them: trimmed, without empty ones. */
function compact(texts: SiteTexts): SiteTexts {
  const result: SiteTexts = {};
  for (const [language, values] of Object.entries(texts)) {
    const kept = Object.entries(values ?? {})
      .map(([key, text]) => [key, (text ?? '').trim()] as const)
      .filter(([, text]) => text);
    if (kept.length) result[language] = Object.fromEntries(kept);
  }
  return result;
}

function same(a: SiteTexts, b: SiteTexts): boolean {
  const sorted = (t: SiteTexts) =>
    JSON.stringify(
      Object.keys(t)
        .sort()
        .map((l) => [l, Object.entries(t[l] ?? {}).sort(([x], [y]) => x.localeCompare(y))]),
    );
  return sorted(a) === sorted(b);
}
