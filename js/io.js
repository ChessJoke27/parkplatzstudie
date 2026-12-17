// Import der bisherigen Excel-Tabelle, Export als Excel/CSV.
import { readXlsx, writeXlsx, serialToParts, partsToSerial, ST } from './xlsx.js';
import { berlinToDate, isoBerlin, berlinParts, uuid, fmtDate, fmtTime } from './util.js';
import { calendarInfo, WINDOWS } from './calendar.js';
import { STATE_FROM_TEXT, STATES, placesByNumber, makePlaces } from './model.js';
import { selectRounds, roundCounts, placeStats, overview, VACANCY_LABEL } from './analysis.js';
import { WEATHER_CATS } from './weather.js';

const norm = v => (v == null ? '' : String(v).trim());

function parseDate(v) {
  if (typeof v === 'number') return serialToParts(v);
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{2,4})/.exec(norm(v)) || null;
  if (m) return { y: m[3].length === 2 ? 2000 + +m[3] : +m[3], m: +m[2], d: +m[1] };
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(norm(v));
  if (iso) return { y: +iso[1], m: +iso[2], d: +iso[3] };
  return null;
}
function parseTime(v) {
  if (typeof v === 'number') {
    const frac = v % 1;
    const mins = Math.round(frac * 1440);
    return { hh: Math.floor(mins / 60) % 24, mi: mins % 60 };
  }
  const m = /(\d{1,2}):(\d{2})/.exec(norm(v));
  return m ? { hh: +m[1], mi: +m[2] } : { hh: 0, mi: 0 };
}

/** Liest die Excel-Datei und fügt Rundgänge in data ein. Gibt einen Bericht zurück. */
export async function importExcel(buf, data, ferien = []) {
  const sheets = await readXlsx(buf);
  const name = Object.keys(sheets).find(n => /erfassung/i.test(n)) || Object.keys(sheets)[0];
  const rows = sheets[name] || [];
  let headerRow = -1;
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    if ((rows[r] || []).some(v => /^datum$/i.test(norm(v)))) { headerRow = r; break; }
  }
  if (headerRow < 0) throw new Error('Keine Kopfzeile mit „Datum“ gefunden.');
  const hdr = rows[headerRow].map(norm);
  const col = n => hdr.findIndex(x => x.toLowerCase() === n);
  const cDate = col('datum'), cTime = col('uhrzeit'), cObs = col('beobachter'), cWeather = col('wetter');
  const cNote = col('notiz');
  const placeCols = hdr.map((x, i) => [x, i]).filter(([x]) => /^P\d+$/i.test(x)).map(([x, i]) => [x.toUpperCase(), i]);
  if (!placeCols.length) throw new Error('Keine Platzspalten (P01, P02, …) gefunden.');

  // fehlende Plätze ergänzen
  const known = new Set(data.places.map(p => p.id));
  for (const [id] of placeCols) {
    if (!known.has(id)) {
      const num = parseInt(id.slice(1), 10);
      const np = makePlaces(1, num)[0];
      np.id = id; np.label = id;
      data.places.push(np); known.add(id);
    }
  }
  const existing = new Set(data.rounds.filter(r => !r.deleted).map(r => r.startedAt.slice(0, 16)));
  const land = data.settings.lot.bundesland;
  let added = 0, skipped = 0;
  const now = isoBerlin();
  for (let r = headerRow + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row) continue;
    const dp = parseDate(row[cDate]);
    if (!dp) continue;
    const tp = cTime >= 0 ? parseTime(row[cTime]) : { hh: 0, mi: 0 };
    const started = isoBerlin(berlinToDate(dp.y, dp.m, dp.d, tp.hh, tp.mi));
    if (existing.has(started.slice(0, 16))) { skipped++; continue; }
    const obs = {};
    let filled = 0;
    for (const [id, i] of placeCols) {
      const s = STATE_FROM_TEXT[norm(row[i]).toLowerCase()];
      if (s) { obs[id] = { s, t: started }; filled++; }
    }
    if (!filled) continue;
    let wcat = norm(row[cWeather]);
    wcat = WEATHER_CATS.find(c => c.toLowerCase() === wcat.toLowerCase()) || 'Unbekannt';
    const observer = norm(row[cObs]) || data.settings.lastObserver;
    if (observer && !data.settings.observers.includes(observer)) data.settings.observers.push(observer);
    data.rounds.push({
      id: uuid(), startedAt: started, endedAt: null, observer,
      complete: filled === placeCols.length, source: 'import',
      weather: { category: wcat, source: 'manuell' },
      calendar: calendarInfo(started, land, ferien),
      note: cNote >= 0 ? norm(row[cNote]) : '', obs, updatedAt: now, deleted: false
    });
    existing.add(started.slice(0, 16));
    added++;
  }
  // Bemerkungen
  let notes = 0;
  const bem = Object.keys(sheets).find(n => /bemerk/i.test(n));
  if (bem) {
    for (const row of sheets[bem]) {
      if (!row) continue;
      const id = norm(row[0]).toUpperCase(), note = norm(row[1]);
      if (!/^P\d+$/.test(id) || !note) continue;
      const p = data.places.find(x => x.id === id);
      if (p && p.note !== note) { p.note = p.note ? `${p.note}; ${note}` : note; p.updatedAt = now; notes++; }
    }
  }
  data.rounds.sort((a, b) => new Date(a.startedAt) - new Date(b.startedAt));
  return { added, skipped, notes, sheet: name };
}

