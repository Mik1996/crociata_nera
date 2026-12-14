import { clanName } from '@/lib/coc/alliance-clans';
import { defineTable, queryTable, TablePage, TableQuery } from '@/lib/table/table-query';
import { SelectionRow, SelectionStatus } from './cwl-selection.rules';
import { SelectionGroup } from './cwl-selection.schemas';
import { getCwlSelection } from './cwl-selection.service';

/** Ranking of the CWL line-up as a table (`GET /cwl/selection/players`). */

export const SELECTION_STATUSES: readonly SelectionStatus[] = ['starter', 'reserve', 'bench', 'ineligible', 'excluded'];

export const CWL_SELECTION_TABLE = defineTable<SelectionRow>(
  {
    rank: { label: 'position in the ranking', sort: true },
    townHall: { label: 'town hall level', filter: 'number', value: (p) => p.townHallLevel, sort: (p) => p.townHallLevel },
    name: {
      label: "the player's name or tag, or the name of their clan",
      filter: 'text',
      value: (p) => [p.name, p.tag, clanName(p.clanTag)],
      sort: (p) => p.name,
    },
    status: { label: 'the place in the line-up', filter: 'select', options: SELECTION_STATUSES, sort: true },
    score: { label: 'score', filter: 'number', sort: true },
    cwl: { label: 'the player was in the line-up of the last CWL', filter: 'boolean', value: (p) => p.cwl !== null },
    war: {
      label: 'average stars per attack in the regular wars',
      filter: 'number',
      value: (p) => (p.war.wars ? p.war.averageStarsPerAttack : null),
      sort: (p) => (p.war.wars ? p.war.averageStarsPerAttack : null),
    },
    heroes: { label: 'hero levels (% of the highest)', filter: 'number', value: (p) => p.heroes?.levels, sort: (p) => p.heroes?.levels },
  },
  { sort: 'rank', order: 'asc' },
);

/** Whether a player belongs to a group of the ranking: a line-up's starters and reserves, or the others. */
export function inSelectionGroup(row: SelectionRow, group: SelectionGroup): boolean {
  const placed = row.status === 'starter' || row.status === 'reserve';
  return group === 'out' ? !placed : placed && row.squad === group;
}

/**
 * `GET /cwl/selection/players`: a page of the ranking of a selection (the open one by default), of one
 * group only when asked. A line-up lists its starters before its reserves, whatever the sort.
 */
export async function listSelectionPlayers(
  query: TableQuery,
  season?: string,
  group?: SelectionGroup,
): Promise<TablePage<SelectionRow>> {
  const players = (await getCwlSelection(season)).players;
  const page = queryTable(group ? players.filter((p) => inSelectionGroup(p, group)) : players, CWL_SELECTION_TABLE, query);
  if (group && group !== 'out') page.items = startersFirst(page.items);
  return page;
}

/** Starters, then reserves, each in the order given. */
function startersFirst(rows: SelectionRow[]): SelectionRow[] {
  return [...rows.filter((p) => p.status === 'starter'), ...rows.filter((p) => p.status !== 'starter')];
}
