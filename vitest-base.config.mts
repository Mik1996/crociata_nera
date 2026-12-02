import { defineConfig } from 'vitest/config';

/**
 * Vitest settings of the frontend tests (`ng test`, read through `runnerConfig` in `angular.json`);
 * the rest comes from the Angular builder.
 */
export default defineConfig({
  test: {
    // The suite runs its files in parallel: on a busy machine (or a small CI runner) the pages that
    // render the demo data of the three clans go past the default 5 s.
    testTimeout: 10_000,
  },
});