// ---------------- Export ----------------
const dateCell = iso => { const p = berlinParts(iso); return { v: Math.floor(partsToSerial({ ...p, hh: 0, mi: 0 })), s: ST.date }; };
const timeCell = iso => { const p = berlinParts(iso); return { v: (p.hh * 60 + p.mi) / 1440, s: ST.time }; };
const pct = x => (x == null ? null : { v: Math.round(x * 10000) / 10000, s: ST.pct });
const B = v => ({ v, s: ST.bold });

export function erfassungRows(data, rounds) {
  const places = placesByNumber(data, true);
  const ids = places.map(p => p.id);
  const head = ['Stichprobe', 'Datum', 'Uhrzeit', 'Wochentag', 'Zeitfenster', 'Beobachter', 'Wetter',
    'Belegt gesamt', 'Frei gesamt', 'Gesperrt', 'Unklar', 'Auslastung', 'Vollständig', 'Notiz', ...ids,
    'Temperatur °C', 'Niederschlag mm', 'Böen km/h', 'Wetterquelle', 'Feiertag', 'Schulferien', 'Ende'];
  const body = rounds.map((r, i) => {
    const c = roundCounts(r, ids.filter(id => places.find(p => p.id === id).active));
    return [i + 1, dateCell(r.startedAt), timeCell(r.startedAt), r.calendar?.weekday, r.calendar?.window, r.observer,
      r.weather?.category || 'Unbekannt', c.B, c.F, c.G, c.U, pct(c.occ), r.complete ? 'ja' : 'nein', r.note || null,
      ...ids.map(id => STATES[r.obs[id]?.s]?.label || null),
      r.weather?.tempC ?? null, r.weather?.precipMm ?? null, r.weather?.gustKmh ?? null, r.weather?.source || null,
      r.calendar?.holiday || null, r.calendar?.schoolHoliday || null, r.endedAt ? timeCell(r.endedAt) : null];
  });
  return { head, body };
}

