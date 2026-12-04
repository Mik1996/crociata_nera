import type { Page } from '@playwright/test';
import { expect, test } from '../../support/fixtures';
import { t } from '../../support/i18n';
import { Shell, SignInPage } from '../../support/pages';

/** Pages with the clans' data (clanGuard). */
const CLAN_PAGES = [
  '/dashboard',
  '/current-war',
  '/cwl',
  '/raids',
  '/wars',
  '/players',
  '/bases',
  '/statistics',
  // Read-only for members; closing and exclusions are for the leader of Crociata Nera.
  '/cwl-selection',
];
const ADMIN_PAGES = [
  '/admin',
  '/admin/users',
  '/admin/clans',
  '/admin/site',
  '/admin/bases',
  '/admin/announcements',
  '/admin/telegram',
];

/** Who opens the pages: signed out, or signed in with the given kind of account. */
type Visitor = 'signed-out' | 'outside' | 'member' | 'allied' | 'leader' | 'admin';

/** Where each visitor lands, page by page: `[path, landing, tags]`. */
const LANDINGS: Record<Visitor, (readonly [path: string, landing: string, tags: string])[]> = {
  // Sent to the welcome page, which keeps the page asked for; public pages stay open.
  'signed-out': [
    ...[...CLAN_PAGES, '/profile', ...ADMIN_PAGES].map(
      (path) => [path, `/?returnUrl=${encodeURIComponent(path)}`, '@cross @P0'] as const,
    ),
    ...['/', '/join', '/settings', '/sign-in', '/sign-up', '/forgot-password'].map(
      (path) => [path, path, '@cross @P0'] as const,
    ),
  ],
  // Outside the clans: only their profile.
  outside: [
    ...CLAN_PAGES.map((path) => [path, '/profile', '@P0'] as const),
    ...ADMIN_PAGES.map((path) => [path, '/', '@P0'] as const),
  ],
  // Clan members: the clans' pages (the CWL line-up read-only), not the administration.
  member: [
    ...CLAN_PAGES.map((path) => [path, path, '@P0'] as const),
    ...ADMIN_PAGES.map((path) => [path, '/', '@P0'] as const),
  ],
  // Members of an allied clan: the same access as the main clan's.
  allied: [
    ['/players', '/players', '@P1'],
    ['/cwl-selection', '/cwl-selection', '@P1'],
  ],
  leader: [
    ['/cwl-selection', '/cwl-selection', '@P0'],
    ...ADMIN_PAGES.map((path) => [path, '/', '@P0'] as const),
  ],
  // Administrators: everything, without a game account. The old page of the publications leads
  // to the page that took each tab's place.
  admin: [
    ...[...CLAN_PAGES, ...ADMIN_PAGES, '/profile'].map((path) => [path, path, '@P0'] as const),
    ['/admin/publishing', '/admin/bases', '@P1'],
    ['/admin/publishing?tab=channels', '/admin/telegram', '@P1'],
    [
      '/admin/publishing?tab=announcements&view=settings',
      '/admin/announcements?view=settings',
      '@P1',
    ],
  ],
};

/**
 * Opens `path` and checks where the router settles: `landing` is a path (any query string, e.g. a
 * default filter, is accepted) or a path with a query (matched exactly).
 */
async function expectLanding(page: Page, path: string, landing: string): Promise<void> {
  await page.goto(path);
  await expect(page).toHaveURL(
    (url) => (landing.includes('?') ? url.pathname + url.search : url.pathname) === landing,
  );
}

test.describe('Page access by kind of visitor', () => {
  // One page per test: a test going through every page took over a minute and timed out on a busy
  // machine; one by one they run in parallel and a failure names the page.
  for (const [visitor, landings] of Object.entries(LANDINGS) as [
    Visitor,
    typeof LANDINGS.admin,
  ][]) {
    test.describe(visitor, () => {
      for (const [path, landing, tags] of landings) {
        test(`${path} → ${landing} ${tags}`, async ({ page, users, signIn }) => {
          if (visitor !== 'signed-out') {
            await signIn(
              await users.create(visitor === 'admin' ? { admin: true } : { access: visitor }),
            );
          }
          await expectLanding(page, path, landing);
        });
      }
    });
  }

  test('the profile tells outsiders why the clans’ pages are closed @P0', async ({
    page,
    users,
    signIn,
  }) => {
    await signIn(await users.create({ access: 'outside' }));
    await page.goto('/profile');
    await expect(page.getByRole('heading', { name: t('profile.access.title') })).toBeVisible();
    await expect(page.getByText(t('profile.player.notInClan'))).toBeVisible();
  });

  test('the navigation offers members the CWL line-up too @P0', async ({ page, users, signIn }) => {
    await signIn(await users.create({ access: 'member' }));
    await page.goto('/dashboard');
    const nav = new Shell(page).nav();
    await expect(nav.getByRole('link', { name: t('nav.players') })).toBeVisible();
    await expect(nav.getByRole('link', { name: t('nav.cwlSelection') })).toBeVisible();
  });

  test('signed-in users do not see the sign-in and sign-up pages @P2', async ({
    page,
    users,
    signIn,
  }) => {
    const user = await users.create();
    await signIn(user);
    await expectLanding(page, '/sign-in', '/');
    await expectLanding(page, '/sign-up', '/');
  });

  test('an unknown page shows "not found" to signed-in users @P2', async ({
    page,
    users,
    signIn,
  }) => {
    const member = await users.create({ access: 'member' });
    await signIn(member);
    await page.goto('/no-such-page-here');
    await expect(page.getByRole('heading', { name: t('notFound.title') })).toBeVisible();
  });
});

test.describe('Return address after sign-in', () => {
  for (const target of [
    '//evil.example/phish',
    'https://evil.example/',
    '/\\evil.example',
    'javascript:alert(1)',
  ]) {
    test(`never leaves the site: ${target} @P0`, async ({ page, users }) => {
      const user = await users.create();
      const signIn = new SignInPage(page);
      await signIn.goto(target);
      await signIn.signIn(user.username, user.password);
      await expect(new Shell(page).accountButton(user.username)).toBeVisible();
      // Lands on the home page of this site, wherever the parameter pointed.
      await expect(page).toHaveURL((url) => url.href === new URL('/', page.url()).href);
    });
  }
});
