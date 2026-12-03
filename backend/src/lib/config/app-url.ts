import { env } from './env';

/** Public base URL of the site (`APP_URL`, else the first `FRONTEND_URL`): links in emails and announcements. */
export function appUrl(): string {
  const config = env();
  return config.APP_URL ?? config.FRONTEND_URL[0] ?? 'http://localhost:4200';
}
