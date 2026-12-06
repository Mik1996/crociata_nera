import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { logCspViolations, MAX_REPORT_BODY, readCspReports } from '@/modules/csp/csp-reports';

/**
 * `POST /api/v1/csp-reports`: violation reports of the Content Security Policy, sent by the browsers
 * (anybody may call it). Both formats are read (`application/csp-report` of `report-uri`,
 * `application/reports+json` of `report-to`); the violations are logged, nothing is stored. Always
 * 200: a body that is not a report, or too large, is ignored (browsers never resend a report).
 */
export const POST = apiHandler({ apiName: ApiName.CSP_REPORTS, database: false }, async ({ request }) => {
  const raw = await request.text().catch(() => '');
  if (raw.length > 0 && raw.length <= MAX_REPORT_BODY) {
    let body: unknown = null;
    try {
      body = JSON.parse(raw);
    } catch {
      // Not JSON: not a report.
    }
    logCspViolations(readCspReports(body));
  }
  return { result: null };
});

export const OPTIONS = preflight;
