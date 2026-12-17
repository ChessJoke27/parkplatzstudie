// Verlauf (≙ Blatt Erfassung) und Bearbeiten einzelner Rundgänge
import { h, fmtDate, fmtTime, fmtPct, isoBerlin, berlinParts, berlinToDate, pad } from '../util.js';
import { app, page, head, go, choose, confirmBox, askText, toast, backBtn, sheet, ferienFor } from '../app.js';
import { orderedPlaces, placesByNumber, STATES } from '../model.js';
import { roundCounts } from '../analysis.js';
import { calendarInfo } from '../calendar.js';
import { WEATHER_CATS, weatherText } from '../weather.js';

export function historyView() {
  const d = app.data;
  const ids = orderedPlaces(d).map(p => p.id);
  const rounds = d.rounds.filter(r => !r.deleted).slice().sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt));
  const nr = new Map(d.rounds.filter(r => !r.deleted).slice().sort((a, b) => new Date(a.startedAt) - new Date(b.startedAt)).map((r, i) => [r.id, i + 1]));
  return page('verlauf',
    head('Verlauf', `${rounds.length} Rundgänge`),
    rounds.length ? h('div', { class: 'list' }, rounds.map(r => {
      const c = roundCounts(r, ids);
      return h('button', { class: 'list-item', onclick: () => go('rundgang-detail/' + r.id) },
        h('div', { class: 'num muted small', style: { width: '28px' } }, '#' + nr.get(r.id)),
        h('div', { class: 'grow' },
          h('div', {}, h('strong', {}, `${r.calendar?.weekday?.slice(0, 2)}, ${fmtDate(r.startedAt)} · ${fmtTime(r.startedAt)}`),
            !r.complete ? h('span', { class: 'badge neutral', style: { marginLeft: '6px' } }, 'unvollständig') : null,
            r.source === 'import' ? h('span', { class: 'badge neutral', style: { marginLeft: '6px' } }, 'Excel') : null),
          h('div', { class: 'small muted' }, `${r.calendar?.window} · ${r.weather?.category || 'Unbekannt'} · ${r.observer} · B ${c.B} / F ${c.F}${c.G ? ` / G ${c.G}` : ''}${c.U ? ` / U ${c.U}` : ''}`)),
        h('div', { class: 'num', style: { fontWeight: 650 } }, fmtPct(c.occ)),
        h('span', { class: 'chev' }, '›'));
    })) : h('div', { class: 'card empty' }, 'Noch keine Rundgänge.'));
}

