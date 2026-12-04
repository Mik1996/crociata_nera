import { type Clan, ClanRole, ClanStatus } from '@/modules/clans/clan.model';

/** Crociata Nera (main clan, `CLAN_TAG` of the tests), Crociata Rossa and Crociata d'Oro. */
export const NERA = '#2J8JVVCLC';
export const ROSSA = '#2JU8RPR2G';
export const ORO = '#2RRYUGQYJ';

const since = new Date('2026-01-01T00:00:00Z');

/** The registry every test starts from (`setup.ts`), as the site of Crociata Nera has it. */
export const TEST_CLANS: Omit<Clan, 'createdAt' | 'updatedAt' | 'archivedAt' | 'images' | 'colors'>[] = [
  { tag: NERA, name: 'Crociata Nera', slug: 'black', look: 'black', order: 0, status: ClanStatus.ACTIVE, roles: [], trackedSince: since, legacy: true },
  { tag: ROSSA, name: 'Crociata Rossa', slug: 'red', look: 'red', order: 1, status: ClanStatus.ACTIVE, roles: [ClanRole.CWL_OVERFLOW], trackedSince: since, legacy: false },
  { tag: ORO, name: "Crociata d'Oro", slug: 'gold', look: 'gold', order: 2, status: ClanStatus.ACTIVE, roles: [], trackedSince: since, legacy: false },
];
