import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

import { zeitfenster, holidays, calendarInfo, easterSunday } from '../js/calendar.js';
import { classify } from '../js/weather.js';
import { wilson, bewertung, placeStats, selectRounds, overview, freeStreaks, vacancyStatus, coverage, parkingRanking, roundCounts } from '../js/analysis.js';
import { DEFAULT_THRESHOLDS, defaultData, placesByNumber, migrate } from '../js/model.js';
import { generateDEK, createVaultMeta, unlockWithPassphrase, encryptJSON, decryptJSON, changePassphrase } from '../js/crypto.js';
import { writeXlsx, readXlsx, colName, colIndex } from '../js/xlsx.js';
import { importExcel, exportExcel, exportCSV } from '../js/io.js';
import { isoBerlin, berlinToDate, berlinParts } from '../js/util.js';
import { mergeData } from '../js/sync.js';

test('Zeitfenster wie Excel', () => {
  assert.equal(zeitfenster(0), 'Nacht'); assert.equal(zeitfenster(5), 'Nacht');
  assert.equal(zeitfenster(6), 'Morgen'); assert.equal(zeitfenster(11), 'Morgen');
  assert.equal(zeitfenster(12), 'Tag'); assert.equal(zeitfenster(17), 'Tag');
  assert.equal(zeitfenster(18), 'Abend'); assert.equal(zeitfenster(21), 'Abend');
  assert.equal(zeitfenster(22), 'Nacht'); assert.equal(zeitfenster(23), 'Nacht');
});

test('Berliner Zeit inkl. Sommerzeit', () => {
  const d = berlinToDate(2026, 7, 16, 19, 30);
  assert.equal(d.toISOString(), '2026-07-16T17:30:00.000Z');
  assert.equal(isoBerlin(d), '2026-07-16T19:30:00+02:00');
  const w = berlinToDate(2026, 12, 17, 8, 5);
  assert.equal(isoBerlin(w), '2026-12-17T08:05:00+01:00');
  assert.equal(berlinParts(w).wd, 4);
});

test('Feiertage MV', () => {
  assert.equal(easterSunday(2026).toISOString().slice(0, 10), '2026-04-05');
  const h = holidays(2026, 'MV');
  assert.equal(h.get('2026-04-06'), 'Ostermontag');
  assert.equal(h.get('2026-03-08'), 'Internationaler Frauentag');
  assert.equal(h.get('2026-10-31'), 'Reformationstag');
  assert.equal(h.get('2026-05-14'), 'Christi Himmelfahrt');
  assert.ok(!h.has('2026-11-01'));
  const c = calendarInfo('2026-07-20T01:30:00+02:00', 'MV', [{ from: '2026-07-13', to: '2026-08-22', name: 'Sommerferien' }]);
  assert.equal(c.weekday, 'Montag'); assert.equal(c.window, 'Nacht'); assert.equal(c.schoolHoliday, 'Sommerferien');
});

test('Wetter-Kategorien', () => {
  assert.equal(classify({ wmo: 0, precipMm: 0, precip3hMm: 0, windKmh: 10, gustKmh: 20 }), 'Trocken');
  assert.equal(classify({ wmo: 3, precipMm: 0, precip3hMm: 0.6 }), 'Nass');
  assert.equal(classify({ wmo: 61, precipMm: 0.4 }), 'Regen');
  assert.equal(classify({ wmo: 3, precipMm: 0, snowCm: 0.2 }), 'Schnee');
  assert.equal(classify({ wmo: 63, precipMm: 2, gustKmh: 80 }), 'Sturm');
  assert.equal(classify(null), 'Unbekannt');
});

test('Wilson-Intervall', () => {
  const [lo, hi] = wilson(0, 11);
  assert.equal(lo, 0);
  assert.ok(Math.abs(hi - 0.2588) < 0.001, String(hi));
  assert.ok(Math.abs(wilson(0, 30)[1] - 0.1135) < 0.001);
  assert.ok(Math.abs(wilson(0, 40)[1] - 0.0876) < 0.001);
  const [a, b] = wilson(5, 10);
  assert.ok(a < 0.5 && b > 0.5 && Math.abs(a + b - 1) < 1e-9);
});

test('Bewertung wie Excel', () => {
  const t = DEFAULT_THRESHOLDS;
  assert.equal(bewertung(9, 0.5, t), 'Zu wenig Daten');
  assert.equal(bewertung(11, 0.1, t), 'sehr selten belegt');
  assert.equal(bewertung(11, 0.3, t), 'selten belegt');
  assert.equal(bewertung(11, 0.5, t), 'unauffällig');
  assert.equal(bewertung(11, 0.8, t), 'häufig belegt');
  assert.equal(bewertung(11, 0.95, t), 'nahezu dauerbelegt');
  assert.equal(bewertung(11, 0.75, t), 'unauffällig');
});

