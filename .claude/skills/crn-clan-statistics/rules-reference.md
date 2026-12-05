# Rules reference (verified against the code on 2026-11-23)

Values change: when this file and the code disagree, the code wins — fix this file.

## Monthly ranking (`backend/src/modules/wars/history.service.ts`)

- Period: month `YYYY-MM` of the war end in Europe/Rome, or `all`.
- Per player: `averageStarsPerWar = stars / wars` (max 6), `averageStarsPerAttack`, `threeStarRate`,
  `averageDestruction` (per attack), `participation = used / available %`,
  `averageStarsConceded = best opponent attack stars / wars`. Unused attacks count 0 stars.
- Order (`compareForRanking`, desc): `averageStarsPerWar` → `averageDestruction` → `participation` → `wars`.
- `RANKING_TABLE` options: `minWars` (1–100, default 1), `currentMembersOnly`; `rank` assigned after the
  options, before table filters.
- Only ended wars with participant details enter player stats; CWL wars never enter the monthly history.

## Member stats (`modules/wars/member-stats.table.ts`, `core/utils/war-stats.ts`)

- Window: last `STATS_WINDOW = 20` ended wars of the main clan (frontend `statsWindow`).
- Frontend "Rendimento" / efficiency = total stars / attacks available; `rankPerformers(minWars = 3)`.

## Commendations (`modules/commendations/commendation-rules.ts`)

Graded commendations: tiers checked in order `gold, silver, bronze`; `LOWER_IS_BETTER = {champion, wall}`.
One-off commendations (`SINGLE_COMMENDATIONS`): one medal, `tier: null`, their own colour (frontend `style`), no tier label;
sorted before every gold medal. Saved `legendary` tiers are moved to `null` at startup (`migrateSingleCommendations`).
Minimums: `MIN_WARS = 3`, `PERFECT_MIN_ATTACKS = 4`, `CWL_MIN_ATTACKS = 3`.

| Type | Period | Value | bronze / silver / gold | Ids |
|---|---|---|---|---|
| `champion` | month | ranking position (wars ≥ 3, stars > 0) | 3 / 2 / 1 | 95000001–03 |
| `perfect` | month | stars per attack (attacks ≥ 4) | 2.5 / 2.8 / 3 | 95000004–06 |
| `giantSlayer` | month | 3★ on a higher town hall | 2 / 5 / 10 | 95000007–09 |
| `cwlStriker` | CWL season | stars per attack (attacks ≥ 3) | 2.5 / 2.75 / 3 | 95000010–12 |
| `capitalRaider` | Raid Weekend | Capital Gold looted, strictly above | 25 000 / 27 500 / 30 000 | 95000013–15 |
| `wall` | month | avg stars conceded per war (wars ≥ 3, attacks received ≥ 3) | 2.8 / 2.5 / 2 | 95000016–18 |
| `tireless` | month | wars without missed attacks (no miss in the month) | 3 / 5 / 8 | 95000019–21 |
| `present` | month (≥ 3 clan wars) | % of clan wars with ≥ 1 attack | 50 / 75 / 100 | 95000022–24 |
| `donor` | Gold Pass season | troops donated | 5 000 / 7 500 / 10 000 | 95000025–27 |
| `cwlAllAttacks` | CWL season | every attack used, ≥ 3 days | one-off, crimson | 95000028 |
| `chiefHunter` | each ended regular war | 3★ on the enemy map position 1 (`CHIEF_POSITION`): the first one, or a repeat when the clan already had `teamSize × 3` stars before it (attacks replayed by `order`); one per player and war | one-off, sapphire | 95000029 |
| `fortress` | each ended regular war | attacked ≥ 2 times, best attack received < 3★ | one-off, emerald | 95000030 |
| `perfectWar` | each ended regular war | ≥ 1 attack and every attack made three-star, in a war won (`victory`) with `teamSize × 3` stars | one-off, pearl | 95000031 |
| `legendTop` | processed Legend League season (whole alliance) | final world rank ≤ 10 000 (`LegendSeasons.results`; the season the tracking started from gets its results read late from the final ranking, `resultsReadLateAt`, and its period is checked again); backend only, the frontend has no Legend results | one-off, obsidian | 95000032 |

Period keys: `war:<warKey>`, `legends:<seasonId>` (no clan suffix), `month:YYYY-MM`, `raid:<startTime ISO>`, `cwl:YYYY-MM`, `donations:YYYY-MM`, plus
`@<clanTag>` for allied clans. A month closes ≥ 3 h after its end (`MONTH_CLOSE_GRACE_MS`) and only when
no war ending in it is still open; raids when ended with members saved; CWL when the season is ended.
`donor` is awarded live during the season, tiers only go up, frozen at season end. A war closes as soon
as it is saved as ended (a war saved without members closes with no awards). A war period keeps the `kinds` it was
checked for (`WAR_COMMENDATION_TYPES`; none saved = `chiefHunter` only): a war kind added later is checked on every
saved war, adding only its own awards (unique index, earlier awards untouched). The month announcement lists
the honours of the month, its wars and its Raid Weekends; the frontend banner shows `chiefHunter` once per
month (`awardMonthWarCommendations`).

