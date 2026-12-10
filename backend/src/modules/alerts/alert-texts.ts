import { AnnouncementLanguage } from '../announcements/announcement-texts';

/** Words of the live alerts, in the language set for the alerts chat. */
export interface AlertTexts {
  hashtags: { war: string; cwl: string; raid: string };
  onSite: string;
  /** Between the day and the time: `Giovedì 10 Dicembre alle ore 19:06`. */
  at: string;
  /** `Sat 21:30` (formatted by the caller) -> line of the end time. */
  endsAt: (when: string) => string;
  war: {
    found: (size: number) => string;
    opponent: (name: string, level: number) => string;
    battleAt: (when: string) => string;
    inProgress: string;
    over: string;
    attacks: string;
    latest: string;
    noAttacksYet: string;
    reminder: (hours: number) => string;
    missing: string;
    win: string;
    lose: string;
    tie: string;
    best: (name: string, stars: number, attacks: number) => string;
    unused: (count: number) => string;
  };
  cwl: {
    group: (month: string) => string;
    opponents: string;
    day: (day: number, days: number) => string;
    dayResult: (day: number, days: number) => string;
    against: (name: string) => string;
    standings: string;
    seasonOver: (month: string) => string;
    place: (rank: number) => string;
    wins: (wins: number, played: number) => string;
    totalStars: (stars: number) => string;
  };
  raid: {
    weekend: string;
    over: string;
    gold: string;
    attacks: string;
    participants: string;
    districts: string;
    raidsCompleted: string;
    top: string;
    reminder: (hours: number) => string;
    missing: string;
    medals: (offense: string, defense: string) => string;
  };
  test: string;
  /** Heading of the samples sent from the administration (development only). */
  sample: string;
}

const IT: AlertTexts = {
  hashtags: { war: 'Guerra', cwl: 'CWL', raid: 'Raid' },
  onSite: 'Segui sul sito',
  at: 'alle ore',
  endsAt: (when) => `⏳ Fine: ${when}`,
  war: {
    found: (size) => `🛡️ Guerra trovata! · ${size} vs ${size}`,
    opponent: (name, level) => `Avversario: <b>${name}</b> (liv. ${level})`,
    battleAt: (when) => `⚔️ Battaglia: ${when}`,
    inProgress: '⚔️ Battaglia in corso',
    over: '🏁 Guerra finita',
    attacks: 'Attacchi',
    latest: 'Ultimi attacchi',
    noAttacksYet: 'Ancora nessun attacco.',
    reminder: (hours) => `⏰ Mancano ${hours} h alla fine`,
    missing: 'Attacchi ancora da fare',
    win: '🏆 Vittoria!',
    lose: '💔 Sconfitta',
    tie: '🤝 Pareggio',
    best: (name, stars, attacks) => `🌟 Migliore: ${name} · ${stars}⭐ in ${attacks} ${attacks === 1 ? 'attacco' : 'attacchi'}`,
    unused: (count) => `⚠️ Attacchi non usati: ${count}`,
  },
  cwl: {
    group: (month) => `🏅 Lega delle guerre tra clan · ${month}`,
    opponents: 'Il girone',
    day: (day, days) => `🏅 CWL · Giorno ${day}/${days}`,
    dayResult: (day, days) => `🏅 CWL · Esito del giorno ${day}/${days}`,
    against: (name) => `contro <b>${name}</b>`,
    standings: 'Classifica',
    seasonOver: (month) => `🏅 CWL di ${month} finita`,
    place: (rank) => `Posizione finale: ${rank}°`,
    wins: (wins, played) => `Vittorie: ${wins} su ${played}`,
    totalStars: (stars) => `Stelle totali: ${stars} ⭐`,
  },
  raid: {
    weekend: '🏰 Raid della capitale',
    over: '🏁 Weekend raid finito',
    gold: 'Oro della capitale',
    attacks: 'Attacchi',
    participants: 'Partecipanti',
    districts: 'Distretti distrutti',
    raidsCompleted: 'Incursioni completate',
    top: 'Migliori',
    reminder: (hours) => `⏰ Mancano ${hours} h alla fine del weekend raid`,
    missing: 'Attacchi ancora disponibili',
    medals: (offense, defense) => `🏅 Medaglie raid: ${offense} (attacco) + ${defense} (difesa)`,
  },
  test: '✅ Messaggio di prova: gli avvisi live arriveranno in questo canale.',
  sample: '🧪 <b>PROVA</b>',
};

