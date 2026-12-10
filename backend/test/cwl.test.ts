import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET as getSeason } from '@/app/api/v1/cwl/seasons/[season]/route';
import { GET as listSeasons } from '@/app/api/v1/cwl/seasons/route';
import { CwlSeasonModel, migrateKnownSeasonLeagues } from '@/modules/cwl/cwl.model';
import { syncCwl } from '@/modules/cwl/cwl-sync.service';
import { mockCocApi } from './coc-mock';
import { call, memberToken } from './helpers';

afterEach(() => vi.unstubAllGlobals());

const NOW = new Date('2026-11-04T12:00:00Z');

const group = (rounds: string[][], state = 'inWar') => ({
  state,
  season: '2026-11',
  clans: [
    { tag: '#2J8JVVCLC', name: 'Crociata Nera', clanLevel: 18, members: [{ tag: '#A', name: 'A', townHallLevel: 17 }] },
    { tag: '#OPP1', name: 'Rivals', clanLevel: 15, members: [] },
  ],
  rounds: rounds.map((warTags) => ({ warTags })),
});

const leagueWar = (state: string) => ({
  state,
  teamSize: 15,
  clan: { tag: '#2J8JVVCLC', name: 'Crociata Nera', stars: 30, destructionPercentage: 80, members: [] },
  opponent: { tag: '#OPP1', name: 'Rivals', stars: 20, destructionPercentage: 60, members: [] },
});

async function token(): Promise<string> {
  return memberToken('leaguer');
}

