// Einstellungen, Daten, Sicherheit, Hilfe
import { h, pickFile, shareFile, fmtDateTime, isoBerlin, relTime } from '../util.js';
import { app, page, head, go, toast, confirmBox, backBtn, sheet, ferienFor, isStandalone } from '../app.js';
import { session, saveNow, makeBackup, readBackup, setPassphrase, addFaceId, removeFaceId, wipeAll, lock } from '../store.js';
import { unlockWithPassphrase, prfAvailable, passphraseStrength } from '../crypto.js';
import { importExcel, exportExcel, exportCSV } from '../io.js';
import { syncNow, mergeData } from '../sync.js';
import { geocode } from '../weather.js';
import { LAENDER, calendarInfo } from '../calendar.js';
import { makePlaces, placesByNumber, orderedPlaces, DEFAULT_THRESHOLDS } from '../model.js';

const fileStamp = () => isoBerlin().slice(0, 16).replace('T', '_').replace(':', '-');

export async function importExcelFlow() {
  const file = await pickFile('.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  if (!file) return null;
  try {
    const rep = await importExcel(await file.arrayBuffer(), app.data, ferienFor(app.data.settings.lot.bundesland));
    await saveNow();
    const msg = `${rep.added} Rundgänge importiert${rep.skipped ? `, ${rep.skipped} schon vorhanden` : ''}${rep.notes ? `, ${rep.notes} Bemerkungen` : ''}.`;
    toast(msg, 4000);
    return msg;
  } catch (e) { toast('Import fehlgeschlagen: ' + e.message, 5000); return null; }
}

let syncing = false;
export async function backgroundSync(showToast = false) {
  const d = session.data;
  if (!d?.settings.sync?.token || syncing || !navigator.onLine) return;
  syncing = true;
  try {
    const merged = await syncNow(d, session.dek, session.meta);
    // Daten in place übernehmen (Referenzen in offenen Ansichten bleiben gültig)
    Object.assign(session.data, merged);
    await saveNow();
    if (showToast) toast('Synchronisiert.');
  } catch (e) { if (showToast) toast(e.message, 5000); else console.warn(e); }
  finally { syncing = false; }
}

const item = (label, value, onclick) => h('button', { class: 'list-item', onclick },
  h('span', { class: 'grow' }, label), value != null ? h('span', { class: 'muted small' }, value) : null, h('span', { class: 'chev' }, '›'));

export function settingsView(sub) {
  if (sub === 'ort') return locationView();
  if (sub === 'plaetze') return placesView();
  if (sub === 'schwellen') return thresholdsView();
  if (sub === 'sicherheit') return securityView();
  if (sub === 'daten') return dataView();
  const d = app.data;
  return page('einstellungen',
    head('Einstellungen'),
    h('div', { class: 'section-title' }, 'Studie'),
    h('div', { class: 'list' },
      item('Parkplatz & Wetter-Standort', d.settings.lot.placeName, () => go('einstellungen/ort')),
      item('Plätze, Reihenfolge, Bemerkungen', `${orderedPlaces(d).length} aktiv`, () => go('einstellungen/plaetze')),
      item('Beobachter', d.settings.observers.join(', '), async () => {
        const inp = h('input', { type: 'text', value: d.settings.observers.join(', ') });
        sheet('Beobachter', close => h('div', {}, h('p', { class: 'small muted' }, 'Mit Komma getrennt.'), h('label', { class: 'field' }, inp),
          h('button', { class: 'btn primary block', onclick: () => {
            const list = inp.value.split(',').map(s => s.trim()).filter(Boolean);
            if (!list.length) return;
            d.settings.observers = list; d.settings.updatedAt = isoBerlin(); app.save(); close(); go('einstellungen', true);
          } }, 'Speichern')));
      }),
      item('Schwellen für Bewertung & Leerstand', null, () => go('einstellungen/schwellen')),
      h('label', { class: 'list-item' }, h('span', { class: 'grow' }, 'Unvollständige Rundgänge mitzählen'),
        h('input', { type: 'checkbox', checked: d.settings.includeIncomplete, onchange: e => { d.settings.includeIncomplete = e.target.checked; d.settings.updatedAt = isoBerlin(); app.save(); } }))),
    h('div', { class: 'section-title' }, 'Daten & Sicherheit'),
    h('div', { class: 'list' },
      item('Import, Export, Backup, Sync', d.settings.sync?.lastSync ? 'Sync ' + relTime(d.settings.sync.lastSync) : null, () => go('einstellungen/daten')),
      item('Passphrase, Face ID, Sperre', session.meta?.prf ? 'Face ID an' : null, () => go('einstellungen/sicherheit')),
      h('button', { class: 'list-item', onclick: () => { lock(); location.hash = '#/start'; location.reload(); } }, h('span', { class: 'grow' }, 'Jetzt sperren'))),
    h('div', { class: 'section-title' }, 'App'),
    h('div', { class: 'list' },
      item('Anleitung & Methode', null, () => go('hilfe')),
      item('Nach Updates suchen', 'Version ' + app.version, async () => {
        const reg = await navigator.serviceWorker?.getRegistration();
        if (!reg) { toast('Updates sind nur in der installierten App aktiv.'); return; }
        await reg.update();
        if (reg.waiting || reg.installing) toast('Update wird geladen …'); else toast('Die App ist aktuell.');
      })),
    h('p', { class: 'tiny muted', style: { textAlign: 'center' } }, isStandalone() ? 'Läuft als Home-Bildschirm-App.' : 'Läuft im Browser.'));
}

function sub(title, ...children) {
  return h('div', {}, h('main', { class: 'page' }, backBtn('Einstellungen', 'einstellungen'), head(title), ...children));
}

function locationView() {
  const d = app.data, lot = d.settings.lot;
  const name = h('input', { type: 'text', value: lot.name });
  const lat = h('input', { type: 'number', step: 'any', value: lot.lat });
  const lon = h('input', { type: 'number', step: 'any', value: lot.lon });
  const placeName = h('div', { class: 'small muted' }, lot.placeName || '');
  const land = h('select', {}, Object.entries(LAENDER).map(([k, v]) => h('option', { value: k, selected: lot.bundesland === k }, v)));
  const q = h('input', { type: 'search', placeholder: 'Ort suchen, z. B. Rostock' });
  const results = h('div', { class: 'opts', style: { display: 'grid', gap: '6px', marginTop: '8px' } });
  let pName = lot.placeName;
  const search = async () => {
    results.textContent = 'Suche …';
    try {
      const r = await geocode(q.value.trim());
      results.textContent = r.length ? '' : 'Nichts gefunden.';
      r.forEach(x => results.appendChild(h('button', { class: 'btn small', onclick: () => { lat.value = x.lat; lon.value = x.lon; pName = x.name; placeName.textContent = x.name; results.textContent = ''; } }, x.name)));
    } catch { results.textContent = 'Suche nicht möglich (offline?).'; }
  };
  q.addEventListener('keydown', e => { if (e.key === 'Enter') search(); });
  return sub('Parkplatz & Standort',
    h('div', { class: 'card' },
      h('label', { class: 'field' }, h('span', {}, 'Name des Parkplatzes (erscheint im Bericht)'), name),
      h('label', { class: 'field' }, h('span', {}, 'Bundesland (Feiertage)'), land)),
    h('div', { class: 'card' },
      h('h2', {}, 'Wetter-Standort'),
      h('p', { class: 'small muted' }, 'Das Wetter wird für diese Koordinaten abgefragt. Der Standort des iPhones wird nicht übertragen.'),
      h('button', {
        class: 'btn block', onclick: () => {
          if (!navigator.geolocation) { toast('Standort nicht verfügbar.'); return; }
          navigator.geolocation.getCurrentPosition(p => {
            lat.value = Math.round(p.coords.latitude * 10000) / 10000; lon.value = Math.round(p.coords.longitude * 10000) / 10000;
            pName = 'Standort vom ' + new Date().toLocaleDateString('de-DE'); placeName.textContent = pName;
          }, () => toast('Standort wurde nicht freigegeben.'), { enableHighAccuracy: false, timeout: 10000 });
        }
      }, 'Aktuellen Standort einmalig übernehmen'),
      h('p', { class: 'tiny muted' }, 'Am besten direkt auf dem Parkplatz tippen.'),
      h('div', { class: 'row', style: { marginTop: '8px' } }, h('div', { class: 'grow' }, q), h('button', { class: 'btn small', onclick: search }, 'Suchen')),
      results,
      h('div', { class: 'grid2', style: { marginTop: '12px' } },
        h('label', { class: 'field' }, h('span', {}, 'Breite'), lat), h('label', { class: 'field' }, h('span', {}, 'Länge'), lon)),
      placeName),
    h('button', {
      class: 'btn primary block', onclick: () => {
        const la = parseFloat(lat.value), lo = parseFloat(lon.value);
        if (!(la >= -90 && la <= 90 && lo >= -180 && lo <= 180)) { toast('Koordinaten ungültig.'); return; }
        const changedLand = lot.bundesland !== land.value;
        const moved = la !== lot.lat || lo !== lot.lon;
        let newPlace = lot.placeName;
        if (pName !== lot.placeName) newPlace = pName;
        else if (moved) newPlace = `${la.toFixed(4)}, ${lo.toFixed(4)}`;
        Object.assign(lot, { name: name.value.trim() || 'Parkplatz', lat: la, lon: lo, bundesland: land.value, placeName: newPlace });
        if (changedLand) recomputeCalendar();
        d.settings.updatedAt = isoBerlin();
        app.save(); toast('Gespeichert.'); go('einstellungen', true);
      }
    }, 'Speichern'));
}

function recomputeCalendar() {
  const d = app.data;
  for (const r of d.rounds) {
    if (r.deleted) continue;
    r.calendar = calendarInfo(r.startedAt, d.settings.lot.bundesland, ferienFor(d.settings.lot.bundesland));
    r.updatedAt = isoBerlin();
  }
}

function placesView() {
  const d = app.data;
  const all = placesByNumber(d, true);
  const orderTa = h('textarea', { style: { minHeight: '120px' }, value: orderedPlaces(d).map(p => p.id).join(', ') });
  const inactive = h('input', { type: 'text', value: all.filter(p => !p.active).map(p => p.id).join(', '), placeholder: 'z. B. P40' });
  const cols = h('input', { type: 'number', min: 3, max: 12, value: d.settings.gridColumns });
  const count = h('input', { type: 'number', min: 1, max: 400, value: all.length });
  const save = () => {
    const now = isoBerlin();
    const n = parseInt(count.value, 10);
    if (n > all.length) {
      const extra = makePlaces(n - all.length, all.length + 1);
      d.places.push(...extra);
    }
    const ina = new Set(inactive.value.toUpperCase().split(/[\s,;]+/).filter(Boolean));
    const seq = orderTa.value.toUpperCase().split(/[\s,;]+/).filter(Boolean);
    const known = new Set(d.places.map(p => p.id));
    const bad = seq.filter(x => !known.has(x));
    if (bad.length) { toast('Unbekannte Plätze: ' + bad.slice(0, 5).join(', ')); return; }
    let k = 1;
    const seen = new Set();
    for (const id of seq) { if (seen.has(id)) continue; seen.add(id); const p = d.places.find(x => x.id === id); p.order = k++; p.updatedAt = now; }
    for (const p of placesByNumber(d, true)) if (!seen.has(p.id)) { p.order = k++; p.updatedAt = now; }
    for (const p of d.places) { const a = !ina.has(p.id); if (p.active !== a) { p.active = a; p.updatedAt = now; } }
    d.settings.gridColumns = Math.min(12, Math.max(3, parseInt(cols.value, 10) || 6));
    d.settings.updatedAt = now;
    app.save(); toast('Gespeichert.'); go('einstellungen/plaetze', true);
  };
  return sub('Plätze',
    h('div', { class: 'card' },
      h('h2', {}, 'Rundgang-Reihenfolge'),
      h('p', { class: 'small muted' }, 'So, wie du um den Parkplatz läufst. Plätze, die hier fehlen, kommen am Ende in Nummernfolge.'),
      orderTa,
      h('div', { class: 'btn-row', style: { marginTop: '8px' } },
        h('button', { class: 'btn small', onclick: () => { orderTa.value = all.map(p => p.id).join(', '); } }, 'P01 → Ende'),
        h('button', { class: 'btn small', onclick: () => { orderTa.value = orderTa.value.split(/[\s,;]+/).filter(Boolean).reverse().join(', '); } }, 'Umkehren'))),
    h('div', { class: 'card' },
      h('label', { class: 'field' }, h('span', {}, 'Nicht mehr erfassen (inaktiv)'), inactive),
      h('div', { class: 'grid2' },
        h('label', { class: 'field' }, h('span', {}, 'Anzahl Plätze'), count),
        h('label', { class: 'field' }, h('span', {}, 'Spalten im Raster'), cols))),
    h('button', { class: 'btn primary block', onclick: save }, 'Speichern'),
    h('div', { class: 'section-title' }, 'Bemerkungen je Platz'),
    h('div', { class: 'list' }, all.map(p => item(p.label + (p.active ? '' : ' (inaktiv)'), p.note || '–', () => go('platz/' + p.id)))));
}

function thresholdsView() {
  const d = app.data, t = d.settings.thresholds, w = d.settings.weather;
  const num = (obj, key, label, { pct = false, step = 1 } = {}) => {
    const inp = h('input', { type: 'number', step: pct ? 1 : step, value: pct ? Math.round(obj[key] * 100) : obj[key] });
    inp.addEventListener('change', () => { const v = parseFloat(inp.value); if (!Number.isFinite(v)) return; obj[key] = pct ? v / 100 : v; d.settings.updatedAt = isoBerlin(); app.save(); });
    return h('label', { class: 'field' }, h('span', {}, label + (pct ? ' (%)' : '')), inp);
  };
  return sub('Schwellen',
    h('div', { class: 'card' }, h('h2', {}, 'Bewertung (wie Excel-Dashboard)'),
      num(t, 'minObs', 'Mindestens auswertbare Beobachtungen'),
      h('div', { class: 'grid2' }, num(t, 'verySeldom', 'sehr selten unter', { pct: true }), num(t, 'seldom', 'selten unter', { pct: true })),
      h('div', { class: 'grid2' }, num(t, 'often', 'häufig über', { pct: true }), num(t, 'almostAlways', 'nahezu dauerbelegt über', { pct: true }))),
    h('div', { class: 'card' }, h('h2', {}, 'Leerstand'),
      h('div', { class: 'grid2' }, num(t, 'vacancyDays', 'Freistrecke mind. Tage'), num(t, 'vacancyRounds', 'Freistrecke mind. Rundgänge')),
      h('div', { class: 'grid2' }, num(t, 'vacancyPerWindow', 'je Zeitfenster mind.'), num(t, 'vacancyMaxGap', 'größte Lücke höchstens Tage')),
      num(t, 'suspectUpper', 'Verdacht: Obergrenze unter', { pct: true })),
    h('div', { class: 'card' }, h('h2', {}, 'Wetter-Einordnung'),
      h('div', { class: 'grid2' }, num(w, 'stormGustKmh', 'Sturm ab Böen km/h'), num(w, 'stormWindKmh', 'Sturm ab Wind km/h')),
      h('div', { class: 'grid2' }, num(w, 'minPrecipMm', 'Niederschlag ab mm', { step: 0.1 }), num(w, 'wetHours', '„Nass“: Regen in letzten … Std.'))),
    h('button', { class: 'btn block', onclick: async () => {
      if (!await confirmBox('Alle Schwellen auf die Standardwerte setzen?')) return;
      d.settings.thresholds = { ...DEFAULT_THRESHOLDS }; app.save(); go('einstellungen/schwellen', true);
    } }, 'Standardwerte'));
}

function securityView() {
  const d = app.data;
  const cur = h('input', { type: 'password', placeholder: 'Aktuelle Passphrase', autocomplete: 'current-password' });
  const n1 = h('input', { type: 'password', placeholder: 'Neue Passphrase (mind. 12 Zeichen)', autocomplete: 'new-password' });
  const n2 = h('input', { type: 'password', placeholder: 'Neue Passphrase wiederholen', autocomplete: 'new-password' });
  const lockMin = h('select', { onchange: e => { d.settings.lockMinutes = +e.target.value; app.save(); } },
    [2, 5, 10, 30, 60].map(m => h('option', { value: m, selected: d.settings.lockMinutes === m }, `${m} Minuten`)));
  const hasPrf = !!session.meta?.prf;
  return sub('Sicherheit',
    h('div', { class: 'card' }, h('h2', {}, 'Automatisch sperren nach'), lockMin,
      h('p', { class: 'tiny muted' }, 'Ohne Bedienung. Ein laufender Rundgang bleibt erhalten.')),
    h('div', { class: 'card' }, h('h2', {}, 'Face ID'),
      h('p', { class: 'small muted' }, hasPrf ? 'Aktiv. Die Passphrase funktioniert weiterhin.' : 'Entsperren per Face ID über einen Passkey (iOS 18 oder neuer).'),
      hasPrf ? h('button', { class: 'btn block', onclick: async () => { await removeFaceId(); toast('Face ID entfernt.'); go('einstellungen/sicherheit', true); } }, 'Face ID entfernen')
        : h('button', { class: 'btn block', disabled: !prfAvailable(), onclick: async () => {
          try { await addFaceId(); toast('Face ID eingerichtet.'); go('einstellungen/sicherheit', true); }
          catch (e) { toast(e.name === 'NotAllowedError' ? 'Abgebrochen.' : e.message, 5000); }
        } }, 'Face ID einrichten')),
    h('div', { class: 'card' }, h('h2', {}, 'Passphrase ändern'),
      h('label', { class: 'field' }, cur), h('label', { class: 'field' }, n1), h('label', { class: 'field' }, n2),
      h('button', { class: 'btn primary block', onclick: async e => {
        if (n1.value.length < 12) { toast('Mindestens 12 Zeichen.'); return; }
        if (n1.value !== n2.value) { toast('Neue Passphrasen stimmen nicht überein.'); return; }
        if (passphraseStrength(n1.value) < 50 && !await confirmBox('Die neue Passphrase ist eher schwach. Trotzdem verwenden?')) return;
        e.target.disabled = true;
        try { await unlockWithPassphrase(session.meta, cur.value); }
        catch { toast('Aktuelle Passphrase ist falsch.'); e.target.disabled = false; return; }
        await setPassphrase(n1.value);
        toast('Passphrase geändert. Ältere Backups behalten die alte Passphrase.', 5000); go('einstellungen', true);
      } }, 'Ändern')),
    h('div', { class: 'card' }, h('h2', {}, 'Alles löschen'),
      h('p', { class: 'small muted' }, 'Entfernt alle Daten und Schlüssel von diesem Gerät.'),
      h('button', { class: 'btn danger block', onclick: async () => {
        if (!await confirmBox('Wirklich alle Rundgänge und Einstellungen von diesem iPhone löschen?', { ok: 'Weiter', danger: true })) return;
        if (!await confirmBox('Letzte Rückfrage: Ohne Backup sind die Daten endgültig weg.', { ok: 'Endgültig löschen', danger: true })) return;
        await wipeAll(); location.hash = '#/start'; location.reload();
      } }, 'Alle Daten löschen')));
}

function dataView() {
  const d = app.data;
  const sc = d.settings.sync || {};
  const owner = h('input', { type: 'text', value: sc.owner || 'ChessJoke27', autocapitalize: 'off', autocorrect: 'off' });
  const repo = h('input', { type: 'text', value: sc.repo || 'parkplatz-daten', autocapitalize: 'off', autocorrect: 'off' });
  const token = h('input', { type: 'password', value: sc.token || '', placeholder: 'github_pat_…', autocomplete: 'off' });
  return sub('Daten',
    h('div', { class: 'card' }, h('h2', {}, 'Excel'),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn', onclick: () => importExcelFlow() }, 'Importieren'),
        h('button', { class: 'btn', onclick: () => shareFile(`Parkplatzstudie_${fileStamp()}.xlsx`, exportExcel(d), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') }, 'Excel-Export'),
        h('button', { class: 'btn', onclick: () => shareFile(`Parkplatzstudie_${fileStamp()}.csv`, exportCSV(d), 'text/csv') }, 'CSV')),
      h('p', { class: 'tiny muted' }, 'Import liest das Blatt „Erfassung“ und „Bemerkungen“. Schon vorhandene Rundgänge (gleiches Datum und Uhrzeit) werden übersprungen. Exporte sind unverschlüsselt.')),
    h('div', { class: 'card' }, h('h2', {}, 'Verschlüsseltes Backup'),
      h('p', { class: 'small muted' }, d.settings.lastBackupAt ? `Letztes Backup: ${fmtDateTime(d.settings.lastBackupAt)}` : 'Noch kein Backup erstellt.'),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn primary', onclick: async () => {
          const ok = await shareFile(`Parkplatzstudie_${fileStamp()}.parkplatz`, await makeBackup(), 'application/json');
          if (ok) { d.settings.lastBackupAt = isoBerlin(); app.save(); }
        } }, 'Backup sichern'),
        h('button', { class: 'btn', onclick: mergeBackup }, 'Backup einspielen')),
      h('p', { class: 'tiny muted' }, 'Über das Teilen-Menü z. B. „In Dateien sichern“ → iCloud Drive. Öffnen nur mit der Passphrase. Einspielen führt die Daten zusammen, nichts wird überschrieben.')),
    h('div', { class: 'card' }, h('h2', {}, 'Synchronisation über GitHub (optional)'),
      h('p', { class: 'small muted' }, 'Speichert eine verschlüsselte Datei in einem privaten Repository. So bleiben die Daten auch erhalten, wenn das iPhone verloren geht, und Anna kann mit eigenem Gerät mitmachen.'),
      h('details', { class: 'small' }, h('summary', {}, 'Einrichtung (einmalig, 3 Minuten)'),
        h('ol', { class: 'steps' },
          h('li', {}, 'Auf github.com ein neues privates Repository anlegen, z. B. „parkplatz-daten“.'),
          h('li', {}, 'Settings → Developer settings → Fine-grained tokens → Generate new token.'),
          h('li', {}, 'Repository access: „Only select repositories“ → nur „parkplatz-daten“.'),
          h('li', {}, 'Permissions → Repository → Contents: „Read and write“. Ablauf z. B. 1 Jahr.'),
          h('li', {}, 'Token hier einfügen und „Speichern & synchronisieren“ tippen.'))),
      h('div', { class: 'grid2', style: { marginTop: '10px' } },
        h('label', { class: 'field' }, h('span', {}, 'Benutzer'), owner), h('label', { class: 'field' }, h('span', {}, 'Repository'), repo)),
      h('label', { class: 'field' }, h('span', {}, 'Token (wird verschlüsselt gespeichert)'), token),
      sc.lastSync ? h('p', { class: 'tiny muted' }, 'Zuletzt synchronisiert: ' + fmtDateTime(sc.lastSync)) : null,
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn primary', onclick: async e => {
          if (!token.value.trim()) { toast('Bitte ein Token eintragen.'); return; }
          d.settings.sync = { ...(d.settings.sync || {}), owner: owner.value.trim(), repo: repo.value.trim(), path: 'parkplatz.sync.json', token: token.value.trim() };
          await saveNow(); e.target.disabled = true;
          await backgroundSync(true); e.target.disabled = false; go('einstellungen/daten', true);
        } }, 'Speichern & synchronisieren'),
        sc.token ? h('button', { class: 'btn', onclick: async () => { d.settings.sync = null; await saveNow(); toast('Synchronisation ausgeschaltet.'); go('einstellungen/daten', true); } }, 'Ausschalten') : null)),
    h('div', { class: 'card' }, h('h2', {}, 'Kalender neu berechnen'),
      h('p', { class: 'small muted' }, 'Wochentag, Zeitfenster, Feiertage und Ferien aller Rundgänge neu bestimmen (z. B. nach Änderung der Ferientermine).'),
      h('button', { class: 'btn block', onclick: () => { recomputeCalendar(); app.save(); toast('Neu berechnet.'); } }, 'Neu berechnen')));
}