const EN: AlertTexts = {
  hashtags: { war: 'War', cwl: 'CWL', raid: 'Raid' },
  onSite: 'Follow on the site',
  at: 'at',
  endsAt: (when) => `⏳ Ends: ${when}`,
  war: {
    found: (size) => `🛡️ War found! · ${size} vs ${size}`,
    opponent: (name, level) => `Opponent: <b>${name}</b> (lvl ${level})`,
    battleAt: (when) => `⚔️ Battle day: ${when}`,
    inProgress: '⚔️ Battle day',
    over: '🏁 War over',
    attacks: 'Attacks',
    latest: 'Latest attacks',
    noAttacksYet: 'No attacks yet.',
    reminder: (hours) => `⏰ ${hours} h left`,
    missing: 'Attacks still to make',
    win: '🏆 Victory!',
    lose: '💔 Defeat',
    tie: '🤝 Draw',
    best: (name, stars, attacks) => `🌟 Best: ${name} · ${stars}⭐ in ${attacks} ${attacks === 1 ? 'attack' : 'attacks'}`,
    unused: (count) => `⚠️ Unused attacks: ${count}`,
  },
  cwl: {
    group: (month) => `🏅 Clan War League · ${month}`,
    opponents: 'The group',
    day: (day, days) => `🏅 CWL · Day ${day}/${days}`,
    dayResult: (day, days) => `🏅 CWL · Result of day ${day}/${days}`,
    against: (name) => `against <b>${name}</b>`,
    standings: 'Standings',
    seasonOver: (month) => `🏅 CWL of ${month} over`,
    place: (rank) => `Final place: #${rank}`,
    wins: (wins, played) => `Wins: ${wins} of ${played}`,
    totalStars: (stars) => `Total stars: ${stars} ⭐`,
  },
  raid: {
    weekend: '🏰 Raid Weekend',
    over: '🏁 Raid Weekend over',
    gold: 'Capital Gold',
    attacks: 'Attacks',
    participants: 'Participants',
    districts: 'Districts destroyed',
    raidsCompleted: 'Raids completed',
    top: 'Top raiders',
    reminder: (hours) => `⏰ ${hours} h left in the Raid Weekend`,
    missing: 'Attacks still available',
    medals: (offense, defense) => `🏅 Raid medals: ${offense} (offense) + ${defense} (defense)`,
  },
  test: '✅ Test message: the live alerts will arrive in this channel.',
  sample: '🧪 <b>TEST</b>',
};

const ES: AlertTexts = {
  hashtags: { war: 'Guerra', cwl: 'LGC', raid: 'Asaltos' },
  onSite: 'Síguelo en el sitio',
  at: 'a las',
  endsAt: (when) => `⏳ Fin: ${when}`,
  war: {
    found: (size) => `🛡️ ¡Guerra encontrada! · ${size} vs ${size}`,
    opponent: (name, level) => `Rival: <b>${name}</b> (nv. ${level})`,
    battleAt: (when) => `⚔️ Día de batalla: ${when}`,
    inProgress: '⚔️ Día de batalla',
    over: '🏁 Guerra terminada',
    attacks: 'Ataques',
    latest: 'Últimos ataques',
    noAttacksYet: 'Todavía no hay ataques.',
    reminder: (hours) => `⏰ Quedan ${hours} h`,
    missing: 'Ataques pendientes',
    win: '🏆 ¡Victoria!',
    lose: '💔 Derrota',
    tie: '🤝 Empate',
    best: (name, stars, attacks) => `🌟 Mejor: ${name} · ${stars}⭐ en ${attacks} ${attacks === 1 ? 'ataque' : 'ataques'}`,
    unused: (count) => `⚠️ Ataques sin usar: ${count}`,
  },
  cwl: {
    group: (month) => `🏅 Liga de guerras de clanes · ${month}`,
    opponents: 'El grupo',
    day: (day, days) => `🏅 LGC · Día ${day}/${days}`,
    dayResult: (day, days) => `🏅 LGC · Resultado del día ${day}/${days}`,
    against: (name) => `contra <b>${name}</b>`,
    standings: 'Clasificación',
    seasonOver: (month) => `🏅 LGC de ${month} terminada`,
    place: (rank) => `Posición final: ${rank}.º`,
    wins: (wins, played) => `Victorias: ${wins} de ${played}`,
    totalStars: (stars) => `Estrellas totales: ${stars} ⭐`,
  },
  raid: {
    weekend: '🏰 Fin de semana de asaltos',
    over: '🏁 Fin de semana de asaltos terminado',
    gold: 'Oro de la capital',
    attacks: 'Ataques',
    participants: 'Participantes',
    districts: 'Distritos destruidos',
    raidsCompleted: 'Incursiones completadas',
    top: 'Mejores',
    reminder: (hours) => `⏰ Quedan ${hours} h del fin de semana de asaltos`,
    missing: 'Ataques todavía disponibles',
    medals: (offense, defense) => `🏅 Medallas de asalto: ${offense} (ataque) + ${defense} (defensa)`,
  },
  test: '✅ Mensaje de prueba: los avisos en directo llegarán a este canal.',
  sample: '🧪 <b>PRUEBA</b>',
};

const TEXTS: Record<AnnouncementLanguage, AlertTexts> = { 'it-IT': IT, 'en-US': EN, 'es-ES': ES };

export function alertTexts(language: AnnouncementLanguage): AlertTexts {
  return TEXTS[language];
}