describe('Clan War League sync', () => {
  it('does nothing outside the CWL days (404 from the API)', async () => {
    mockCocApi({});
    expect(await syncCwl(NOW)).toMatchObject({ state: 'notInWar', season: null, error: null });
    expect(await CwlSeasonModel.countDocuments()).toBe(0);
  });

  it('saves the group and its wars, reading ended wars only once', async () => {
    mockCocApi({
      '/currentwar/leaguegroup': { body: group([['#W1', '#W2'], ['#0']]) },
      '/wars/%23W1': { body: leagueWar('warEnded') },
      '/wars/%23W2': { body: leagueWar('inWar') },
    });

    expect(await syncCwl(NOW)).toMatchObject({ season: '2026-11', state: 'inWar', warsFetched: 2, error: null });
    // Second run: the ended war is not read again, the war in progress is.
    expect((await syncCwl(NOW)).warsFetched).toBe(1);

    const saved = await CwlSeasonModel.findOne({ season: '2026-11' });
    expect(saved!.wars.map((w) => [w.warTag, w.state])).toEqual([
      ['#W1', 'warEnded'],
      ['#W2', 'inWar'],
    ]);
    expect(saved!.clans).toHaveLength(2);
  });

  it('marks the season ended once every scheduled war has ended', async () => {
    mockCocApi({
      '/currentwar/leaguegroup': { body: group([['#W1'], ['#W2']]) },
      '/wars/%23W1': { body: leagueWar('warEnded') },
      '/wars/%23W2': { body: leagueWar('warEnded') },
    });
    expect((await syncCwl(NOW)).state).toBe('ended');
  });

  it('closes a saved season when the group disappears before the last wars were seen ended', async () => {
    mockCocApi({
      '/currentwar/leaguegroup': { body: group([['#W1'], ['#W2']]) },
      '/wars/%23W1': { body: leagueWar('warEnded') },
      '/wars/%23W2': { body: leagueWar('inWar') },
    });
    expect((await syncCwl(NOW)).state).toBe('inWar');

    // Last round ended and the clan started a regular war: the group is gone (404).
    mockCocApi({ '/wars/%23W2': { body: leagueWar('warEnded') } });
    expect(await syncCwl(NOW)).toMatchObject({ state: 'notInWar', warsFetched: 1, closed: ['2026-11'], error: null });

    const saved = await CwlSeasonModel.findOne({ season: '2026-11' });
    expect(saved!.state).toBe('ended');
    expect(saved!.wars.map((w) => w.state)).toEqual(['warEnded', 'warEnded']);

    // Nothing left to read afterwards.
    expect(await syncCwl(NOW)).toMatchObject({ warsFetched: 0, closed: [] });
  });

  it('keeps a saved season open while its wars are still in progress', async () => {
    mockCocApi({
      '/currentwar/leaguegroup': { body: group([['#W1']]) },
      '/wars/%23W1': { body: leagueWar('inWar') },
    });
    await syncCwl(NOW);
    mockCocApi({ '/wars/%23W1': { body: leagueWar('inWar') } });
    expect((await syncCwl(NOW)).closed).toEqual([]);
    expect((await CwlSeasonModel.findOne({ season: '2026-11' }))!.state).toBe('inWar');
  });

  it('closes a saved season with the wars saved so far when a war is no longer in the API', async () => {
    mockCocApi({
      '/currentwar/leaguegroup': { body: group([['#W1'], ['#W2']]) },
      '/wars/%23W1': { body: leagueWar('warEnded') },
      '/wars/%23W2': { body: leagueWar('inWar') },
    });
    await syncCwl(NOW);
    // Group gone, and the war still open answers 404.
    mockCocApi({});
    expect(await syncCwl(NOW)).toMatchObject({ closed: ['2026-11'], closedIncomplete: ['2026-11'], error: null });
    const saved = await CwlSeasonModel.findOne({ season: '2026-11' });
    expect(saved!.state).toBe('ended');
    expect(saved!.wars.map((w) => w.state)).toEqual(['warEnded', 'inWar']);
  });

  it('closes a season long over without reading the API, even with rounds never scheduled', async () => {
    mockCocApi({
      '/currentwar/leaguegroup': { body: group([['#W1'], ['#0']]) },
      '/wars/%23W1': { body: leagueWar('inWar') },
    });
    await syncCwl(NOW);
    const fetchMock = mockCocApi({ '/wars/%23W1': { body: leagueWar('inWar') } });

    // Still open a week after the end of November.
    expect((await syncCwl(new Date('2026-12-07T12:00:00Z'))).closed).toEqual([]);
    expect(await syncCwl(new Date('2026-12-08T00:00:00Z'))).toMatchObject({ closed: ['2026-11'], closedIncomplete: ['2026-11'] });
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('/clanwarleagues/wars/'))).toHaveLength(1);
    expect((await CwlSeasonModel.findOne({ season: '2026-11' }))!.state).toBe('ended');
  });

  it('records the league of the season from the clan profile while it is played, then keeps it', async () => {
    const master = { id: 48000015, name: 'Master League I' };
    mockCocApi({
      '/currentwar/leaguegroup': { body: group([['#W1'], ['#W2']]) },
      '/clans/%232J8JVVCLC': { body: { tag: '#2J8JVVCLC', name: 'Crociata Nera', warLeague: master } },
      '/wars/%23W1': { body: leagueWar('warEnded') },
      '/wars/%23W2': { body: leagueWar('inWar') },
    });
    await syncCwl(NOW);
    expect((await CwlSeasonModel.findOne({ season: '2026-11' }))!.toObject().league).toEqual(master);

    // The season ends and the clan is promoted at once: the league of the season stays.
    mockCocApi({
      '/currentwar/leaguegroup': { body: group([['#W1'], ['#W2']], 'ended') },
      '/clans/%232J8JVVCLC': { body: { tag: '#2J8JVVCLC', warLeague: { id: 48000016, name: 'Champion League III' } } },
      '/wars/%23W2': { body: leagueWar('warEnded') },
    });
    expect((await syncCwl(NOW)).state).toBe('ended');
    expect((await CwlSeasonModel.findOne({ season: '2026-11' }))!.toObject().league).toEqual(master);
  });

  it('saves the season without a league when the clan is unranked or its profile cannot be read', async () => {
    mockCocApi({
      '/currentwar/leaguegroup': { body: group([['#W1']]) },
      '/clans/%232J8JVVCLC': { body: { tag: '#2J8JVVCLC', warLeague: { id: 48000000, name: 'Unranked' } } },
      '/wars/%23W1': { body: leagueWar('inWar') },
    });
    await syncCwl(NOW);
    expect((await CwlSeasonModel.findOne({ season: '2026-11' }))!.league).toBeNull();

    vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockCocApi({
      '/currentwar/leaguegroup': { body: group([['#W1']]) },
      '/clans/%232J8JVVCLC': { status: 503, body: { reason: 'inMaintenance' } },
      '/wars/%23W1': { body: leagueWar('inWar') },
    });
    expect(await syncCwl(NOW)).toMatchObject({ state: 'inWar', error: null });
    expect((await CwlSeasonModel.findOne({ season: '2026-11' }))!.league).toBeNull();
  });

  it('writes the known leagues of seasons saved before, never over a recorded one', async () => {
    const champion = { id: 48000016, name: 'Champion League III' };
    await CwlSeasonModel.create([
      { clanTag: '#2JU8RPR2G', season: '2026-12', state: 'ended', lastSyncedAt: NOW },
      { clanTag: '#2JU8RPR2G', season: '2026-11', state: 'ended', lastSyncedAt: NOW },
      { clanTag: '#2J8JVVCLC', season: '2026-11', state: 'ended', lastSyncedAt: NOW },
      { clanTag: '#2J8JVVCLC', season: '2026-12', state: 'ended', lastSyncedAt: NOW },
    ]);
    await migrateKnownSeasonLeagues();
    await migrateKnownSeasonLeagues();
    const league = async (season: string) => (await CwlSeasonModel.findOne({ clanTag: '#2JU8RPR2G', season }))!.toObject().league;
    expect(await league('2026-12')).toEqual({ id: 48000013, name: 'Master League III' });
    expect(await league('2026-11')).toBeNull();
    const main = async (season: string) => (await CwlSeasonModel.findOne({ clanTag: '#2J8JVVCLC', season }))!.toObject().league;
    expect(await main('2026-11')).toEqual({ id: 48000015, name: 'Master League I' });
    expect(await main('2026-12')).toEqual({ id: 48000016, name: 'Champion League III' });

    await CwlSeasonModel.updateOne({ clanTag: '#2JU8RPR2G', season: '2026-12' }, { $set: { league: champion } });
    await migrateKnownSeasonLeagues();
    expect(await league('2026-12')).toEqual(champion);
  });

  it('exposes the saved seasons to signed-in users', async () => {
    mockCocApi({
      '/currentwar/leaguegroup': { body: group([['#W1']]) },
      '/wars/%23W1': { body: leagueWar('warEnded') },
    });
    await syncCwl(NOW);
    await CwlSeasonModel.create({ clanTag: '#2J8JVVCLC', season: '2026-10', state: 'ended', league: { id: 48000014, name: 'Master League II' }, lastSyncedAt: NOW });
    const auth = await token();

    const list = await call(listSeasons, { token: auth });
    expect(list.body.result).toEqual([
      expect.objectContaining({ season: '2026-11', state: 'ended', league: null }),
      expect.objectContaining({ season: '2026-10', league: { id: 48000014, name: 'Master League II' } }),
    ]);

    const detail = await call(getSeason, { token: auth, params: { season: '2026-11' } });
    expect(detail.body.result.wars).toEqual([expect.objectContaining({ warTag: '#W1', state: 'warEnded' })]);
    expect(detail.body.result.clans[0].name).toBe('Crociata Nera');
    expect(detail.body.result.league).toBeNull();
    const october = await call(getSeason, { token: auth, params: { season: '2026-10' } });
    expect(october.body.result.league).toEqual({ id: 48000014, name: 'Master League II' });

    const missing = await call(getSeason, { token: auth, params: { season: '2020-01' } });
    expect(missing.status).toBe(404);
    expect((await call(listSeasons)).status).toBe(401);
  });
});
