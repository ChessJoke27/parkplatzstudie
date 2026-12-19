// Rundgang: ein Tipp pro Platz.
import { h, clear, isoBerlin, fmtTime, fmtPct, relTime } from '../util.js';
import { app, go, sheet, choose, confirmBox, askText, toast, haptic, ferienFor } from '../app.js';
import { newRound, orderedPlaces, placesByNumber, STATES } from '../model.js';
import { calendarInfo } from '../calendar.js';
import { fetchCurrent, WEATHER_CATS, weatherText } from '../weather.js';
import { roundCounts } from '../analysis.js';
import { backgroundSync } from './settings.js';

let cursor = 0, undoStack = [], mode = 'card', wakeLock = null;

async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { wakeLock = null; }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && app.current === 'rundgang') keepAwake(true);
});

export function startRound() {
  const d = app.data;
  const startedAt = isoBerlin();
  const r = newRound({
    observer: d.settings.lastObserver || d.settings.observers[0],
    calendar: calendarInfo(startedAt, d.settings.lot.bundesland, ferienFor(d.settings.lot.bundesland)),
    weather: { category: 'Unbekannt', source: 'auto', pending: true },
    startedAt
  });
  r.reverse = !!d.settings.reverseDirection;
  d.activeRound = r;
  cursor = 0; undoStack = []; mode = 'card';
  app.saveNow();
  go('rundgang');
  refreshWeather(r);
}

function refreshWeather(r) {
  const d = app.data;
  fetchCurrent(d.settings.lot.lat, d.settings.lot.lon, d.settings.weather).then(w => {
    const cur = app.data?.activeRound;
    if (!cur || cur.id !== r.id || cur.weather.source === 'manuell') return;
    cur.weather = w || { category: 'Unbekannt', source: 'auto' };
    app.save();
    const chip = document.getElementById('wchip');
    if (chip) chip.textContent = cur.weather.category + (cur.weather.tempC != null ? ` · ${Math.round(cur.weather.tempC)}°` : '');
    applyNight(cur);
  });
}

function applyNight(r) {
  const el = document.querySelector('.round');
  if (!el) return;
  const hr = +fmtTime(new Date()).slice(0, 2), mo = new Date().getMonth() + 1;
  const darkGuess = r.weather?.isDay == null && (mo <= 2 || mo >= 11 ? hr >= 17 || hr < 8 : mo <= 3 || mo >= 10 ? hr >= 19 || hr < 7 : hr >= 21 || hr < 5);
  const night = r.weather?.isDay === false || r.calendar?.window === 'Nacht' || darkGuess;
  el.classList.toggle('night', night);
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = night ? '#050505' : '#f4f3ef';
}

function order(r) {
  const ids = orderedPlaces(app.data).map(p => p.id);
  return r?.reverse ? ids.reverse() : ids;
}
/** Text für die Laufrichtung, z. B. „P78 → P01“ */
export function directionLabel(reverse) {
  const ids = orderedPlaces(app.data).map(p => p.label);
  if (!ids.length) return '';
  return reverse ? `${ids[ids.length - 1]} → ${ids[0]}` : `${ids[0]} → ${ids[ids.length - 1]}`;
}
function nextMissing(ids, obs, from) {
  for (let k = 0; k < ids.length; k++) {
    const i = (from + k) % ids.length;
    if (!obs[ids[i]]) return i;
  }
  return -1;
}