export function roundDetailView(id) {
  const d = app.data;
  const r = d.rounds.find(x => x.id === id && !x.deleted);
  if (!r) { go('verlauf', true); return null; }
  const places = placesByNumber(d, true).filter(p => p.active || r.obs[p.id]);
  const ids = orderedPlaces(d).map(p => p.id);
  const c = roundCounts(r, ids);
  const touch = () => { r.updatedAt = isoBerlin(); app.save(); go('rundgang-detail/' + id, true); };

  const editTime = () => {
    const p = berlinParts(r.startedAt);
    const di = h('input', { type: 'date', value: `${p.y}-${pad(p.m)}-${pad(p.d)}` });
    const ti = h('input', { type: 'time', value: `${pad(p.hh)}:${pad(p.mi)}` });
    sheet('Datum und Uhrzeit', close => h('div', {},
      h('div', { class: 'grid2' }, h('label', { class: 'field' }, h('span', {}, 'Datum'), di), h('label', { class: 'field' }, h('span', {}, 'Uhrzeit'), ti)),
      h('p', { class: 'tiny muted' }, 'Wochentag und Zeitfenster werden neu berechnet.'),
      h('button', {
        class: 'btn primary block', onclick: () => {
          const [y, m, dd] = di.value.split('-').map(Number), [hh, mi] = ti.value.split(':').map(Number);
          if (!y || hh == null) return;
          r.startedAt = isoBerlin(berlinToDate(y, m, dd, hh, mi));
          r.calendar = calendarInfo(r.startedAt, d.settings.lot.bundesland, ferienFor(d.settings.lot.bundesland));
          close(); touch();
        }
      }, 'Übernehmen')));
  };

  const grid = h('div', { class: 'grid', style: { gridTemplateColumns: `repeat(${d.settings.gridColumns || 6}, 1fr)` } },
    places.map(p => {
      const s = r.obs[p.id]?.s;
      return h('button', {
        class: `tile ${s ? 'st-' + s : 'st-none'}${r.obs[p.id]?.note ? ' has-note' : ''}`,
        onclick: async () => {
          const v = await choose(`${p.label}${r.obs[p.id]?.note ? ' – ' + r.obs[p.id].note : ''}`,
            [['F', '✓ Frei'], ['B', '● Belegt'], ['G', '✕ Gesperrt'], ['U', '? Unklar'], ['clear', 'Leer lassen'], ['note', '✎ Notiz']], s);
          if (!v) return;
          if (v === 'note') {
            const t = await askText(`Notiz zu ${p.label}`, { value: r.obs[p.id]?.note || '' });
            if (t === null) return;
            if (r.obs[p.id]) r.obs[p.id].note = t; else { toast('Erst einen Zustand wählen.'); return; }
          } else if (v === 'clear') delete r.obs[p.id];
          else r.obs[p.id] = { ...(r.obs[p.id] || { t: r.startedAt }), s: v };
          if (v !== 'note') r.complete = ids.every(x => r.obs[x]);
          touch();
        }
      }, p.label, s ? h('span', { class: 's' }, STATES[s].label) : null);
    }));

  return h('div', {}, h('main', { class: 'page' },
    backBtn('Verlauf', 'verlauf'),
    head(`${r.calendar?.weekday}, ${fmtDate(r.startedAt)}`, `${fmtTime(r.startedAt)}${r.endedAt ? '–' + fmtTime(r.endedAt) : ''} · ${r.calendar?.window}${r.calendar?.holiday ? ' · ' + r.calendar.holiday : ''}${r.calendar?.schoolHoliday ? ' · ' + r.calendar.schoolHoliday : ''}`),
    h('div', { class: 'kpis' },
      h('div', { class: 'kpi' }, h('div', { class: 'v', style: { color: 'var(--belegt)' } }, c.B), h('div', { class: 'l' }, 'Belegt')),
      h('div', { class: 'kpi' }, h('div', { class: 'v', style: { color: 'var(--frei)' } }, c.F), h('div', { class: 'l' }, 'Frei')),
      h('div', { class: 'kpi' }, h('div', { class: 'v' }, `${c.G} / ${c.U}`), h('div', { class: 'l' }, 'Gesperrt / Unklar')),
      h('div', { class: 'kpi' }, h('div', { class: 'v' }, fmtPct(c.occ)), h('div', { class: 'l' }, c.missing ? `Auslastung · ${c.missing} offen` : 'Auslastung'))),
    h('div', { class: 'list' },
      h('button', { class: 'list-item', onclick: editTime }, h('span', { class: 'grow' }, 'Datum & Uhrzeit'), h('span', { class: 'muted' }, `${fmtDate(r.startedAt)} ${fmtTime(r.startedAt)}`), h('span', { class: 'chev' }, '›')),
      h('button', {
        class: 'list-item', onclick: async () => {
          const v = await choose('Beobachter', d.settings.observers, r.observer); if (v) { r.observer = v; touch(); }
        }
      }, h('span', { class: 'grow' }, 'Beobachter'), h('span', { class: 'muted' }, r.observer), h('span', { class: 'chev' }, '›')),
      h('button', {
        class: 'list-item', onclick: async () => {
          const v = await choose('Wetter', WEATHER_CATS, r.weather?.category); if (v) { r.weather = { ...(r.weather || {}), category: v, source: 'manuell' }; touch(); }
        }
      }, h('span', { class: 'grow' }, 'Wetter'), h('span', { class: 'muted small' }, weatherText(r.weather)), h('span', { class: 'chev' }, '›')),
      h('button', {
        class: 'list-item', onclick: async () => {
          const t = await askText('Notiz zum Rundgang', { value: r.note || '', multiline: true }); if (t !== null) { r.note = t; touch(); }
        }
      }, h('span', { class: 'grow' }, 'Notiz'), h('span', { class: 'muted small' }, r.note || '–'), h('span', { class: 'chev' }, '›')),
      h('label', { class: 'list-item' }, h('span', { class: 'grow' }, 'Vollständig (zählt in Auswertung)'),
        h('input', { type: 'checkbox', checked: r.complete, onchange: e => { r.complete = e.target.checked; touch(); } }))),
    h('div', { class: 'section-title' }, 'Plätze (antippen zum Ändern)'),
    grid,
    h('div', { style: { marginTop: '22px' } },
      h('button', {
        class: 'btn danger block', onclick: async () => {
          if (!await confirmBox('Diesen Rundgang löschen? Das lässt sich nicht rückgängig machen.', { ok: 'Löschen', danger: true })) return;
          r.deleted = true; r.obs = {}; r.updatedAt = isoBerlin(); app.saveNow(); toast('Rundgang gelöscht.'); go('verlauf', true);
        }
      }, 'Rundgang löschen'))));
}
