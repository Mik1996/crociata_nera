import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as cspReports } from '@/app/api/v1/csp-reports/route';
import { logCspViolations, readCspReports, resetCspViolations } from '@/modules/csp/csp-reports';
import { call } from './helpers';

/** A report of `report-uri` (Firefox, Safari). */
const reportUri = {
  'csp-report': {
    'document-uri': 'https://crociatanera.it/reset-password?token=secret-token#x',
    'violated-directive': "script-src-elem 'self'",
    'effective-directive': 'script-src-elem',
    'blocked-uri': 'inline',
    'source-file': 'https://crociatanera.it/main-AB12CD34.js?v=1',
    'line-number': 3,
    'column-number': 14,
    'script-sample': 'alert(1)\n',
    disposition: 'report',
  },
};

/** A batch of the Reporting API (Chromium). */
const reportingApi = [
  {
    type: 'csp-violation',
    age: 10,
    url: 'https://crociatanera.it/players',
    body: {
      documentURL: 'https://crociatanera.it/players?clan=red',
      effectiveDirective: 'img-src',
      blockedURL: 'https://cdn.example.com/pic.png?sig=abc',
      disposition: 'enforce',
      statusCode: 200,
    },
  },
  { type: 'deprecation', body: { id: 'x' } },
];

let warn: { mock: { calls: unknown[][] }; mockRestore: () => void };

beforeEach(() => {
  resetCspViolations();
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => warn.mockRestore());

const cspLines = () => warn.mock.calls.map((args) => String(args[0])).filter((line) => line.startsWith('[csp]'));

describe('readCspReports', () => {
  it('reads a report-uri report, without query strings, fragments or control characters', () => {
    expect(readCspReports(reportUri)).toEqual([
      {
        disposition: 'report',
        directive: 'script-src-elem',
        blocked: 'inline',
        page: '/reset-password',
        source: 'https://crociatanera.it/main-AB12CD34.js:3:14',
        sample: 'alert(1)',
      },
    ]);
  });

  it('reads the csp-violation entries of a Reporting API batch and skips the others', () => {
    expect(readCspReports(reportingApi)).toEqual([
      {
        disposition: 'enforce',
        directive: 'img-src',
        blocked: 'https://cdn.example.com/pic.png',
        page: '/players',
        source: '',
        sample: '',
      },
    ]);
  });

  it('keeps the first word of an old violated-directive', () => {
    const [violation] = readCspReports({ 'csp-report': { 'violated-directive': "img-src 'self' data:", 'blocked-uri': 'data' } });
    expect(violation).toMatchObject({ directive: 'img-src', blocked: 'data' });
  });

  it('ignores anything that is not a report', () => {
    for (const body of [null, 'text', 42, {}, { 'csp-report': 'x' }, [{ type: 'csp-violation' }], { 'csp-report': {} }]) {
      expect(readCspReports(body)).toEqual([]);
    }
  });
});

describe('logCspViolations', () => {
  it('logs a violation once, then once an hour with the repeats counted', () => {
    const violations = readCspReports(reportUri);
    const start = Date.UTC(2026, 11, 6);
    logCspViolations(violations, start);
    logCspViolations(violations, start + 1000);
    logCspViolations(violations, start + 2000);
    expect(cspLines()).toEqual([
      '[csp] would block "inline" (script-src-elem) on "/reset-password" from "https://crociatanera.it/main-AB12CD34.js:3:14" sample "alert(1)"',
    ]);

    logCspViolations(violations, start + 60 * 60_000);
    expect(cspLines()[1]).toMatch(/\(seen 2 more times since last logged\)$/);
  });
});

describe('POST /api/v1/csp-reports', () => {
  it('logs the violations of both formats, whatever the content type', async () => {
    const first = await call(cspReports, {
      body: JSON.stringify(reportUri),
      headers: { 'content-type': 'application/csp-report' },
      origin: null,
    });
    expect(first.status).toBe(200);
    expect(first.body.result).toBeNull();

    const second = await call(cspReports, {
      body: JSON.stringify(reportingApi),
      headers: { 'content-type': 'application/reports+json' },
    });
    expect(second.status).toBe(200);
    expect(cspLines()).toHaveLength(2);
    expect(cspLines()[1]).toContain('blocked "https://cdn.example.com/pic.png" (img-src) on "/players"');
  });

  it('answers 200 and logs nothing for a body that is not a report', async () => {
    for (const body of ['not json', JSON.stringify({ hello: 'world' }), JSON.stringify([1, 2])]) {
      expect((await call(cspReports, { body })).status).toBe(200);
    }
    expect(cspLines()).toEqual([]);
  });

  it('ignores a body larger than a report can be', async () => {
    const huge = { 'csp-report': { ...reportUri['csp-report'], 'script-sample': 'x'.repeat(70 * 1024) } };
    expect((await call(cspReports, { body: JSON.stringify(huge) })).status).toBe(200);
    expect(cspLines()).toEqual([]);
  });
});
