// Startbildschirm
import { h, fmtPct, relTime, fmtTime, fmtDate, DAY_MS, isoBerlin } from '../util.js';
import { app, page, go, confirmBox, toast } from '../app.js';
import { orderedPlaces, placesByNumber } from '../model.js';
import { selectRounds, overview, coverage, placeStats, roundCounts, parkingRanking, slotOf } from '../analysis.js';
import { calendarInfo } from '../calendar.js';
import { fetchCurrent, fetchHistoric, weatherText } from '../weather.js';
import { WEEKDAYS } from '../calendar.js';
import { startRound, finalizeRound, directionLabel } from './round.js';

let weatherCache = null, weatherAt = 0, backfillDone = false;

async function backfillWeather() {
  if (backfillDone || !navigator.onLine) return;
  backfillDone = true;
  const d = app.data;
  const todo = d.rounds.filter(r => !r.deleted && r.weather?.category === 'Unbekannt' && r.weather?.source === 'auto'
    && Date.now() - new Date(r.startedAt) > 3600000).slice(0, 10);
  let n = 0;
  for (const r of todo) {
    const w = await fetchHistoric(d.settings.lot.lat, d.settings.lot.lon, r.startedAt, d.settings.weather);
    if (w) { r.weather = w; r.updatedAt = isoBerlin(); n++; }
  }
  if (n) { app.save(); toast(`Wetter für ${n} Rundgang${n > 1 ? 'gänge' : ''} nachgetragen.`); }
}

