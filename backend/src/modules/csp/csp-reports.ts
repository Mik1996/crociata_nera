/**
 * Content Security Policy violation reports, sent by the browsers to `POST /api/v1/csp-reports`
 * (`report-uri` and `report-to` of the policies in `deploy/Caddyfile`). They are only logged, one
 * line per distinct violation (`[csp] …`, `docker compose logs backend | grep '\[csp\]'`): enough to
 * see what the policy would block before enforcing it, without storing anything.
 *
 * Anybody can post here, so nothing in a report is trusted: values are shortened, stripped of
 * control characters, query strings and fragments (a page address may carry a password-reset token)
 * and logged as JSON strings; repeats of a violation are counted, not logged again.
 */

/** A violation as logged: every field already cleaned. */
export interface CspViolation {
  /** `report` (Report-Only policy) or `enforce`. */
  disposition: string;
  /** The directive that refused it, e.g. `script-src-elem`. */
  directive: string;
  /** What was refused: an address without query (`https://host/path`), or `inline`, `eval`, `data`… */
  blocked: string;
  /** Path of the page (no query). */
  page: string;
  /** `file:line:column` of the code that caused it, when the browser tells. */
  source: string;
  /** First characters of the refused inline code, when the policy asks for them. */
  sample: string;
}

/** Largest body read: a batch of the Reporting API is a few KB. */
export const MAX_REPORT_BODY = 64 * 1024;
/** Reports read from one request (the Reporting API sends them in batches). */
const MAX_REPORTS_PER_REQUEST = 20;
/** A violation seen again is logged once more (with its count) after this long. */
const REPEAT_LOG_MS = 60 * 60_000;
/** Distinct violations remembered; the oldest are forgotten beyond it. */
const MAX_REMEMBERED = 500;

type Fields = Record<string, unknown>;

/**
 * The violations in a request body, in either format: `report-uri` (Firefox, Safari:
 * `{ "csp-report": { "violated-directive": … } }`) or the Reporting API of `report-to` (Chromium:
 * `[{ "type": "csp-violation", "body": { "effectiveDirective": … } }]`). Anything else is ignored.
 */
export function readCspReports(body: unknown): CspViolation[] {
  const entries: Fields[] = [];
  if (Array.isArray(body)) {
    for (const item of body) {
      if (isFields(item) && item.type === 'csp-violation' && isFields(item.body)) entries.push(fromReportingApi(item.body));
    }
  } else if (isFields(body) && isFields(body['csp-report'])) {
    entries.push(fromReportUri(body['csp-report']));
  }
  return entries.slice(0, MAX_REPORTS_PER_REQUEST).map(clean).filter((v) => v.directive !== '');
}

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fromReportingApi(b: Fields): Fields {
  return {
    disposition: b.disposition,
    directive: b.effectiveDirective,
    blocked: b.blockedURL,
    page: b.documentURL,
    file: b.sourceFile,
    line: b.lineNumber,
    column: b.columnNumber,
    sample: b.sample,
  };
}

function fromReportUri(r: Fields): Fields {
  return {
    disposition: r.disposition,
    directive: r['effective-directive'] ?? r['violated-directive'],
    blocked: r['blocked-uri'],
    page: r['document-uri'],
    file: r['source-file'],
    line: r['line-number'],
    column: r['column-number'],
    sample: r['script-sample'],
  };
}

function clean(f: Fields): CspViolation {
  const file = address(f.file);
  const line = typeof f.line === 'number' ? `:${f.line}` : '';
  const column = line && typeof f.column === 'number' ? `:${f.column}` : '';
  return {
    disposition: text(f.disposition, 10) || 'report',
    // `violated-directive` of older browsers is the whole directive (`script-src 'self' …`).
    directive: text(f.directive, 40).split(' ')[0] ?? '',
    blocked: address(f.blocked),
    page: pathOf(f.page),
    source: file ? `${file}${line}${column}` : '',
    sample: text(f.sample, 80),
  };
}

/** A string of at most `max` characters, without control characters; '' for anything else. */
function text(value: unknown, max: number): string {
  // eslint-disable-next-line no-control-regex
  return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max) : '';
}

/** An address without query and fragment (keywords such as `inline` pass as they are). */
function address(value: unknown): string {
  const raw = text(value, 300);
  try {
    const url = new URL(raw);
    if (url.protocol === 'http:' || url.protocol === 'https:') return `${url.origin}${url.pathname}`.slice(0, 200);
    return url.protocol.replace(':', '');
  } catch {
    return (raw.split(/[?#]/)[0] ?? '').slice(0, 200);
  }
}

/** The path of a page address (the host is always the site's). */
function pathOf(value: unknown): string {
  const raw = text(value, 300);
  try {
    return new URL(raw).pathname.slice(0, 200);
  } catch {
    return (raw.split(/[?#]/)[0] ?? '').slice(0, 200);
  }
}

interface Seen {
  /** Times seen since it was last logged. */
  repeats: number;
  loggedAt: number;
}

const seen = new Map<string, Seen>();

/**
 * Logs each violation the first time it is seen, then at most once an hour with how many times it came
 * back meanwhile. Same violation = same disposition, directive, refused address and source.
 */
export function logCspViolations(violations: CspViolation[], now = Date.now()): void {
  for (const v of violations) {
    const key = [v.disposition, v.directive, v.blocked, v.source].join('|');
    const known = seen.get(key);
    if (known && now - known.loggedAt < REPEAT_LOG_MS) {
      known.repeats++;
      continue;
    }
    const repeats = known?.repeats ?? 0;
    seen.delete(key);
    seen.set(key, { repeats: 0, loggedAt: now });
    if (seen.size > MAX_REMEMBERED) seen.delete(seen.keys().next().value!);
    console.warn(
      `[csp] ${v.disposition === 'enforce' ? 'blocked' : 'would block'} ${JSON.stringify(v.blocked || 'unknown')} (${v.directive})` +
        ` on ${JSON.stringify(v.page)}` +
        (v.source ? ` from ${JSON.stringify(v.source)}` : '') +
        (v.sample ? ` sample ${JSON.stringify(v.sample)}` : '') +
        (repeats ? ` (seen ${repeats} more times since last logged)` : ''),
    );
  }
}

/** Forgets the violations seen (tests). */
export function resetCspViolations(): void {
  seen.clear();
}
