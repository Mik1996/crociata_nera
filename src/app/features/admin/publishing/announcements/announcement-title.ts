import { AnnouncementSubject } from '../../../../core/backend/backend-api.types';
import { LanguageService } from '../../../../core/i18n/language.service';
import { formatLocalDate, formatLocalNumber } from '../../../../core/i18n/locale-pipes';

/**
 * Title of an announcement in the language of the page, shared by the drafts and the history:
 * "Crociata Nera · Novembre 2026", "Crociata Rossa · Serie di vittorie: 57".
 */
export function announcementTitle(a: AnnouncementSubject, language: LanguageService): string {
  return `${a.clanName} · ${announcementDetail(a, language)}`;
}

/** The title without the clan: "Novembre 2026", "vittoria contro XYZ". */
export function announcementDetail(a: AnnouncementSubject, language: LanguageService): string {
  const lang = language.current();
  switch (a.kind) {
    case 'war':
      return language.t(`announcementsAdmin.war.${a.warResult ?? 'tie'}`, {
        opponent: a.opponentName,
      });
    case 'raid':
      return language.t('announcementsAdmin.raid', {
        day: formatLocalDate(a.subject, 'd LLLL yyyy', lang),
      });
    case 'lineup':
      return language.t('announcementsAdmin.lineup', { month: monthLabel(a.subject, language) });
    case 'warCall': {
      const when = formatLocalDate(a.subject, 'EEEE d LLLL, HH:mm', lang);
      return a.opponentName
        ? language.t('announcementsAdmin.warCallAgainst', { when, opponent: a.opponentName })
        : language.t('announcementsAdmin.warCall', { when });
    }
    case 'legendSeason':
      return language.t('announcementsAdmin.legendSeason', {
        player: a.playerName,
        trophies: formatLocalNumber(a.value ?? 0, lang),
      });
    case 'promotion':
      return language.t('announcementsAdmin.promotion', {
        player: a.playerName,
        league: leagueLabel(a.leagueName ?? '', language),
      });
    case 'clanLevel':
      return language.t('announcementsAdmin.clanLevel', { level: a.value });
    case 'record':
      return language.t(`announcementsAdmin.records.${a.subject}`, {
        value: a.value,
        league: a.leagueName,
      });
    default:
      return monthLabel(a.subject, language);
  }
}

/** `Electro League 32` in the language of the page (`Lega Elettro 32`); unknown names as they are. */
function leagueLabel(name: string, language: LanguageService): string {
  const match = /^(Electro|Legend|Dragon) League (\S+)$/.exec(name);
  if (!match) return name;
  return language.t('announcementsAdmin.league', {
    family: language.t(`announcementsAdmin.leagueFamily.${match[1]}`),
    division: match[2],
  });
}

function monthLabel(month: string, language: LanguageService): string {
  const label = formatLocalDate(`${month}-15T12:00:00`, 'LLLL yyyy', language.current());
  return label.charAt(0).toUpperCase() + label.slice(1);
}
