import { clanPageParam } from '@/lib/coc/alliance-clans';
import { appUrl } from '@/modules/auth/account.service';
import { AnnouncementData } from './announcement-data';

/**
 * Page of the site an announcement leads to (its button and the "crociatanera.it" of its caption):
 * the month in the statistics, the CWL season, the player's profile, the war, the Raid Weekend, the
 * CWL (line-ups)... The clan pages (wars, CWL, Raid Weekends) always get the clan of the announcement
 * (`?clan=black|red|gold`, `clanPageParam`: without it they show the visitor's own clan); the
 * statistics and the players cover every clan of the alliance.
 * `null` when the site has no public `https` address (development): Telegram refuses the buttons
 * of other addresses.
 */
export function announcementLink(data: AnnouncementData): string | null {
  const base = appUrl();
  if (!base.startsWith('https://')) return null;
  /** A clan page, for the clan of the announcement. */
  const clanPage = (path: string, params: Record<string, string> = {}) =>
    `${base}${path}?${new URLSearchParams({ ...params, clan: clanPageParam(data.clanTag) })}`;
  switch (data.kind) {
    case 'month':
      return `${base}/statistics?period=${data.month}`;
    case 'cwl':
      return clanPage('/cwl', { season: data.season });
    case 'donations':
      return `${base}/players`;
    case 'record':
    case 'clanLevel':
      return `${base}/`;
    case 'promotion':
    case 'legendSeason':
      return `${base}/players/${encodeURIComponent(data.playerTag)}`;
    case 'war':
      return clanPage(`/wars/${encodeURIComponent(data.warKey)}`);
    case 'raid':
      return clanPage('/raids', { weekend: data.startTime });
    case 'lineup':
      // The CWL selection is Crociata Nera's: its line-up plays the CWL of the main clan.
      return clanPage('/cwl');
    case 'warCall':
      return clanPage('/wars');
  }
}
