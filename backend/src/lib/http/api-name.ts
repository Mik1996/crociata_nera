/** Logical API names, used for per-route rate limits (as in continental-be). */
export enum ApiName {
  SIGN_UP = 'sign-up',
  SIGN_IN = 'sign-in',
  REFRESH = 'refresh',
  SIGN_OUT = 'sign-out',
  ME = 'me',
  PROFILE_UPDATE = 'profile-update',
  PLAYER_LINK = 'player-link',
  CHANGE_PASSWORD = 'change-password',
  FORGOT_PASSWORD = 'forgot-password',
  RESET_PASSWORD = 'reset-password',
  VERIFY_EMAIL = 'verify-email',
  RESEND_VERIFICATION = 'resend-verification',
  WARS_READ = 'wars-read',
  TABLES_READ = 'tables-read',
  COC_READ = 'coc-read',
  WELCOME = 'welcome',
  CLAN_RECORDS = 'clan-records',
  ADMIN = 'admin',
  BASES_READ = 'bases-read',
  BASES_WRITE = 'bases-write',
  BASE_PROPOSALS = 'base-proposals',
  BASE_IMAGES = 'base-images',
  CLANS_ADMIN = 'clans-admin',
  CLAN_IMAGES = 'clan-images',
  CLANS_READ = 'clans-read',
  SITE_READ = 'site-read',
  SITE_ADMIN = 'site-admin',
  API_DOCS = 'api-docs',
  HEALTH = 'health',
  CSP_REPORTS = 'csp-reports',
  CRON_WAR_SYNC = 'cron-war-sync',
  TELEGRAM_WEBHOOK = 'telegram-webhook',
}

export interface RateLimit {
  /** Maximum requests per window and client IP. */
  limit: number;
  windowMs: number;
}

const MINUTE = 60_000;

export const RATE_LIMITS: Record<ApiName, RateLimit> = {
  [ApiName.SIGN_UP]: { limit: 5, windowMs: 15 * MINUTE },
  [ApiName.SIGN_IN]: { limit: 10, windowMs: 15 * MINUTE },
  // Every page load refreshes, and many players share an IP (home network, mobile carrier NAT).
  [ApiName.REFRESH]: { limit: 300, windowMs: 15 * MINUTE },
  [ApiName.SIGN_OUT]: { limit: 30, windowMs: 15 * MINUTE },
  [ApiName.ME]: { limit: 120, windowMs: MINUTE },
  [ApiName.PROFILE_UPDATE]: { limit: 20, windowMs: 15 * MINUTE },
  // Each attempt calls the Clash of Clans API: few tries, so tokens cannot be guessed.
  [ApiName.PLAYER_LINK]: { limit: 10, windowMs: 15 * MINUTE },
  [ApiName.CHANGE_PASSWORD]: { limit: 5, windowMs: 15 * MINUTE },
  [ApiName.FORGOT_PASSWORD]: { limit: 5, windowMs: 15 * MINUTE },
  [ApiName.RESET_PASSWORD]: { limit: 10, windowMs: 15 * MINUTE },
  [ApiName.VERIFY_EMAIL]: { limit: 20, windowMs: 15 * MINUTE },
  [ApiName.RESEND_VERIFICATION]: { limit: 3, windowMs: 15 * MINUTE },
  [ApiName.WARS_READ]: { limit: 120, windowMs: MINUTE },
  // Tables filtered, sorted and paged by the backend: a request at every page, sort and filter
  // change (text filters after a pause), several tables per page.
  [ApiName.TABLES_READ]: { limit: 300, windowMs: MINUTE },
  // Clash of Clans data read through the backend (kept in memory for a while: few API calls).
  [ApiName.COC_READ]: { limit: 120, windowMs: MINUTE },
  // Public (welcome page, "Join us" and the badge in the header).
  [ApiName.WELCOME]: { limit: 60, windowMs: MINUTE },
  // Public (welcome page).
  [ApiName.CLAN_RECORDS]: { limit: 60, windowMs: MINUTE },
  [ApiName.ADMIN]: { limit: 120, windowMs: MINUTE },
  [ApiName.BASES_READ]: { limit: 120, windowMs: MINUTE },
  // Administrators only; each request may carry an image of up to 10 MB (shrunk in the browser
  // first). Generous: filling the arsenal means adding many bases in one sitting.
  [ApiName.BASES_WRITE]: { limit: 300, windowMs: 15 * MINUTE },
  // Members proposing bases (or correcting a rejected one): each request may carry an image of up
  // to 10 MB, so far fewer than the administrators.
  [ApiName.BASE_PROPOSALS]: { limit: 30, windowMs: 15 * MINUTE },
  // A page of the arsenal loads one thumbnail per base (cached by the browser afterwards).
  [ApiName.BASE_IMAGES]: { limit: 600, windowMs: MINUTE },
  // Administrators managing the clans: a new clan sends up to six pictures of up to 10 MB in a row.
  [ApiName.CLANS_ADMIN]: { limit: 120, windowMs: 15 * MINUTE },
  // Every page shows crests and mascots (cached by the browser forever afterwards).
  [ApiName.CLAN_IMAGES]: { limit: 600, windowMs: MINUTE },
  // Public: the clans of the alliance, read once by every visit (then kept by the browser).
  [ApiName.CLANS_READ]: { limit: 120, windowMs: MINUTE },
  // Public: the identity of the site and its manifest, read once by every visit.
  [ApiName.SITE_READ]: { limit: 120, windowMs: MINUTE },
  // Administrators changing the identity of the site: a few names and two pictures of up to 10 MB.
  [ApiName.SITE_ADMIN]: { limit: 60, windowMs: 15 * MINUTE },
  // The OpenAPI document and its viewer (Swagger UI). In production a password is checked:
  // few tries, as for the sign-in (a page view makes 2 requests).
  [ApiName.API_DOCS]: { limit: 30, windowMs: 15 * MINUTE },
  // Public, polled by uptime monitors (several may share an IP).
  [ApiName.HEALTH]: { limit: 120, windowMs: MINUTE },
  // Public, sent by the browsers on their own: a page breaking the policy reports every violation
  // (Chromium batches them). Repeats are only counted, so a flood costs a few log lines at most.
  [ApiName.CSP_REPORTS]: { limit: 120, windowMs: MINUTE },
  // The external scheduler runs the sync every few minutes; a low limit also caps guesses of
  // CRON_SECRET and runs triggered by whoever learned it.
  [ApiName.CRON_WAR_SYNC]: { limit: 10, windowMs: 15 * MINUTE },
  // Updates of the bot, sent by Telegram's servers (few IPs): rare, but bursts are possible.
  [ApiName.TELEGRAM_WEBHOOK]: { limit: 600, windowMs: MINUTE },
};
