import mongoose from 'mongoose';
import { afterAll, beforeEach, inject } from 'vitest';
import { reloadClanRegistry } from '@/lib/coc/alliance-clans';
import { resetLiveCache } from '@/lib/coc/live-cache';
import { resetEnvCache } from '@/lib/config/env';
import { connectToDatabase } from '@/lib/db/mongoose';
import { resetRateLimits } from '@/lib/http/rate-limit';
import { resetClanAccessCache } from '@/modules/access/clan-access.service';
import { forgetSiteIdentity } from '@/modules/site/site.service';
import { TEST_CLANS } from './clans';
import { ClanModel } from '@/modules/clans/clan.model';

process.env.DATABASE_URL = inject('databaseUrl');
process.env.JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
process.env.FRONTEND_URL = 'http://localhost:4200';
process.env.CLAN_TAG = '#2J8JVVCLC';
process.env.COC_API_TOKEN = 'test-coc-token';
process.env.COC_API_BASE_URL = 'https://coc.test/v1';
// Real bcrypt hashes, but cheap: each one blocks the event loop.
process.env.PASSWORD_HASH_COST = '4';
resetEnvCache();

beforeEach(async () => {
  resetRateLimits();
  resetClanAccessCache();
  resetLiveCache();
  forgetSiteIdentity();
  await connectToDatabase();
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).syncIndexes()));
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
  // The clans of the alliance of Crociata Nera's site: Nera (main, legacy), Rossa, d'Oro.
  await ClanModel.create(TEST_CLANS);
  await reloadClanRegistry();
});

afterAll(async () => {
  await mongoose.disconnect();
  (globalThis as { __mongoose?: { promise: unknown } }).__mongoose!.promise = null;
});
