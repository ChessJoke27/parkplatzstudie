// Kalender-Merkmale: Wochentag, Zeitfenster, Feiertage, Schulferien.
import { berlinParts, pad } from './util.js';

export const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Mo … So
export const WINDOWS = ['Morgen', 'Tag', 'Abend', 'Nacht'];

/** Wie Excel: <6 Nacht, <12 Morgen, <18 Tag, <22 Abend, sonst Nacht */
export function zeitfenster(hour) {
  if (hour < 6) return 'Nacht';
  if (hour < 12) return 'Morgen';
  if (hour < 18) return 'Tag';
  if (hour < 22) return 'Abend';
  return 'Nacht';
}

export function easterSunday(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const hh = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - hh - k) % 7, m = Math.floor((a + 11 * hh + 22 * l) / 451);
  const month = Math.floor((hh + l - 7 * m + 114) / 31), day = ((hh + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(y, month - 1, day));
}
const key = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const addDays = (d, n) => new Date(d.getTime() + n * 86400000);

export const LAENDER = {
  BW: 'Baden-Württemberg', BY: 'Bayern', BE: 'Berlin', BB: 'Brandenburg', HB: 'Bremen', HH: 'Hamburg',
  HE: 'Hessen', MV: 'Mecklenburg-Vorpommern', NI: 'Niedersachsen', NW: 'Nordrhein-Westfalen',
  RP: 'Rheinland-Pfalz', SL: 'Saarland', SN: 'Sachsen', ST: 'Sachsen-Anhalt', SH: 'Schleswig-Holstein', TH: 'Thüringen'
};

/** Gesetzliche Feiertage eines Jahres als Map 'YYYY-MM-DD' -> Name */
export function holidays(year, land = 'MV') {
  const e = easterSunday(year);
  const list = [
    [`${year}-01-01`, 'Neujahr'],
    [key(addDays(e, -2)), 'Karfreitag'],
    [key(addDays(e, 1)), 'Ostermontag'],
    [`${year}-05-01`, 'Tag der Arbeit'],
    [key(addDays(e, 39)), 'Christi Himmelfahrt'],
    [key(addDays(e, 50)), 'Pfingstmontag'],
    [`${year}-10-03`, 'Tag der Deutschen Einheit'],
    [`${year}-12-25`, '1. Weihnachtsfeiertag'],
    [`${year}-12-26`, '2. Weihnachtsfeiertag']
  ];
  const has = (...l) => l.includes(land);
  if (has('BW', 'BY', 'ST')) list.push([`${year}-01-06`, 'Heilige Drei Könige']);
  if (has('BE', 'MV')) list.push([`${year}-03-08`, 'Internationaler Frauentag']);
  if (has('BB')) { list.push([key(e), 'Ostersonntag']); list.push([key(addDays(e, 49)), 'Pfingstsonntag']); }
  if (has('BW', 'BY', 'HE', 'NW', 'RP', 'SL')) list.push([key(addDays(e, 60)), 'Fronleichnam']);
  if (has('SL', 'BY')) list.push([`${year}-08-15`, 'Mariä Himmelfahrt']);
  if (has('TH')) list.push([`${year}-09-20`, 'Weltkindertag']);
  if (has('BB', 'HB', 'HH', 'MV', 'NI', 'SN', 'ST', 'SH', 'TH')) list.push([`${year}-10-31`, 'Reformationstag']);
  if (has('BW', 'BY', 'NW', 'RP', 'SL')) list.push([`${year}-11-01`, 'Allerheiligen']);
  if (has('SN')) {
    // Buß- und Bettag: Mittwoch vor dem 23. November
    let d = new Date(Date.UTC(year, 10, 22));
    while (d.getUTCDay() !== 3) d = addDays(d, -1);
    list.push([key(d), 'Buß- und Bettag']);
  }
  return new Map(list);
}

/** Schulferien-Liste [{from:'YYYY-MM-DD', to:'YYYY-MM-DD', name}] -> Name oder null */
export function schoolHolidayName(dayKey, ferien) {
  for (const f of ferien || []) if (dayKey >= f.from && dayKey <= f.to) return f.name;
  return null;
}

/** Alle Kalender-Merkmale für einen Zeitpunkt */
export function calendarInfo(iso, land = 'MV', ferien = []) {
  const p = berlinParts(iso);
  const dk = `${p.y}-${pad(p.m)}-${pad(p.d)}`;
  const hol = holidays(p.y, land).get(dk) || null;
  return {
    weekday: WEEKDAYS[p.wd],
    wd: p.wd,
    window: zeitfenster(p.hh),
    weekend: p.wd === 0 || p.wd === 6,
    holiday: hol,
    schoolHoliday: schoolHolidayName(dk, ferien)
  };
}
