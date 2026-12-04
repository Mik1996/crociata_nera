import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../support/fixtures';
import { t } from '../../support/i18n';
import { stack } from '../../support/stack';
import type { TestUser } from '../../support/users';

/**
 * The row of `user` in the administration table, found with the table's own user filter. Waits for
 * the filtered page: the first, unfiltered page may list the user too, and acting on it while the
 * filtered page is on its way is a different scenario (see OBS-01 in e2e/STRATEGY.md).
 */
async function userRow(page: Page, user: TestUser): Promise<Locator> {
  await page.goto('/admin/users');
  const table = page.getByRole('table', { name: new RegExp(t('admin.users')) });
  await table.getByRole('button', { name: t('table.showFilters') }).click();
  const filtered = page.waitForResponse(
    (r) =>
      r.url().includes('/api/v1/admin/users?') &&
      new URL(r.url()).searchParams.get('user') === user.username,
  );
  await table
    .getByRole('searchbox', { name: t('table.filterBy', { name: t('admin.columns.user') }) })
    .fill(user.username);
  expect((await filtered).status()).toBe(200);
  const rows = table.getByRole('rowgroup').nth(1).getByRole('row');
  await expect(rows).toHaveCount(1);
  const row = rows.filter({ hasText: user.username });
  await expect(row).toHaveCount(1);
  return row;
}

/** Opens the menu of a user's row and returns its entry named `label`. */
async function menuEntry(
  page: Page,
  row: Locator,
  user: TestUser,
  label: string,
): Promise<Locator> {
  await row
    .getByRole('button', { name: t('admin.actions.menuOf', { name: user.username }) })
    .click();
  return page.getByRole('menuitem', { name: label, exact: true });
}

/** Gives or takes away the administrator role from the row's menu, confirming it. */
async function changeRole(page: Page, row: Locator, user: TestUser, admin: boolean): Promise<void> {
  await (
    await menuEntry(page, row, user, t(admin ? 'admin.actions.grant' : 'admin.actions.revoke'))
  ).click();
  const key = admin ? 'admin.roleDialog.grant' : 'admin.roleDialog.revoke';
  const dialog = page.getByRole('dialog', { name: t(`${key}.title`, { name: user.username }) });
  await dialog.getByRole('button', { name: t(`${key}.confirm`), exact: true }).click();
  await expect(dialog).toBeHidden();
}

test.describe('Administration of users', () => {
  test('an administrator grants and removes the ADMIN role; it applies at once @P1', async ({
    page,
    users,
    signIn,
  }) => {
    const admin = await users.create({ admin: true });
    const target = await users.create({ access: 'member' });
    await signIn(admin);

    const row = await userRow(page, target);
    const role = row.getByRole('cell').filter({ hasText: t('admin.role.member') });
    await expect(role).toHaveCount(1);
    await changeRole(page, row, target, true);
    await expect(row.getByRole('cell', { name: t('admin.role.admin'), exact: true })).toBeVisible();
    // Saved, and the target's sessions are closed so the new role takes effect.
    await expect
      .poll(
        async () =>
          (await stack.find<{ roles: string[] }>('Users', { _id: target.id }, { roles: 1 }))[0]!
            .roles,
      )
      .toContain('ADMIN');
    expect((await target.api.refresh()).status).toBe(401);
    expect(
      (await target.api.signIn(target.username, target.password)).body.result!.user.roles,
    ).toContain('ADMIN');
    expect((await target.api.get('/admin/users')).status).toBe(200);

    await changeRole(page, row, target, false);
    await expect.poll(async () => (await target.api.get('/admin/users')).status).toBe(403);
  });

  test('an administrator links a game account to a user, without the game token @P1', async ({
    page,
    users,
    signIn,
  }) => {
    const admin = await users.create({ admin: true });
    const target = await users.create();
    const account = await users.reserveAccount('member');
    await signIn(admin);

    const row = await userRow(page, target);
    await (await menuEntry(page, row, target, t('admin.actions.link'))).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox').fill(account.tag);
    await dialog.getByRole('textbox').press('Enter');
    await dialog.getByRole('button', { name: t('admin.actions.link'), exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(row).toContainText(account.tag);
    // The "Game accounts" column shows the in-game name, to recognise who signed up.
    if (account.name) await expect(row).toContainText(account.name);

    const me = await target.api.me();
    expect(me.players).toEqual([{ tag: account.tag, verified: true }]);
    expect(me.clanAccess).toBe(true);
  });

  test('deleting a user needs their name typed again, and signs them out everywhere @P1', async ({
    page,
    users,
    signIn,
    api,
  }) => {
    const admin = await users.create({ admin: true });
    const target = await users.create({ access: 'member' });
    await signIn(admin);

    const row = await userRow(page, target);
    await (await menuEntry(page, row, target, t('admin.actions.delete'))).click();
    const dialog = page.getByRole('dialog', { name: t('admin.deleteDialog.title') });
    const confirm = dialog.getByRole('button', { name: t('admin.actions.delete'), exact: true });
    await dialog
      .getByLabel(t('admin.deleteDialog.label', { name: target.username }))
      .fill(`${target.username}x`);
    await expect(confirm).toBeDisabled();
    await dialog
      .getByLabel(t('admin.deleteDialog.label', { name: target.username }))
      .fill(target.username);
    await confirm.click();
    await expect(dialog).toBeHidden();
    await expect(row).toHaveCount(0);

    expect(await stack.find('Users', { _id: target.id })).toEqual([]);
    expect(await stack.find('Sessions', { userId: target.id })).toEqual([]);
    expect(
      (await api.post('/auth/sign-in', { identifier: target.username, password: target.password }))
        .status,
    ).toBe(401);
  });

  test('the menu of each row is announced with the user’s name @P2', async ({
    page,
    users,
    signIn,
  }) => {
    const admin = await users.create({ admin: true });
    const target = await users.create();
    await signIn(admin);
    const row = await userRow(page, target);
    await expect(
      row.getByRole('button', { name: t('admin.actions.menuOf', { name: target.username }) }),
    ).toBeVisible();
  });

  test('the administrator’s own row cannot be demoted or deleted from the page @P2', async ({
    page,
    users,
    signIn,
  }) => {
    const admin = await users.create({ admin: true });
    await signIn(admin);
    const row = await userRow(page, admin);
    await expect(await menuEntry(page, row, admin, t('admin.actions.revokeOwn'))).toBeDisabled();
    await expect(
      page.getByRole('menuitem', { name: t('admin.actions.deleteOwn'), exact: true }),
    ).toBeDisabled();
  });
});