async function mergeBackup() {
  const file = await pickFile('.parkplatz,application/json,.json');
  if (!file) return;
  const pass = h('input', { type: 'password', placeholder: 'Passphrase der Sicherung' });
  sheet('Backup einspielen', close => h('div', {}, h('p', { class: 'small muted' }, file.name), h('label', { class: 'field' }, pass),
    h('button', { class: 'btn primary block', onclick: async () => {
      try {
        const { data } = await readBackup(await file.text(), pass.value);
        const before = session.data.rounds.length;
        Object.assign(session.data, mergeData(session.data, data));
        await saveNow(); close();
        toast(`Zusammengeführt: ${session.data.rounds.length - before} neue Rundgänge.`);
      } catch { toast('Passphrase falsch oder Datei beschädigt.'); }
    } }, 'Einspielen')));
}

export function helpView() {
  const rules = [
    ['Pro Rundgang alle Plätze erfassen.', 'Sonst entsteht eine Auswahlverzerrung zugunsten auffälliger Plätze. Unvollständige Rundgänge zählen standardmäßig nicht.'],
    ['Datum, Uhrzeit, Wochentag, Zeitfenster und Wetter setzt die App selbst.', 'So lassen sich Tageszeiten, Wochentage und Wetter getrennt vergleichen.'],
    ['Belegt, Frei oder Gesperrt wählen.', 'Gesperrt heißt: Parkplatzsperre aufgestellt, also kein Auto, aber man kann dort nicht parken. Für die Auswertung zählt Gesperrt deshalb wie belegt (nicht nutzbar).'],
    ['Möglichst wechselnde Uhrzeiten nutzen: morgens, tagsüber, abends und nachts.', 'Messungen zu nur einer Uhrzeit verzerren die tatsächliche Nutzung. Die App zeigt die größte Lücke auf dem Startbildschirm.'],
    ['Auch Wochenenden, Ferien und typische Arbeitstage erfassen.', 'Die Nutzung kann stark vom Wochentag und von Ferienzeiten abhängen.'],
    ['Vor Schlussfolgerungen genug Rundgänge sammeln.', 'Bei 0 von 11 belegt liegt die wahre Quote nur mit 95 % Sicherheit unter 26 %. Erst bei 0 von 30 liegt die Grenze bei etwa 11 %.'],
    ['Notizen nur für Besonderheiten wie Sperrungen, Baustellen oder schlechte Sicht.', 'Solche Umstände können spätere Ausreißer erklären.']
  ];
  return h('div', {}, h('main', { class: 'page' }, backBtn('Zurück', 'einstellungen'), head('Anleitung & Methode'),
    h('div', { class: 'card' }, h('h2', {}, 'Rundgang'),
      h('ol', { class: 'steps small' },
        h('li', {}, '„Rundgang starten“ tippen.'),
        h('li', {}, 'Für jeden Platz einmal tippen: große grüne Fläche = Frei, große rote Fläche = Belegt. Oder wischen: nach links Frei, nach rechts Belegt.'),
        h('li', {}, '„Zurück“ macht den letzten Tipp rückgängig. „Raster“ zeigt alle Plätze zum Korrigieren.'),
        h('li', {}, 'Nach dem letzten Platz erscheint die Zusammenfassung. „Speichern“ – fertig.'))),
    h('div', { class: 'list' }, rules.map(([a, b], i) => h('div', { class: 'list-item', style: { alignItems: 'flex-start' } },
      h('strong', { class: 'num', style: { width: '18px' } }, i + 1), h('div', {}, h('div', {}, a), h('div', { class: 'small muted' }, b))))),
    h('div', { class: 'card info small' }, 'Hinweis: Die Auswertung dokumentiert beobachtete Belegung, nicht automatisch die rechtliche Ungültigkeit einer Parkerlaubnis. Für einen formalen Antrag gelten die Kriterien von Vermieter oder Vergabestelle.'),
    h('div', { class: 'card small' }, h('h2', {}, 'Datenschutz & Sicherheit'),
      h('p', { class: 'muted' }, 'Alle Daten liegen verschlüsselt (AES-256-GCM, Schlüssel aus der Passphrase per PBKDF2 mit 600 000 Runden) auf diesem Gerät. Der Code der App ist öffentlich, enthält aber keine Daten. Ans Internet gehen nur die Koordinaten des Parkplatzes (für das Wetter) und – falls eingerichtet – die verschlüsselte Sync-Datei. Kennzeichen und Personen werden nicht erfasst.'))));
}
