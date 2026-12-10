/** A raid on another clan's capital, as the API's `attackLog` lists it. */
export interface RaidLogEntry {
  districtCount?: number;
  districtsDestroyed?: number;
}

/**
 * Enemy capitals completely destroyed in a Raid Weekend (every district fallen), as the Raid Weekend
 * page counts them ("Raids completed"): not the API's `raidsCompleted`, which counts every raid started.
 */
export function raidsCompleted(attackLog: readonly RaidLogEntry[] | null | undefined): number {
  return (attackLog ?? []).filter((log) => (log.districtCount ?? 0) > 0 && log.districtsDestroyed === log.districtCount).length;
}
