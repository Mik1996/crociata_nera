/**
 * Next.js calls `register` once when the server starts. It starts the war sync scheduler and
 * runs the data migrations (Node.js runtime only; not during `next build`).
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { startWarSyncScheduler } = await import('./lib/scheduler/war-sync-scheduler');
  try {
    startWarSyncScheduler();
  } catch (error) {
    // Invalid configuration: the API keeps working, the error is reported on the first request.
    console.error('[war-sync] not started:', (error as Error).message);
  }

  const { startTelegram } = await import('./modules/telegram/telegram-updates');
  try {
    startTelegram();
  } catch (error) {
    console.error('[telegram] not started:', (error as Error).message);
  }

  // The clans of the alliance, registered from the clans followed before the registry (no-op once
  // done). Route handlers and the scheduler read it on their first use too.
  const { ensureClanRegistry } = await import('./lib/coc/alliance-clans');
  void ensureClanRegistry();

  // Data migrations of the saved documents (no-op once done).
  const { connectToDatabase } = await import('./lib/db/mongoose');
  const { migrateLinkedPlayers } = await import('./modules/auth/user.model');
  const { migrateCwlSeasonIndex, migrateKnownSeasonLeagues } = await import('./modules/cwl/cwl.model');
  const { migrateBaseStatus } = await import('./modules/bases/defense-base.model');
  const { migrateSecondaryClanJoins } = await import('./modules/commendations/player.model');
  const { migrateCwlExclusionIndex } = await import('./modules/cwl/cwl-exclusion.model');
  const { migrateSingleCommendations } = await import('./modules/commendations/commendation-sync.service');
  const { migrateSiteIdentity } = await import('./modules/site/site.service');
  const { migrateLineupIntoRules } = await import('./modules/cwl/cwl-selection-rules.service');
  connectToDatabase()
    .then(migrateLinkedPlayers)
    .catch((error: unknown) => console.error('[migrations] linked players:', (error as Error).message));
  connectToDatabase()
    .then(migrateCwlSeasonIndex)
    .then(migrateKnownSeasonLeagues)
    .catch((error: unknown) => console.error('[migrations] CWL season index and leagues:', (error as Error).message));
  connectToDatabase()
    .then(migrateBaseStatus)
    .catch((error: unknown) => console.error('[migrations] defense base status:', (error as Error).message));
  connectToDatabase()
    .then(migrateSecondaryClanJoins)
    .catch((error: unknown) => console.error('[migrations] secondary clan joins:', (error as Error).message));
  connectToDatabase()
    .then(migrateCwlExclusionIndex)
    .catch((error: unknown) => console.error('[migrations] CWL exclusion index:', (error as Error).message));
  connectToDatabase()
    .then(migrateSingleCommendations)
    .catch((error: unknown) => console.error('[migrations] one-off commendations:', (error as Error).message));
  connectToDatabase()
    .then(migrateLineupIntoRules)
    .catch((error: unknown) => console.error('[migrations] CWL line-up into the rules:', (error as Error).message));
  // After the registry: the site is named after its main clan.
  connectToDatabase()
    .then(ensureClanRegistry)
    .then(migrateSiteIdentity)
    .catch((error: unknown) => console.error('[migrations] site identity:', (error as Error).message));
}