## Clan records (`modules/records/clan-records.service.ts`)

Fields `perfectWars`, `warWinStreak`, `cwlLeague`, `localRank`, `localCapitalRank`, `capitalPoints`;
main clan seeded with `INITIAL_CLAN_RECORDS`, others `EMPTY_CLAN_RECORDS`. A perfect war is
`stars >= teamSize * 3`, counted once (`perfectCounted`). Ranks: lower is better, 0 = never ranked;
league: higher id is better.

## CWL standings (`core/utils/cwl.ts`)

Stars + `WIN_BONUS = 10` per win, then destruction; wars in preparation skipped.

## CWL line-up selection (`modules/cwl/cwl-selection.rules.ts`)

The scoring is **configurable** (admins and the main clan's leader, settings page `/cwl-selection/settings`): every value is a field
of `SelectionRules` (`modules/cwl/cwl-selection.config.ts`, twin `src/app/core/utils/cwl-selection-rules.ts`, kept
equal by `test/cwl-selection-twins.test.ts`). Saved in `CwlSelectionRules` (one document, merged over
`DEFAULT_RULES`), history in `CwlSelectionRulesChanges`; validated by `selectionRulesSchema` (limits `RULE_LIMITS`,
`maxScore` must be exactly 100, no normalisation). The open selection uses the saved rules; a closed one stores its
own (`legacyRules` for rankings frozen before). Texts for members: `rulesExplanation` (`features/cwl-selection/rules/rules-text.ts`).

`DEFAULT_RULES` (same scores as before the rules were configurable):
- Eligible: town halls `[18, 19]` (`MAX_TOWN_HALL_LEVEL = 19`); optional `minWarAttacks` (0–2: attacks in every regular war of the window played, at least one war; `WarTotals.fewestAttacks`), `warPreferenceIn`,
  `maxCwlMissedAttacks` (`ineligibleReason`).
- Attack quality = `starsShare 80`% × (stars/attack ÷ 3) + rest × (destruction ÷ 100).
- Last CWL: `allAttacks 5` + striker bronze 3 / silver 5 / gold 7, `performance 13` × quality ×
  min(1, attacks / `fullConfidenceAttacks 3`).
- Other commendations: all 0; points per medal (best per period), up to `maxCount` per type, awarded within the war window.
- Regular wars (last `windowDays 90`): `points 40` × (`qualityShare 75`% quality + rest participation) ×
  min(1, attacks / `fullConfidenceAttacks 8`); players not in the last CWL get the CWL maximum added (`warPointsFor`).
- Heroes `points 20` × (`levelsShare 67`% level ratio + rest equipment). Town hall `+10` at the highest picked, only
  with two or more picked (`townHallCounts`). League per band (`lower`, Dragon 28–30, Electro 31–33, Legend III–I):
  0,0,0,0,1,2,3,4,5,5; may be negative; the best band counts in the total.
- Penalties: missed CWL attacks −3 each up to −15; newcomer −5 for `newcomerRoles ['member']` joined < 14 days ago.
  Score clamped 0–100.
- Line-up size (`lineup`, not part of the 100 points): `starters` 15 or 30 (`LINEUP_STARTERS`), `reserves` 0 to
  `MAX_LINEUP_PLAYERS 50` − starters, default 3 (`DEFAULT_RESERVES`: 3 with 15, 5 with 30); rankings frozen before it
  joined the rules read 15 + 3 or 30 + 5 from their starters (`legacyLineup`); `migrateLineupIntoRules` moved the old
  per-selection `lineupSize` into the saved rules.
- Order (`rankCandidates`): eligible first → score → town hall → league id → role → name.
- Statuses: `starter`, `reserve`, `bench`, `ineligible`, `excluded` (stays ranked, takes no slot).
- Lifecycle: one `CwlSelections` document per season; the open one is the first month whose CWL has not
  started; closed by an admin or automatically when the main clan's `CwlSeason` appears (ranking frozen,
  `lineup` announcement draft, next season opened); reopen only while its CWL has not started and no later
  season is closed. Exclusions: one season or `season: null` (until revoked).

## Donations (`modules/donations/donation.service.ts`)

Season id = `YYYY-MM` of the Gold Pass season's midpoint. Each read adds the counter growth since the
last read; a lower counter (reset) or a read from an earlier season adds the whole counter. Players
leaving: counter reset to 0 unless their clan could not be read. Commendations use all clans' totals;
pages show the main clan.