export function roundView() {
  const d = app.data;
  const r = d.activeRound;
  if (!r) { go('start', true); return null; }
  app.roundActive = true;
  keepAwake(true);
  const ids = order(r);
  const placeMap = new Map(d.places.map(p => [p.id, p]));
  if (cursor >= ids.length || r.obs[ids[cursor]]) {
    const m = nextMissing(ids, r.obs, cursor < ids.length ? cursor : 0);
    cursor = m < 0 ? 0 : m;
  }

  const root = h('div', { class: 'round' });
  const flash = h('div', { class: 'flash' });

  const doneCount = () => ids.filter(id => r.obs[id]).length;

  function record(state) {
    const id = ids[cursor];
    undoStack.push({ id, prev: r.obs[id] || null, cursor });
    r.obs[id] = { s: state, t: isoBerlin(), ...(r.obs[id]?.note ? { note: r.obs[id].note } : {}) };
    r.updatedAt = isoBerlin();
    app.save();
    haptic();
    flash.className = 'flash st-' + state;
    void flash.offsetWidth;
    flash.classList.add('go');
    const m = nextMissing(ids, r.obs, (cursor + 1) % ids.length);
    if (m < 0) { finish(); return; }
    cursor = m;
    draw(true);
  }
  function undo() {
    const u = undoStack.pop();
    if (!u) { toast('Nichts zum Rückgängigmachen.'); return; }
    if (u.prev) r.obs[u.id] = u.prev; else delete r.obs[u.id];
    cursor = ids.indexOf(u.id);
    r.updatedAt = isoBerlin();
    app.save();
    draw(true);
  }
  function finish() { app.saveNow(); go('abschluss'); }

  async function exitMenu() {
    const n = doneCount();
    const v = await choose('Rundgang', [
      ['pause', 'Pausieren – später fortsetzen'],
      ['incomplete', `Als unvollständig speichern (${n}/${ids.length})`],
      ['discard', 'Rundgang verwerfen']
    ]);
    if (v === 'pause') { app.roundActive = false; keepAwake(false); app.saveNow(); go('start'); }
    if (v === 'incomplete') { finalizeRound(false); }
    if (v === 'discard' && await confirmBox('Alle Tipps dieses Rundgangs werden gelöscht.', { ok: 'Verwerfen', danger: true })) {
      d.activeRound = null; app.roundActive = false; keepAwake(false); app.saveNow(); go('start');
    }
  }

  async function pickWeather() {
    const v = await choose('Wetter', WEATHER_CATS, r.weather?.category);
    if (!v) return;
    r.weather = { ...(r.weather || {}), category: v, source: 'manuell', pending: false };
    app.save(); draw();
  }
  async function pickObserver() {
    const v = await choose('Beobachter', d.settings.observers, r.observer);
    if (!v) return;
    r.observer = v; d.settings.lastObserver = v; app.save(); draw();
  }
  function flipDirection() {
    const current = ids[cursor];
    r.reverse = !r.reverse;
    d.settings.reverseDirection = r.reverse;
    r.updatedAt = isoBerlin();
    app.save();
    const newIds = order(r);
    cursor = Math.max(0, newIds.indexOf(current));
    toast('Richtung: ' + directionLabel(r.reverse));
    go('rundgang', true);
  }

  async function noteForCurrent() {
    const id = ids[cursor];
    const cur = r.obs[id]?.note || '';
    const t = await askText(`Notiz zu ${placeMap.get(id)?.label || id}`, { value: cur, placeholder: 'z. B. Wohnwagen, Laub, Baustelle', hint: 'Gilt nur für diese Beobachtung. Feste Hinweise zum Platz in der Platz-Ansicht.' });
    if (t === null) return;
    r.obs[id] = { ...(r.obs[id] || {}), note: t };
    if (!r.obs[id].s) { r.obsNotes = { ...(r.obsNotes || {}), [id]: t }; delete r.obs[id]; }
    app.save(); draw();
  }

  function stripEl() {
    const strip = h('div', { class: 'strip', style: { gridTemplateColumns: `repeat(${ids.length}, 1fr)` }, onclick: () => { mode = 'grid'; draw(); } });
    ids.forEach((id, i) => {
      const s = r.obs[id]?.s;
      strip.appendChild(h('i', { class: (s ? 'st-' + s : '') + (i === cursor && mode === 'card' ? ' cur' : '') }));
    });
    return strip;
  }

  function headEl() {
    const w = r.weather || {};
    return h('div', { class: 'round-head' },
      h('button', { class: 'x', onclick: exitMenu, 'aria-label': 'Rundgang-Menü' }, '✕'),
      h('div', { class: 'meta' },
        h('button', { onclick: () => toast(`Start ${fmtTime(r.startedAt)} · ${r.calendar.weekday} · ${r.calendar.window}${r.calendar.holiday ? ' · ' + r.calendar.holiday : ''}${r.calendar.schoolHoliday ? ' · ' + r.calendar.schoolHoliday : ''}`) }, `${fmtTime(r.startedAt)} · ${r.calendar.window}`),
        h('button', { id: 'wchip', onclick: pickWeather }, w.pending ? 'Wetter …' : w.category + (w.tempC != null ? ` · ${Math.round(w.tempC)}°` : '')),
        h('button', { onclick: pickObserver }, r.observer),
        h('button', { onclick: flipDirection, 'aria-label': 'Laufrichtung umkehren' }, (r.reverse ? '↓ ' : '↑ ') + directionLabel(r.reverse))),
      h('div', { class: 'count' }, `${doneCount()}/${ids.length}`));
  }

  function cardEl(animate) {
    const id = ids[cursor];
    const p = placeMap.get(id);
    const obsNote = r.obs[id]?.note || r.obsNotes?.[id];
    const label = h('div', { class: 'place-label' + (animate ? ' slide' : '') },
      h('div', { class: 'id' }, p?.label || id),
      h('div', { class: 'note' }, [p?.note, obsNote ? '✎ ' + obsNote : null].filter(Boolean).join(' · ')),
      r.obs[id] ? h('div', { class: 'prev' }, 'bereits erfasst: ' + STATES[r.obs[id].s].label + ' – Tipp überschreibt') : null);
    const big = h('div', { class: 'big' },
      h('button', { class: 'frei', onclick: () => record('F'), 'aria-label': 'Frei' }, h('span', { class: 'sym' }, '✓'), 'Frei'),
      h('button', { class: 'belegt', onclick: () => record('B'), 'aria-label': 'Belegt' }, h('span', { class: 'sym' }, '●'), 'Belegt'));
    // Wischen: links = Frei, rechts = Belegt
    let sx = 0, sy = 0;
    big.addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    big.addEventListener('touchend', e => {
      const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 70 && Math.abs(dy) < 60) record(dx < 0 ? 'F' : 'B');
    });
    const small = h('div', { class: 'small-actions' },
      h('button', { class: 'g', onclick: () => record('G') }, h('span', { class: 'sym' }, '✕'), 'Gesperrt'),
      h('button', { class: 'u', onclick: () => record('U') }, h('span', { class: 'sym' }, '?'), 'Unklar'),
      h('button', { onclick: undo }, h('span', { class: 'sym' }, '↶'), 'Zurück'),
      h('button', { onclick: noteForCurrent }, h('span', { class: 'sym' }, '✎'), 'Notiz'));
    return [label, big, small];
  }

  function gridEl() {
    const cols = d.settings.gridColumns || 6;
    const places = placesByNumber(d);
    const grid = h('div', { class: 'grid', style: { gridTemplateColumns: `repeat(${cols}, 1fr)` } });
    for (const p of places) {
      const s = r.obs[p.id]?.s;
      grid.appendChild(h('button', {
        class: `tile ${s ? 'st-' + s : 'st-none'}${ids[cursor] === p.id ? ' cur' : ''}${p.note ? ' has-note' : ''}`,
        onclick: async () => {
          const v = await choose(p.label + (p.note ? ` – ${p.note}` : ''), [
            ['F', '✓ Frei'], ['B', '● Belegt'], ['G', '✕ Gesperrt'], ['U', '? Unklar'],
            ...(s ? [['clear', 'Eintrag entfernen']] : []), ['here', 'Hier im Karten-Modus weitermachen']
          ], s);
          if (!v) return;
          if (v === 'here') { cursor = ids.indexOf(p.id); mode = 'card'; draw(); return; }
          undoStack.push({ id: p.id, prev: r.obs[p.id] || null, cursor });
          if (v === 'clear') delete r.obs[p.id];
          else r.obs[p.id] = { ...(r.obs[p.id] || {}), s: v, t: isoBerlin() };
          r.updatedAt = isoBerlin(); app.save(); haptic(); draw();
        }
      }, p.label, s ? h('span', { class: 's' }, STATES[s].label) : null));
    }
    const allDone = doneCount() === ids.length;
    return [
      h('div', { style: { flex: '1', overflowY: 'auto', marginTop: '8px' } },
        h('div', { class: 'legend' },
          h('span', {}, h('i', { class: 'st-F' }), 'Frei'), h('span', {}, h('i', { class: 'st-B' }), 'Belegt'),
          h('span', {}, h('i', { class: 'st-G' }), 'Gesperrt'), h('span', {}, h('i', { class: 'st-U' }), 'Unklar'),
          h('span', {}, h('i', { class: 'st-none' }), 'offen')),
        grid),
      h('div', { class: 'btn-row', style: { marginTop: '10px' } },
        h('button', { class: 'btn', onclick: () => { mode = 'card'; draw(); } }, 'Karten-Modus'),
        allDone ? h('button', { class: 'btn primary', onclick: finish }, 'Abschließen') : null)
    ];
  }

  function draw(animate = false) {
    clear(root);
    root.appendChild(headEl());
    root.appendChild(stripEl());
    if (mode === 'card') {
      root.appendChild(h('div', { class: 'row between tiny muted', style: { padding: '0 2px' } },
        h('span', {}, 'Wischen: ← Frei · Belegt →'),
        h('button', { class: 'btn ghost small', onclick: () => { mode = 'grid'; draw(); } }, 'Raster')));
      cardEl(animate).forEach(n => root.appendChild(n));
    } else gridEl().forEach(n => root.appendChild(n));
    root.appendChild(flash);
    applyNight(r);
  }
  draw();
  setTimeout(() => applyNight(r), 0);
  return root;
}