function synthRounds(n, stateFn, stepHours = 31) {
  const rounds = [];
  let t = berlinToDate(2026, 1, 5, 7, 0).getTime();
  for (let i = 0; i < n; i++) {
    const iso = isoBerlin(new Date(t));
    rounds.push({ id: 'r' + i, startedAt: iso, complete: true, calendar: calendarInfo(iso), obs: { P01: { s: stateFn(i) } }, deleted: false });
    t += stepHours * 3600000;
  }
  return rounds;
}

test('Freistrecken und Leerstand', () => {
  const rounds = synthRounds(30, i => (i < 5 ? 'B' : 'F'));
  const s = freeStreaks(rounds, 'P01');
  assert.equal(s.current.rounds, 25);
  assert.ok(s.current.days > 28);
  const st = placeStats(rounds, [{ id: 'P01', label: 'P01' }], DEFAULT_THRESHOLDS)[0];
  assert.equal(st.n, 30);
  assert.equal(st.vacancy, 'belegt');
  // Gesperrt (Parkplatzsperre) zählt als nicht nutzbar und unterbricht die Freistrecke
  const rg = synthRounds(10, i => (i === 9 ? 'G' : 'F'));
  assert.equal(freeStreaks(rg, 'P01').current, null);
  const sgp = placeStats(rg, [{ id: 'P01', label: 'P01' }], DEFAULT_THRESHOLDS)[0];
  assert.equal(sgp.quote, 0.1); assert.equal(sgp.G, 1);
  const allG = placeStats(synthRounds(11, () => 'G'), [{ id: 'P01', label: 'P01' }], DEFAULT_THRESHOLDS)[0];
  assert.equal(allG.quote, 1); assert.equal(allG.bewertung, 'nahezu dauerbelegt');
  const r2 = synthRounds(12, i => (i === 11 ? 'B' : 'F'));
  assert.equal(freeStreaks(r2, 'P01').current, null);
  assert.equal(freeStreaks(r2, 'P01').longest.rounds, 11);
  // Lücke von 20 Tagen verhindert „belegt“
  const gap = synthRounds(30, i => (i < 5 ? 'B' : 'F'));
  for (const r of gap.slice(20)) { const t = new Date(new Date(r.startedAt).getTime() + 20 * 86400000); r.startedAt = isoBerlin(t); r.calendar = calendarInfo(r.startedAt); }
  const sg = placeStats(gap, [{ id: 'P01', label: 'P01' }], DEFAULT_THRESHOLDS)[0];
  assert.ok(sg.streak.current.maxGap > 19);
  assert.notEqual(sg.vacancy, 'belegt');
  const cov = coverage(rounds);
  assert.equal(Object.values(cov.matrix).reduce((a, m) => a + Object.values(m).reduce((x, y) => x + y, 0), 0), 30);
});

test('Verschlüsselung: Rundreise, falsche Passphrase, Wechsel', async () => {
  const dek = await generateDEK();
  const meta = await createVaultMeta('korrekt pferd batterie', dek);
  const box = await encryptJSON(dek, { a: 1, text: 'Gehört Minal' });
  assert.ok(!JSON.stringify(box).includes('Minal'));
  const dek2 = await unlockWithPassphrase(meta, 'korrekt pferd batterie');
  assert.deepEqual(await decryptJSON(dek2, box), { a: 1, text: 'Gehört Minal' });
  await assert.rejects(unlockWithPassphrase(meta, 'falsch'));
  const meta2 = await changePassphrase(meta, dek2, 'neue lange passphrase');
  const dek3 = await unlockWithPassphrase(meta2, 'neue lange passphrase');
  assert.deepEqual(await decryptJSON(dek3, box), { a: 1, text: 'Gehört Minal' });
});

test('xlsx schreiben und lesen', async () => {
  assert.equal(colName(0), 'A'); assert.equal(colName(25), 'Z'); assert.equal(colName(26), 'AA'); assert.equal(colName(88), 'CK');
  assert.equal(colIndex('CK3'), 88);
  const bytes = writeXlsx([{ name: 'Test', rows: [['a', 1, { v: 0.5, s: 4 }], [null, 'ä & <x>', true]] }]);
  const r = await readXlsx(bytes);
  assert.deepEqual(r.Test[0], ['a', 1, 0.5]);
  assert.equal(r.Test[1][1], 'ä & <x>');
  assert.equal(r.Test[1][2], true);
});

test('Unklar wird zu Gesperrt', () => {
  const d = defaultData();
  d.rounds = [{ id: 'a', startedAt: '2026-07-16T19:30:00+02:00', obs: { P01: { s: 'U' }, P02: { s: 'F' } } }];
  migrate(d);
  assert.equal(d.rounds[0].obs.P01.s, 'G');
  const c = roundCounts(d.rounds[0], ['P01', 'P02']);
  assert.equal(c.G, 1); assert.equal(c.occ, 0.5);
});

