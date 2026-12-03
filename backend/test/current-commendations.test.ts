import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET as current } from '@/app/api/v1/commendations/current/route';
import { CommendationAwardModel } from '@/modules/commendations/commendation-award.model';
import { RaidSeasonModel } from '@/modules/raids/raid.model';
import { WarModel } from '@/modules/wars/war.model';
import { upsertWarSnapshot } from '@/modules/wars/wars.service';
import { cocWarSchema } from '@/modules/wars/wars.schemas';
import { currentCommendations } from '@/modules/commendations/current-commendations.service';
import { call, cocWar, memberToken } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const ROSSA = '#2JU8RPR2G';
const NOW = new Date('2026-11-20T12:00:00Z');

const award = (periodKey: string, playerTag: string, type: string, tier: string | null) => ({
  periodKey,
  playerTag,
  playerName: playerTag,
  commendationId: `${type}-${tier}`,
  type,
  tier,
  awardedAt: NOW,
});

describe('GET /commendations/current', () => {
  it('gives the commendations of the current periods of every clan of the alliance', async () => {
    // A war of Crociata Rossa ended this month, one of Crociata Nera last month.
    await upsertWarSnapshot(cocWarSchema.parse(cocWar({ state: 'warEnded', preparationStartTime: '20261110T100000.000Z', startTime: '20261111T100000.000Z', endTime: '20261112T100000.000Z', clan: { ...cocWar().clan, tag: ROSSA } })));
    await upsertWarSnapshot(cocWarSchema.parse(cocWar({ state: 'warEnded', preparationStartTime: '20261020T100000.000Z', startTime: '20261021T100000.000Z', endTime: '20261022T100000.000Z' })));
    const [rossaWar, neraWar] = await Promise.all([
      WarModel.findOne({ clanTag: ROSSA }).lean(),
      WarModel.findOne({ clanTag: '#2J8JVVCLC' }).lean(),
    ]);
    await RaidSeasonModel.create({
      clanTag: ROSSA, startTime: new Date('2026-11-13T07:00:00Z'), endTime: new Date('2026-11-16T07:00:00Z'),
      state: 'ended', hasMembers: true, lastSyncedAt: NOW, season: {},
    });
    await CommendationAwardModel.insertMany([
      award('month:2026-10', '#NERA1', 'champion', 'gold'),
      award(`month:2026-10@${ROSSA}`, '#ROSSA1', 'champion', 'silver'),
      award(`war:${rossaWar!.warKey}@${ROSSA}`, '#ROSSA1', 'chiefHunter', null),
      award(`war:${neraWar!.warKey}`, '#NERA1', 'perfectWar', null),
      award(`raid:2026-11-13T07:00:00.000Z@${ROSSA}`, '#ROSSA2', 'capitalRaider', 'bronze'),
      // Older periods: not held now.
      award('month:2026-09', '#OLD1', 'champion', 'gold'),
      award(`raid:2026-11-06T07:00:00.000Z@${ROSSA}`, '#OLD2', 'capitalRaider', 'gold'),
    ]);

    const result = await currentCommendations(NOW);
    expect(result.month).toBe('2026-10');
    expect(result.raidWeekend).toEqual({ startTime: '2026-11-13T07:00:00.000Z', endTime: '2026-11-16T07:00:00.000Z' });
    const byTag = new Map(result.players.map((p) => [p.tag, p]));
    expect([...byTag.keys()].sort()).toEqual(['#NERA1', '#ROSSA1', '#ROSSA2']);
    expect(byTag.get('#ROSSA1')!.items).toEqual(
      expect.arrayContaining([{ type: 'champion', tier: 'silver' }, { type: 'chiefHunter', tier: null }]),
    );
    expect(byTag.get('#ROSSA1')!.warEnds).toEqual({ chiefHunter: '2026-11-12T10:00:00.000Z' });
    expect(byTag.get('#NERA1')!.warEnds).toEqual({ perfectWar: '2026-10-22T10:00:00.000Z' });
    expect(byTag.get('#ROSSA2')!.items).toEqual([{ type: 'capitalRaider', tier: 'bronze' }]);
  });

  it('is for the members of the clans', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    const res = await call(current, { token: await memberToken('reader'), path: '/api/v1/commendations/current' });
    expect(res.status).toBe(200);
    expect(res.body.result).toMatchObject({ month: '2026-10', players: [], raidWeekend: null, legendSeason: null });
    expect((await call(current, { token: '', path: '/api/v1/commendations/current' })).status).toBe(401);
  });
});