/** Rundgang abschließen und speichern */
export function finalizeRound(complete, note) {
  const d = app.data;
  const r = d.activeRound;
  if (!r) return;
  const ids = order(d.activeRound);
  r.complete = complete && ids.every(id => r.obs[id]);
  r.endedAt = isoBerlin();
  if (note != null) r.note = note;
  if (r.obsNotes) {
    for (const [id, n] of Object.entries(r.obsNotes)) if (r.obs[id]) r.obs[id].note = r.obs[id].note || n;
    delete r.obsNotes;
  }
  delete r.weather.pending;
  r.updatedAt = isoBerlin();
  d.rounds.push(r);
  d.activeRound = null;
  d.settings.lastObserver = r.observer;
  app.roundActive = false;
  keepAwake(false);
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = '#f4f3ef';
  app.saveNow();
  backgroundSync();
  toast(r.complete ? 'Rundgang gespeichert.' : 'Als unvollständig gespeichert.');
  go('start');
}

export function summaryView() {
  const d = app.data;
  const r = d.activeRound;
  if (!r) { go('start', true); return null; }
  app.roundActive = true;
  const ids = order(d.activeRound);
  const c = roundCounts(r, ids);
  const mins = Math.max(1, Math.round((Date.now() - new Date(r.startedAt)) / 60000));
  const note = h('textarea', { placeholder: 'Notiz zum Rundgang (optional), z. B. Baustelle an der Einfahrt', value: r.note || '' });
  return h('div', { class: 'page full' },
    h('header', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Rundgang fertig'),
      h('div', { class: 'sub' }, `${r.calendar.weekday}, ${fmtTime(r.startedAt)} · ${r.calendar.window} · ${weatherText(r.weather)} · ${mins} Min.`))),
    h('div', { class: 'kpis' },
      h('div', { class: 'kpi' }, h('div', { class: 'v', style: { color: 'var(--belegt)' } }, c.B), h('div', { class: 'l' }, 'Belegt')),
      h('div', { class: 'kpi' }, h('div', { class: 'v', style: { color: 'var(--frei)' } }, c.F), h('div', { class: 'l' }, 'Frei')),
      h('div', { class: 'kpi' }, h('div', { class: 'v' }, c.G + c.U), h('div', { class: 'l' }, `Gesperrt ${c.G} · Unklar ${c.U}`)),
      h('div', { class: 'kpi' }, h('div', { class: 'v' }, fmtPct(c.occ)), h('div', { class: 'l' }, 'Auslastung'))),
    h('label', { class: 'field' }, h('span', {}, 'Notiz'), note),
    h('div', { class: 'btn-row' },
      h('button', { class: 'btn', onclick: () => { r.note = note.value; app.save(); mode = 'grid'; go('rundgang'); } }, 'Korrigieren'),
      h('button', { class: 'btn primary', onclick: () => finalizeRound(true, note.value.trim()) }, 'Speichern')));
}

export { relTime };
