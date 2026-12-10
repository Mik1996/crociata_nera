import { PlayerProfile } from '../../../core/models';
import { villageProgress } from './player-progress';

const unit = (level: number, maxLevel: number) => ({
  name: `u${level}-${maxLevel}`,
  level,
  maxLevel,
  village: 'home' as const,
});

describe('villageProgress', () => {
  it('measures each group by levels reached out of the highest, and the whole village', () => {
    const profile = {
      heroes: [{ ...unit(50, 100), equipment: [] }],
      heroEquipment: [unit(18, 18), unit(9, 27)],
      troops: [unit(10, 10), unit(12, 10)],
      spells: [],
      pets: [],
      siegeMachines: [],
    } as unknown as PlayerProfile;

    const { rows, overall } = villageProgress(profile);

    // Empty groups are left out.
    expect(rows.map((r) => r.id)).toEqual(['heroes', 'heroEquipment', 'troops']);
    expect(rows[0]).toMatchObject({ percent: 50, maxed: 0, total: 1 });
    expect(rows[1]).toMatchObject({ levels: 27, max: 45, percent: 60, maxed: 1, total: 2 });
    // A level above the highest (super troop mapping, new levels) counts as the highest.
    expect(rows[2]).toMatchObject({ levels: 20, max: 20, percent: 100, maxed: 2 });
    expect(overall).toMatchObject({ levels: 97, max: 165, percent: 59 });
  });
});