test('Parken: verlässliche Plätze vor nur zeitweise freien', () => {
  const rounds = synthRounds(40, () => 'F');
  for (const r of rounds) {
    r.obs.P02 = { s: r.calendar.window === 'Abend' ? 'F' : 'B' };           // nur abends frei
    r.obs.P03 = { s: r.startedAt === rounds[0].startedAt ? 'B' : 'F' };    // einmal belegt
  }
  const places = ['P01', 'P02', 'P03'].map(id => ({ id, label: id }));
  const rk = parkingRanking(rounds, places, { wd: 1, window: 'Abend', weekend: false });
  assert.deepEqual(rk.map(x => [x.id, x.group]), [['P01', 'immer'], ['P03', 'meist'], ['P02', 'zeitweise']]);
  const morgen = parkingRanking(rounds, places, { wd: 1, window: 'Morgen', weekend: false });
  assert.ok(!morgen.find(x => x.id === 'P02'), 'morgens nie frei -> nicht empfohlen');
});

test('Sync-Zusammenführung', () => {
  const a = defaultData(), b = defaultData();
  a.rounds = [{ id: 'x', updatedAt: '2026-01-01T10:00:00+01:00', note: 'alt' }, { id: 'y', updatedAt: '2026-01-01T10:00:00+01:00' }];
  b.rounds = [{ id: 'x', updatedAt: '2026-01-02T10:00:00+01:00', note: 'neu' }, { id: 'z', updatedAt: '2026-01-01T10:00:00+01:00' }];
  const m = mergeData(a, b);
  assert.equal(m.rounds.length, 3);
  assert.equal(m.rounds.find(r => r.id === 'x').note, 'neu');
});

// ---------- Referenz: echte Excel-Datei (nur lokal, liegt nicht im Repository) ----------
const REF = process.env.PARKPLATZ_XLSX;
test('Referenz: Import der bisherigen Excel-Datei', { skip: !REF || !existsSync(REF) }, async () => {
  const buf = readFileSync(REF);
  const data = defaultData();
  const rep = await importExcel(buf, data, []);
  assert.equal(rep.added, 11);
  assert.equal(rep.notes, 2);
  const rounds = selectRounds(data.rounds, {});
  assert.equal(rounds.length, 11);
  const places = placesByNumber(data);
  const ids = places.map(p => p.id);
  const sum = { B: 0, F: 0, G: 0, U: 0 };
  for (const r of rounds) for (const id of ids) sum[r.obs[id].s]++;
  assert.deepEqual(sum, { B: 455, F: 373, G: 30, U: 0 });
  const ov = overview(rounds, ids);
  const expOcc = rounds.map(r => { let b = 0, n = 0; for (const id of ids) { const x = r.obs[id].s; n++; if (x !== 'F') b++; } return b / n; });
  assert.ok(Math.abs(ov.meanOcc - expOcc.reduce((a, b) => a + b, 0) / expOcc.length) < 1e-9, String(ov.meanOcc));
  const stats = placeStats(rounds, places, DEFAULT_THRESHOLDS);
  const zero = stats.filter(s => s.n >= 10 && s.blocked === 0).map(s => s.id);
  assert.deepEqual(zero, ['P11', 'P12', 'P19', 'P26', 'P32', 'P36', 'P47', 'P55', 'P64', 'P73']);
  for (const s of stats.filter(s => zero.includes(s.id))) assert.ok(Math.abs(s.ci[1] - 0.2588) < 0.001);
  // Plätze ohne Sperre: Quote identisch mit Excel (Blatt Auswertung, Spalte F)
  const sheets = await readXlsx(buf);
  const aw = sheets['Auswertung'];
  for (let r = 3; r < 81; r++) {
    const id = 'P' + String(aw[r][0]).padStart(2, '0');
    const excelQ = aw[r][5];
    const st = stats.find(s => s.id === id);
    if (typeof excelQ === 'number' && st.G === 0) assert.ok(Math.abs(excelQ - st.quote) < 1e-9, id);
  }
  // keine „Zu wenig Daten“ mehr: Gesperrt ist eine Aussage (nicht nutzbar)
  assert.deepEqual(stats.filter(s => s.bewertung === 'Zu wenig Daten').map(s => s.id), []);
  assert.equal(stats.find(s => s.id === 'P40').quote, 1);
  assert.equal(data.places.find(p => p.id === 'P10').note, 'Gehört Minal');
  // erneuter Import erkennt Duplikate
  const rep2 = await importExcel(buf, data, []);
  assert.equal(rep2.added, 0); assert.equal(rep2.skipped, 11);
  // Export lässt sich wieder einlesen und reimportieren
  const out = exportExcel(data);
  const d2 = defaultData();
  const rep3 = await importExcel(out, d2, []);
  assert.equal(rep3.added, 11);
  assert.ok(exportCSV(data).split('\r\n').length === 12);
});
