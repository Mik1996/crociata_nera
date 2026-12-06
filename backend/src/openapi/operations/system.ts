import { ApiName } from '@/lib/http/api-name';
import { MessageKey as K } from '@/lib/http/message-key';
import { Health, WarSyncReport } from '../models/system';
import { ApiOperation } from '../operation';

export const SYSTEM_OPERATIONS: ApiOperation[] = [
  {
    method: 'GET',
    path: '/health',
    operationId: 'getHealth',
    tag: 'System',
    summary: 'Check the service',
    description:
      'Status of the service, MongoDB and the synchronisation, for monitoring. Answers 503 (with the same body, `status: degraded`) when MongoDB is unreachable, the war sync of the built-in scheduler has not succeeded for twice its interval, or the Clash of Clans API refuses the key (`accessDenied*`); `issues` tells which. In production anonymous callers get `status` only (same status codes); administrators get the details with an access token or the credentials of their account (HTTP Basic, as for `/docs`).',
    access: 'public',
    rateLimit: ApiName.HEALTH,
    database: false,
    responses: {
      200: { description: 'Service, database and synchronisation up.', result: Health },
      503: { description: 'Something is wrong (`status: degraded`, see `issues`).', result: Health },
    },
  },
  {
    method: 'POST',
    path: '/csp-reports',
    operationId: 'reportCspViolations',
    tag: 'System',
    summary: 'Report Content Security Policy violations',
    description:
      'Called by the browsers (`report-uri` and `report-to` of the Content Security Policy) when a page breaks the policy. Reads both formats: `application/csp-report` (`{ "csp-report": { … } }`) and the Reporting API (`application/reports+json`, an array of `{ "type": "csp-violation", "body": { … } }`). The violations are logged by the backend (one line per distinct violation, repeats counted), nothing is stored. Always answers 200: a body that is not a report is ignored.',
    access: 'public',
    rateLimit: ApiName.CSP_REPORTS,
    database: false,
    responses: { 200: { description: 'Report received (or ignored).', result: null } },
  },
  {
    method: 'POST',
    path: '/cron/war-sync',
    operationId: 'runWarSync',
    tag: 'System',
    summary: 'Run the synchronisation',
    description:
      'Runs the synchronisation once (wars, Clan War League, Raid Weekends, records, commendations), for deployments without the built-in scheduler (an external cron job). Disabled (404) while `CRON_SECRET` is not set. The result is `null` when a run was already in progress.',
    access: 'cron',
    rateLimit: ApiName.CRON_WAR_SYNC,
    database: false,
    responses: {
      200: { description: 'Run completed (or skipped: `result` is `null`).', result: WarSyncReport.nullable() },
      502: {
        description: 'The Clash of Clans API failed: the report has the error.',
        result: WarSyncReport,
        messages: [K.WAR_SYNC_FAILED],
      },
    },
    errors: { 401: [K.UNAUTHORIZED], 404: [K.NOT_FOUND] },
  },
  {
    method: 'GET',
    path: '/openapi.json',
    operationId: 'getOpenApiDocument',
    tag: 'System',
    summary: 'Get this OpenAPI document',
    description: 'The OpenAPI 3.1 description of the API (this document).',
    access: 'adminInProduction',
    rateLimit: ApiName.API_DOCS,
    database: false,
    responses: { 200: { description: 'The OpenAPI document.', result: null, raw: true } },
    errors: { 401: [K.UNAUTHORIZED, K.INVALID_CREDENTIALS], 403: [K.FORBIDDEN] },
  },
  {
    method: 'GET',
    path: '/docs',
    operationId: 'getApiDocsPage',
    tag: 'System',
    summary: 'Browse this documentation',
    description: 'This page: Swagger UI showing the OpenAPI document. Open it in the browser.',
    access: 'adminInProduction',
    rateLimit: ApiName.API_DOCS,
    database: false,
    responses: { 200: { description: 'The Swagger UI page.', result: null, binary: 'text/html' } },
    errors: { 401: [K.UNAUTHORIZED, K.INVALID_CREDENTIALS], 403: [K.FORBIDDEN] },
  },
];
