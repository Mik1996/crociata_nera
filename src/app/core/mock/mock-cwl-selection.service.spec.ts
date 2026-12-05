import { ClanMember } from '../models';
import { DEFAULT_CWL_RULES } from '../utils/cwl-selection-rules';
import { mockSelection } from './mock-cwl-selection.service';

const member = (i: number): ClanMember => ({
  tag: `#M${i}`,
  name: `Member ${i}`,
  role: i === 0 ? 'leader' : 'member',
  townHall: 19 - (i % 4),
  expLevel: 200,
  trophies: 5000,
  donations: 0,
  donationsReceived: 0,
});

describe('mockSelection', () => {
  it('follows the rules of the backend: eligible first, 15 starters and 3 reserves', () => {
    const selection = mockSelection(
      Array.from({ length: 40 }, (_, i) => member(i)),
      new Date('2026-11-14T00:00:00Z'),
    );
    const players = selection.players;
    expect(selection.rules.eligibility.townHalls).toEqual([18, 19]);
    expect(selection.cwlSeason).toBe('2026-10');
    // Who was not in the last CWL can earn its 25 points in the regular wars.
    expect(players.filter((p) => !p.cwl).every((p) => p.war.maxPoints === 65)).toBe(true);
    expect(players.filter((p) => p.cwl).every((p) => p.war.maxPoints === 40)).toBe(true);
    expect(players.filter((p) => p.status === 'starter')).toHaveLength(15);
    expect(players.filter((p) => p.status === 'reserve')).toHaveLength(3);
    const firstIneligible = players.findIndex((p) => !p.eligible);
    expect(players.slice(firstIneligible).every((p) => !p.eligible)).toBe(true);
    expect(players.filter((p) => !p.eligible).every((p) => p.townHallLevel! < 18)).toBe(true);
    expect(players.filter((p) => !p.eligible).every((p) => p.ineligibleReason === 'townHall')).toBe(
      true,
    );
  });

  it('takes as many starters and reserves as the rules say', () => {
    const members = Array.from({ length: 50 }, (_, i) => ({ ...member(i), townHall: 19 }));
    const count = (starters: 15 | 30, reserves: number) => {
      const rules = { ...DEFAULT_CWL_RULES, lineup: { starters, reserves } };
      const selection = mockSelection(members, new Date('2026-11-14T00:00:00Z'), new Map(), rules);
      expect(selection).toMatchObject({ starters, reserves });
      return (['starter', 'reserve'] as const).map(
        (status) => selection.players.filter((p) => p.status === status).length,
      );
    };
    expect(count(30, 5)).toEqual([30, 5]);
    expect(count(15, 0)).toEqual([15, 0]);
    expect(count(30, 20)).toEqual([30, 20]);
  });

  it('marks the excluded players, who keep their place and take no slot', () => {
    const members = Array.from({ length: 40 }, (_, i) => member(i));
    const now = new Date('2026-11-14T00:00:00Z');
    const first = mockSelection(members, now).players[0];
    const exclusion = {
      reason: 'Away',
      untilRevoked: false,
      excludedBy: 'demo',
      excludedAt: now.toISOString(),
    };
    const players = mockSelection(members, now, new Map([[first.tag, exclusion]])).players;
    expect(players[0]).toMatchObject({
      tag: first.tag,
      status: 'excluded',
      eligible: false,
      exclusion,
    });
    expect(players.filter((p) => p.status === 'starter')).toHaveLength(15);
  });

  it('ranks with the rules given: town halls, points and eligibility', () => {
    const members = Array.from({ length: 40 }, (_, i) => member(i));
    const now = new Date('2026-11-14T00:00:00Z');
    const rules = {
      ...DEFAULT_CWL_RULES,
      eligibility: { ...DEFAULT_CWL_RULES.eligibility, townHalls: [16, 17, 18, 19] },
    };
    const selection = mockSelection(members, now, new Map(), rules);
    expect(selection.players.every((p) => p.eligible)).toBe(true);
    expect(
      selection.players
        .filter((p) => p.townHallLevel === 19)
        .every((p) => p.breakdown.townHall === 10),
    ).toBe(true);
    const single = mockSelection(members, now, new Map(), {
      ...rules,
      eligibility: { ...rules.eligibility, townHalls: [19] },
    });
    expect(single.players.every((p) => p.breakdown.townHall === 0)).toBe(true);
  });
});