export function startView() {
  const d = app.data;
  const ids = orderedPlaces(d).map(p => p.id);
  const rounds = selectRounds(d.rounds, { includeIncomplete: d.settings.includeIncomplete });
  const ov = overview(rounds, ids);
  const cov = coverage(rounds);
  const stats = placeStats(rounds, placesByNumber(d), d.settings.thresholds);
  const vacB = stats.filter(s => s.vacancy === 'belegt').length;
  const vacV = stats.filter(s => s.vacancy === 'verdacht').length;
  const last = d.rounds.filter(r => !r.deleted).sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt))[0];

  const wEl = h('span', {}, weatherCache ? weatherText(weatherCache) : 'Wetter wird geladen …');
  if (Date.now() - weatherAt > 10 * 60000) {
    fetchCurrent(d.settings.lot.lat, d.settings.lot.lon, d.settings.weather).then(w => {
      weatherAt = Date.now(); weatherCache = w;
      wEl.textContent = w ? weatherText(w) : 'Wetter nicht erreichbar (offline?)';
    });
  }
  setTimeout(backfillWeather, 1500);

  const ar = d.activeRound;
  const arCard = ar ? h('div', { class: 'card warn' },
    h('h2', {}, 'Unterbrochener Rundgang'),
    h('p', { class: 'muted small', style: { margin: '0 0 10px' } },
      `Begonnen ${fmtDate(ar.startedAt)}, ${fmtTime(ar.startedAt)} · ${ids.filter(id => ar.obs[id]).length} von ${ids.length} Plätzen erfasst`),
    h('div', { class: 'btn-row' },
      h('button', { class: 'btn primary', onclick: () => go('rundgang') }, 'Fortsetzen'),
      h('button', { class: 'btn', onclick: () => finalizeRound(false) }, 'Unvollständig speichern'),
      h('button', {
        class: 'btn', onclick: async () => {
          if (await confirmBox('Diesen Rundgang verwerfen?', { ok: 'Verwerfen', danger: true })) { d.activeRound = null; app.saveNow(); go('start', true); }
        }
      }, 'Verwerfen'))) : null;

  const lc = last ? roundCounts(last, ids) : null;
  const reminders = [];
  if (/\(Standard\)/.test(d.settings.lot.placeName || '')) {
    reminders.push(h('button', { class: 'card info list-item', style: { display: 'block' }, onclick: () => go('einstellungen/ort') },
      h('strong', {}, 'Standort für das Wetter festlegen'),
      h('div', { class: 'small muted' }, 'Aktuell wird das Wetter für Rostock-Mitte abgefragt. Tippen, um den Parkplatz zu setzen.')));
  }
  const lastBackup = d.settings.lastBackupAt ? new Date(d.settings.lastBackupAt).getTime() : 0;
  if (!d.settings.sync?.token && d.rounds.length && Date.now() - lastBackup > 14 * DAY_MS) {
    reminders.push(h('button', { class: 'card warn list-item', style: { display: 'block' }, onclick: () => go('einstellungen/daten') },
      h('strong', {}, lastBackup ? `Letztes Backup ${relTime(d.settings.lastBackupAt)}` : 'Noch kein Backup'),
      h('div', { class: 'small muted' }, 'Die Daten liegen nur auf diesem iPhone. Eine verschlüsselte Sicherung in iCloud Drive dauert 10 Sekunden.')));
  }

  return page('start',
    h('header', { class: 'page-head' }, h('div', {},
      h('h1', {}, 'Parkplatzstudie'),
      h('div', { class: 'sub' }, `${d.settings.lot.name} · ${ids.length} Plätze`))),
    arCard,
    ar ? null : h('button', { class: 'btn-start', onclick: startRound }, 'Rundgang starten', h('small', {}, wEl)),
    ar ? null : h('div', { class: 'seg', role: 'group', 'aria-label': 'Laufrichtung' },
      [false, true].map(rev => h('button', {
        class: !!d.settings.reverseDirection === rev ? 'on' : '',
        onclick: () => { d.settings.reverseDirection = rev; app.save(); go('start', true); }
      }, (rev ? '↓ ' : '↑ ') + directionLabel(rev)))),
    ar ? h('div', { class: 'card tight small muted' }, wEl) : null,
    rounds.length ? (() => {
      const now = slotOf(calendarInfo(isoBerlin(), d.settings.lot.bundesland));
      const top = parkingRanking(rounds, placesByNumber(d), now).slice(0, 3);
      return h('button', { class: 'card list-item', style: { display: 'block' }, onclick: () => { app.analysisTab = 'parken'; app.parkSlot = null; go('auswertung'); } },
        h('div', { class: 'small muted' }, `Jetzt am sichersten frei (${WEEKDAYS[now.wd]}, ${now.window})`),
        top.length ? h('div', { class: 'row', style: { gap: '14px', marginTop: '4px' } }, top.map(x => h('span', {},
          h('strong', {}, x.label), h('span', { class: 'small muted num' }, x.group === 'immer' ? ' immer frei' : ` ${fmtPct(x.free)} frei`))))
          : h('div', { class: 'small' }, 'Kein verlässlich freier Platz bekannt.'));
    })() : null,
    ...reminders,
    h('div', { class: 'kpis' },
      h('div', { class: 'kpi' }, h('div', { class: 'v' }, ov.count), h('div', { class: 'l' }, 'Rundgänge')),
      h('div', { class: 'kpi' }, h('div', { class: 'v' }, fmtPct(ov.meanOcc)), h('div', { class: 'l' }, 'mittlere Auslastung')),
      h('div', { class: 'kpi', onclick: () => { app.analysisTab = 'leerstand'; go('auswertung'); } },
        h('div', { class: 'v', style: { color: vacB ? 'var(--frei)' : null } }, `${vacB} / ${vacV}`),
        h('div', { class: 'l' }, 'Leerstand belegt / Verdacht')),
      h('div', { class: 'kpi' }, h('div', { class: 'v', style: { fontSize: '1.15rem' } }, last ? relTime(last.startedAt) : '–'),
        h('div', { class: 'l' }, last ? `letzter Rundgang · ${fmtPct(lc.occ)} belegt` : 'noch kein Rundgang'))),
    cov.gap ? h('button', { class: 'card list-item', style: { display: 'block' }, onclick: () => { app.analysisTab = 'abdeckung'; go('auswertung'); } },
      h('div', { class: 'small muted' }, 'Größte Lücke in der Abdeckung'),
      h('strong', {}, `${WEEKDAYS[cov.gap.wd]} · ${cov.gap.window}`),
      h('span', { class: 'muted' }, ` – bisher ${cov.gap.count} Rundg${cov.gap.count === 1 ? 'ang' : 'änge'}`),
      h('div', { class: 'tiny muted', style: { marginTop: '4px' } }, 'Verschiedene Tageszeiten und Wochentage machen die Auswertung belastbar.')) : null,
    h('p', { class: 'tiny muted', style: { textAlign: 'center', marginTop: '18px' } },
      h('a', { href: '#/hilfe' }, 'Anleitung & Methode'), ' · Version ' + app.version)
  );
}
