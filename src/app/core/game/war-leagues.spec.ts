import { cwlOutcome, WAR_LEAGUES, warLeagueLabel, warLeagueStep } from './war-leagues';

describe('war leagues', () => {
  it('lists the leagues with the ids of the API, lowest first', () => {
    expect(WAR_LEAGUES).toHaveLength(22);
    expect(WAR_LEAGUES[0]).toEqual({ id: 48000001, name: 'Bronze League III' });
    expect(WAR_LEAGUES.find((l) => l.id === 48000015)!.name).toBe('Master League I');
    expect(WAR_LEAGUES.find((l) => l.id === 48000016)!.name).toBe('Champion League III');
    expect(WAR_LEAGUES.at(-1)).toEqual({ id: 48000022, name: 'Legend League' });
  });

  it('tells promotions, demotions and confirmations', () => {
    const master1 = { id: 48000015, name: 'Master League I' };
    const champion3 = { id: 48000016, name: 'Champion League III' };
    expect(cwlOutcome(master1, champion3)).toBe('promoted');
    expect(cwlOutcome(champion3, master1)).toBe('demoted');
    expect(cwlOutcome(master1, master1)).toBe('stayed');
    expect(cwlOutcome(null, master1)).toBeNull();
    expect(cwlOutcome(master1, undefined)).toBeNull();
  });

  it('moves between leagues within the known ones', () => {
    expect(warLeagueStep({ id: 48000015, name: 'Master League I' }, 1).name).toBe('Champion League III');
    expect(warLeagueStep({ id: 48000001, name: 'Bronze League III' }, -1).name).toBe('Bronze League III');
  });

  it('gives the translation key and division of a league name', () => {
    expect(warLeagueLabel('Master League I')).toEqual({ key: 'cwl.league.tier.master', division: 'I' });
    expect(warLeagueLabel('Crystal League III')).toEqual({ key: 'cwl.league.tier.crystal', division: 'III' });
    expect(warLeagueLabel('Legend League')).toEqual({ key: 'cwl.league.tier.legend', division: '' });
    expect(warLeagueLabel('Unranked')).toBeNull();
    expect(warLeagueLabel(undefined)).toBeNull();
  });
});