export function exportExcel(data, opts = {}) {
  const t = data.settings.thresholds;
  const rounds = selectRounds(data.rounds, { includeIncomplete: data.settings.includeIncomplete });
  const allRounds = selectRounds(data.rounds, { includeIncomplete: true });
  const places = placesByNumber(data);
  const ids = places.map(p => p.id);
  const stats = placeStats(rounds, places, t);
  const ov = overview(rounds, ids);
  const er = erfassungRows(data, allRounds);

  const erf = {
    name: 'Erfassung', freeze: { row: 2, col: 3 },
    cols: [10, 11, 8, 12, 11, 11, 10, 8, 8, 8, 8, 10, 10, 24],
    rows: [[{ v: 'Parkplatzbeobachtung – Datenerfassung (Export ' + fmtDate(isoBerlin()) + ')', s: ST.title }],
      er.head.map(B), ...er.body]
  };
  const ausw = {
    name: 'Auswertung', freeze: { row: 3, col: 1 },
    rows: [[{ v: 'Auswertung je Parkplatz', s: ST.title }],
      ['Grundlage: ' + rounds.length + ' vollständige Rundgänge. Quoten = Belegt / (Belegt + Frei). Gesperrt und Unklar zählen nicht.'],
      ['Parkplatz', 'Beobachtungen', 'Auswertbar', 'Belegt', 'Frei', 'Gesperrt', 'Unklar', 'Belegungsquote', 'Freiquote',
        ...WINDOWS, '95-%-Intervall von', 'bis'].map(B),
      ...stats.map(s => [s.label, s.obs, s.n, s.B, s.F, s.G, s.U, pct(s.quote), pct(s.freeQuote),
        ...WINDOWS.map(w => pct(s.windowQuote[w])), pct(s.ci[0]), pct(s.ci[1])])]
  };
  const dash = {
    name: 'Dashboard', freeze: { row: 9 },
    cols: [24, 14, 4, 12, 14, 22, 20],
    rows: [[{ v: 'Dashboard Parkplatzstudie', s: ST.title }], [],
      [B('Kennzahl'), B('Wert')],
      ['Anzahl Stichproben', ov.count],
      ['Erste Stichprobe', ov.first ? dateCell(ov.first) : null],
      ['Letzte Stichprobe', ov.last ? dateCell(ov.last) : null],
      ['Mittlere Auslastung', pct(ov.meanOcc)],
      [],
      ['Parkplatz', 'Auswertbar', '', 'Belegungsquote', 'Bewertung', 'Leerstand', 'Notiz'].map(B),
      ...stats.map(s => [s.label, s.n, null, pct(s.quote), s.bewertung, VACANCY_LABEL[s.vacancy] || '', opts.withNotes === false ? '' : s.note])]
  };
  const leer = {
    name: 'Leerstand', freeze: { row: 3, col: 1 },
    rows: [[{ v: 'Freistrecken und Leerstand', s: ST.title }],
      [`Leerstand belegt: aktuelle Freistrecke ≥ ${t.vacancyDays} Tage und ≥ ${t.vacancyRounds} Rundgänge, jedes Zeitfenster ≥ ${t.vacancyPerWindow}×, Werktag und Wochenende, Lücke höchstens ${t.vacancyMaxGap} Tage. Verdacht: ≥ ${t.minObs} Beobachtungen und obere Intervallgrenze < ${Math.round(t.suspectUpper * 100)} %.`],
      ['Parkplatz', 'Einstufung', 'Belegungsquote', 'Obergrenze 95 %', 'Aktuelle Freistrecke (Rundgänge)', 'Tage', 'frei seit',
        'Längste Freistrecke (Rundgänge)', 'Tage'].map(B),
      ...stats.map(s => [s.label, VACANCY_LABEL[s.vacancy] || '', pct(s.quote), pct(s.ci[1]),
        s.streak.current?.rounds ?? 0, s.streak.current ? Math.round(s.streak.current.days * 10) / 10 : 0,
        s.streak.current ? dateCell(s.streak.current.first) : null,
        s.streak.longest?.rounds ?? 0, s.streak.longest ? Math.round(s.streak.longest.days * 10) / 10 : 0])]
  };
  const bem = {
    name: 'Bemerkungen', cols: [8, 40],
    rows: [[{ v: 'Bemerkungen je Platz', s: ST.title }], [B('PNr.'), B('Bemerkung')],
      ...placesByNumber(data, true).map(p => [p.label, p.note || null])]
  };
  return writeXlsx([erf, ausw, dash, leer, bem]);
}

export function exportCSV(data) {
  const rounds = selectRounds(data.rounds, { includeIncomplete: true });
  const er = erfassungRows(data, rounds);
  const cell = v => {
    if (v == null) return '';
    if (typeof v === 'object') {
      if (v.s === ST.date) { const p = serialToParts(v.v); return `${String(p.d).padStart(2, '0')}.${String(p.m).padStart(2, '0')}.${p.y}`; }
      if (v.s === ST.time) { const m = Math.round(v.v * 1440); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }
      if (v.s === ST.pct) return String(v.v).replace('.', ',');
      v = v.v;
    }
    if (typeof v === 'number') return String(v).replace('.', ',');
    const s = String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '\uFEFF' + [er.head, ...er.body].map(r => r.map(cell).join(';')).join('\r\n');
}

export { fmtDate, fmtTime };
