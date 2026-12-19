// Auswertung, Platz-Detail, Bericht
import { h, clear, fmtPct, fmtDate, fmtTime, fmtNum, isoBerlin } from '../util.js';
import { calendarInfo } from '../calendar.js';
import { app, page, head, go, sheet, backBtn, askText, toast } from '../app.js';
import { placesByNumber, STATES } from '../model.js';
import { selectRounds, overview, placeStats, coverage, groupedOcc, timeline, VACANCY_LABEL, parkingRanking, freeByTime, slotOf, PARK_GROUPS } from '../analysis.js';
import { WINDOWS, WEEKDAYS, WEEKDAY_ORDER } from '../calendar.js';
import { WEATHER_CATS } from '../weather.js';
import { barChart, lineChart, hBars, heatmap, quoteColor } from '../charts.js';

const TABS = [['parken', 'Parken'], ['uebersicht', 'Übersicht'], ['plaetze', 'Plätze'], ['leerstand', 'Leerstand'], ['abdeckung', 'Abdeckung'], ['zeit', 'Zeit & Wetter']];

function compute() {
  const d = app.data;
  const rounds = selectRounds(d.rounds, { includeIncomplete: d.settings.includeIncomplete, filters: app.filters });
  const places = placesByNumber(d);
  const ids = places.map(p => p.id);
  return { d, rounds, places, ids, stats: placeStats(rounds, places, d.settings.thresholds), ov: overview(rounds, ids) };
}

function vacBadge(v) { return v ? h('span', { class: 'badge vac-' + v }, VACANCY_LABEL[v]) : null; }
function qbar(q) { return h('span', { class: 'qbar' }, h('i', { style: { width: `${(q ?? 0) * 100}%`, background: quoteColor(q) } })); }
const activeFilterCount = () => Object.values(app.filters).filter(Boolean).length;

function filterSheet(rerender) {
  const d = app.data, f = { ...app.filters };
  const sel = (key, opts) => {
    const s = h('select', { onchange: e => { f[key] = e.target.value || undefined; } },
      h('option', { value: '' }, 'alle'), opts.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return h('option', { value: v, selected: f[key] === v }, l); }));
    return s;
  };
  const from = h('input', { type: 'date', value: f.from || '', onchange: e => { f.from = e.target.value || undefined; } });
  const to = h('input', { type: 'date', value: f.to || '', onchange: e => { f.to = e.target.value || undefined; } });
  sheet('Filter', close => h('div', {},
    h('div', { class: 'grid2' }, h('label', { class: 'field' }, h('span', {}, 'von'), from), h('label', { class: 'field' }, h('span', {}, 'bis'), to)),
    h('div', { class: 'grid2' },
      h('label', { class: 'field' }, h('span', {}, 'Zeitfenster'), sel('window', WINDOWS)),
      h('label', { class: 'field' }, h('span', {}, 'Tage'), sel('dayType', [['werktag', 'nur Werktage'], ['wochenende', 'nur Wochenende']]))),
    h('div', { class: 'grid2' },
      h('label', { class: 'field' }, h('span', {}, 'Wetter'), sel('weather', WEATHER_CATS)),
      h('label', { class: 'field' }, h('span', {}, 'Beobachter'), sel('observer', d.settings.observers))),
    h('label', { class: 'field' }, h('span', {}, 'Ferien & Feiertage'), sel('holiday', [['ferien', 'nur Ferien/Feiertage'], ['normal', 'ohne Ferien/Feiertage']])),
    h('div', { class: 'btn-row' },
      h('button', { class: 'btn', onclick: () => { app.filters = {}; close(); rerender(); } }, 'Zurücksetzen'),
      h('button', { class: 'btn primary', onclick: () => { app.filters = f; close(); rerender(); } }, 'Anwenden'))));
}

export function analysisView() {
  const root = h('div');
  const render = () => {
    clear(root);
    const c = compute();
    const nf = activeFilterCount();
    const seg = h('div', { class: 'seg' }, TABS.map(([k, l]) =>
      h('button', { class: app.analysisTab === k ? 'on' : '', onclick: () => { app.analysisTab = k; render(); } }, l)));
    let body;
    if (!c.rounds.length) {
      body = h('div', { class: 'card empty' }, h('div', { class: 'big-ico' }, '📊'),
        nf ? 'Keine Rundgänge passen zu den Filtern.' : 'Noch keine abgeschlossenen Rundgänge. Starte einen Rundgang oder importiere die Excel-Tabelle in den Einstellungen.');
    } else {
      body = ({ parken, uebersicht, plaetze, leerstand, abdeckung, zeit }[app.analysisTab] || parken)(c, render);
    }
    root.appendChild(page('auswertung',
      head('Auswertung', `${c.rounds.length} Rundgänge${c.ov.first ? ` · ${fmtDate(c.ov.first)} – ${fmtDate(c.ov.last)}` : ''}`,
        h('div', { class: 'row' },
          h('button', { class: 'btn small' + (nf ? ' primary' : ''), onclick: () => filterSheet(render) }, nf ? `Filter (${nf})` : 'Filter'),
          h('button', { class: 'btn small', onclick: () => go('bericht') }, 'Bericht'))),
      seg, body));
  };
  render();
  return root;
}

// ---------------- Parken: wo und wann am sichersten? ----------------
export function nowSlot() { return slotOf(calendarInfo(isoBerlin())); }

function parken(c, rerender) {
  const now = nowSlot();
  const slot = app.parkSlot || now;
  const isNow = !app.parkSlot;
  const setSlot = s => { app.parkSlot = s.wd === now.wd && s.window === now.window ? null : s; rerender(); };
  const ranking = parkingRanking(c.rounds, c.places, slot);
  const ft = freeByTime(c.rounds, c.ids);
  let best = null;
  for (const d of WEEKDAY_ORDER) for (const w of WINDOWS) { const x = ft[d][w]; if (x.mean != null && (!best || x.mean > best.mean)) best = { d, w, mean: x.mean, n: x.n }; }
  const dayChips = h('div', { class: 'chips', style: { marginBottom: '8px' } },
    h('button', { class: 'chip' + (isNow ? ' on' : ''), onclick: () => { app.parkSlot = null; rerender(); } }, 'Jetzt'),
    WEEKDAY_ORDER.map(d => h('button', { class: 'chip' + (!isNow && slot.wd === d ? ' on' : ''), onclick: () => setSlot({ ...slot, wd: d, weekend: d === 0 || d === 6 }) }, WEEKDAYS[d].slice(0, 2))));
  const winSeg = h('div', { class: 'seg' }, WINDOWS.map(w => h('button', { class: slot.window === w ? 'on' : '', onclick: () => setSlot({ ...slot, window: w }) }, w)));
  const bestByType = (weekend, w) => parkingRanking(c.rounds, c.places, { wd: -1, window: w, weekend })[0];
  const levelText = x => ({ exact: `${WEEKDAYS[slot.wd]}, ${slot.window}`, daytype: `${slot.weekend ? 'Wochenenden' : 'Werktage'}, ${slot.window}`, window: `alle Tage, ${slot.window}`, all: 'alle Rundgänge' }[x.level]);
  const color = { immer: 'var(--frei)', meist: 'color-mix(in srgb, var(--frei) 60%, var(--unklar))', zeitweise: 'var(--unklar)' };
  const groupCard = g => {
    const items = ranking.filter(x => x.group === g);
    const show = g === 'zeitweise' ? items.slice(0, 8) : items;
    return h('div', { class: 'card', style: { borderLeft: `4px solid ${color[g]}` } },
      h('div', { class: 'row between' }, h('h2', {}, PARK_GROUPS[g].label), h('span', { class: 'badge neutral' }, items.length)),
      h('p', { class: 'tiny muted', style: { margin: '2px 0 6px' } }, PARK_GROUPS[g].hint),
      show.length ? show.map(x => h('button', { class: 'list-item', style: { padding: '9px 0' }, onclick: () => go('platz/' + x.id) },
        h('strong', { style: { width: '44px' } }, x.label),
        h('div', { class: 'grow' },
          h('div', { class: 'small num' }, g === 'immer' ? `in allen ${x.n} Rundgängen frei` : `insgesamt frei in ${x.F} von ${x.n} (${fmtPct(x.free)})`),
          g === 'immer' ? null : h('div', { class: 'tiny muted num' }, `${levelText(x)}: frei in ${x.slotF} von ${x.slotN}`)),
        h('span', { class: 'chev' }, '›')))
        : h('p', { class: 'small muted', style: { margin: 0 } }, g === 'immer' ? 'Kein Platz war bisher in jedem Rundgang frei.' : 'Keiner.'),
      items.length > show.length ? h('p', { class: 'tiny muted' }, `… und ${items.length - show.length} weitere`) : null);
  };
  return h('div', {},
    dayChips, winSeg,
    h('p', { class: 'small', style: { margin: '0 2px 10px' } }, h('strong', {}, `${WEEKDAYS[slot.wd]}, ${slot.window}${isNow ? ' (jetzt)' : ''}`),
      h('span', { class: 'muted' }, ' – erst die verlässlichsten Plätze, dann die unsicheren. Gesperrt zählt als nicht nutzbar.')),
    groupCard('immer'), groupCard('meist'), groupCard('zeitweise'),
    h('div', { class: 'card' },
      h('h2', {}, 'Wann ist am meisten frei?'),
      h('p', { class: 'tiny muted', style: { margin: '0 0 8px' } }, 'Durchschnittlich freie Plätze je Wochentag und Tageszeit. Leer = noch kein Rundgang.'),
      heatmap(WEEKDAY_ORDER.map(d => WEEKDAYS[d].slice(0, 2)), WINDOWS, (ri, ci) => {
        const x = ft[WEEKDAY_ORDER[ri]][WINDOWS[ci]];
        if (x.mean == null) return { text: '–', bg: 'var(--surface-2)' };
        const share = x.mean / Math.max(1, c.ids.length);
        return { text: fmtNum(x.mean, 0), bg: `color-mix(in srgb, var(--frei) ${15 + Math.round(share * 70)}%, var(--surface))` };
      }),
      best ? h('p', { class: 'small', style: { margin: '10px 0 0' } }, 'Bisher am meisten frei: ', h('strong', {}, `${WEEKDAYS[best.d]}, ${best.w}`), ` – im Schnitt ${fmtNum(best.mean, 0)} von ${c.ids.length} Plätzen (${best.n} Rundg${best.n === 1 ? 'ang' : 'änge'}).`) : null),
    h('div', { class: 'card' },
      h('h2', {}, 'Bester Platz je Tageszeit'),
      h('div', { class: 'table-wrap', style: { boxShadow: 'none', margin: 0 } }, h('table', {},
        h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Werktag'), h('th', {}, 'Wochenende'))),
        h('tbody', {}, WINDOWS.map(w => h('tr', {}, h('td', {}, w), [false, true].map(we => {
          const x = bestByType(we, w);
          return h('td', { onclick: () => x && go('platz/' + x.id) }, x ? `${x.label} · ${x.group === 'immer' ? 'immer frei' : fmtPct(x.free)}` : '–');
        })))))),
      h('p', { class: 'tiny muted' }, 'Der verlässlichste Platz: zuerst Plätze, die immer frei waren, sonst der insgesamt am häufigsten freie.')));
}

function uebersicht(c) {
  const t = c.d.settings.thresholds;
  const counts = {};
  for (const s of c.stats) counts[s.bewertung] = (counts[s.bewertung] || 0) + 1;
  const order = ['sehr selten belegt', 'selten belegt', 'unauffällig', 'häufig belegt', 'nahezu dauerbelegt', 'Zu wenig Daten'];
  return h('div', {},
    h('div', { class: 'kpis' },
      h('div', { class: 'kpi' }, h('div', { class: 'v' }, c.ov.count), h('div', { class: 'l' }, 'Anzahl Stichproben')),
      h('div', { class: 'kpi' }, h('div', { class: 'v' }, c.ov.last ? fmtDate(c.ov.last).slice(0, 6) : '–'), h('div', { class: 'l' }, 'Letzte Stichprobe')),
      h('div', { class: 'kpi' }, h('div', { class: 'v' }, fmtPct(c.ov.meanOcc, 1)), h('div', { class: 'l' }, 'Mittlere Auslastung')),
      h('div', { class: 'kpi' }, h('div', { class: 'v' }, c.stats.filter(s => s.vacancy).length), h('div', { class: 'l' }, 'Leerstand belegt/Verdacht'))),
    h('div', { class: 'card' },
      h('h2', {}, 'Belegungsquote nach Parkplatz'),
      barChart(c.stats.map(s => ({ label: s.label, short: s.label.replace(/^P0?/, ''), value: s.quote, onClick: () => go('platz/' + s.id) }))),
      h('div', { class: 'tiny muted' }, 'Grün = selten belegt, Rot = fast immer belegt. Balken antippen für Details.')),
    h('div', { class: 'chips', style: { marginBottom: '10px' } },
      order.filter(k => counts[k]).map(k => h('span', { class: 'chip' }, `${k}: ${counts[k]}`))),
    h('div', { class: 'list' }, c.stats.map(s => h('button', { class: 'list-item', onclick: () => go('platz/' + s.id) },
      h('strong', { style: { width: '42px' } }, s.label),
      h('span', { class: 'num', style: { width: '108px' } }, qbar(s.quote), fmtPct(s.quote)),
      h('span', { class: 'grow small' }, s.bewertung, ' ', vacBadge(s.vacancy)),
      h('span', { class: 'chev' }, '›')))),
    h('p', { class: 'tiny muted' }, `Bewertung wie im Excel-Dashboard: unter ${t.minObs} auswertbaren Beobachtungen „Zu wenig Daten“, < ${t.verySeldom * 100} % sehr selten, < ${t.seldom * 100} % selten, > ${t.often * 100} % häufig, > ${t.almostAlways * 100} % nahezu dauerbelegt.`));
}

let sortKey = 'id', sortDir = 1;
function plaetze(c, rerender) {
  const cols = [
    ['id', 'Platz', s => s.label, s => s.label],
    ['n', 'n', s => s.n, s => s.n],
    ['B', 'Belegt', s => s.B, s => s.B],
    ['F', 'Frei', s => s.F, s => s.F],
    ['G', 'Gesp.', s => s.G, s => s.G],
    ['quote', 'Quote', s => s.quote ?? -1, s => fmtPct(s.quote)],
    ['ci', '95 %-Intervall', s => s.ci[1] ?? 2, s => s.ci[0] == null ? '–' : `${Math.round(s.ci[0] * 100)}–${Math.round(s.ci[1] * 100)} %`],
    ...WINDOWS.map(w => [w, w, s => s.windowQuote[w] ?? -1, s => fmtPct(s.windowQuote[w])])
  ];
  const col = cols.find(x => x[0] === sortKey) || cols[0];
  const rows = c.stats.slice().sort((a, b) => {
    const x = col[2](a), y = col[2](b);
    return (typeof x === 'string' ? x.localeCompare(y, 'de', { numeric: true }) : x - y) * sortDir;
  });
  return h('div', {},
    h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, cols.map(([k, l]) => h('th', {
        class: sortKey === k ? 'sorted' : '', onclick: () => { if (sortKey === k) sortDir *= -1; else { sortKey = k; sortDir = 1; } rerender(); }
      }, l + (sortKey === k ? (sortDir > 0 ? ' ▲' : ' ▼') : ''))))),
      h('tbody', {}, rows.map(s => h('tr', { onclick: () => go('platz/' + s.id) }, cols.map(([, , , f]) => h('td', {}, f(s)))))))),
    h('p', { class: 'tiny muted' }, 'n = Beobachtungen. Quote = (Belegt + Gesperrt) / n, also wie oft man dort nicht parken konnte. Das 95-%-Intervall zeigt, wie genau die Quote bei der vorhandenen Datenmenge ist. Spaltenkopf antippen zum Sortieren.'));
}

function leerstand(c) {
  const t = c.d.settings.thresholds;
  const rank = s => (s.vacancy === 'belegt' ? 0 : s.vacancy === 'verdacht' ? 1 : 2);
  const rows = c.stats.slice().sort((a, b) => rank(a) - rank(b) || (a.quote ?? 2) - (b.quote ?? 2) || (b.streak.current?.rounds || 0) - (a.streak.current?.rounds || 0));
  const top = rows.filter(s => (s.quote ?? 1) < t.seldom || s.vacancy);
  return h('div', {},
    h('div', { class: 'card info small' },
      h('strong', {}, 'So wird eingestuft'),
      h('p', { style: { margin: '6px 0 0' } }, h('span', { class: 'badge vac-belegt' }, 'Leerstand belegt'),
        ` Der Platz war zuletzt ununterbrochen frei: mindestens ${t.vacancyDays} Tage und ${t.vacancyRounds} Rundgänge, dabei jedes Zeitfenster mindestens ${t.vacancyPerWindow}× sowie Werktag und Wochenende, und nie mehr als ${t.vacancyMaxGap} Tage ohne Rundgang dazwischen.`),
      h('p', { style: { margin: '6px 0 0' } }, h('span', { class: 'badge vac-verdacht' }, 'Leerstand-Verdacht'),
        ` Mindestens ${t.minObs} Beobachtungen und die Belegungsquote liegt mit 95 % Sicherheit unter ${Math.round(t.suspectUpper * 100)} %.`),
      h('p', { class: 'muted', style: { margin: '6px 0 0' } }, 'Schwellen in den Einstellungen änderbar.')),
    top.length ? h('div', { class: 'list' }, top.map(s => {
      const cur = s.streak.current, lng = s.streak.longest;
      return h('button', { class: 'list-item', onclick: () => go('platz/' + s.id) },
        h('div', { class: 'grow' },
          h('div', { class: 'row', style: { gap: '8px' } }, h('strong', {}, s.label), vacBadge(s.vacancy), s.note ? h('span', { class: 'tiny muted' }, s.note) : null),
          h('div', { class: 'small muted num' },
            `Quote ${fmtPct(s.quote)} (≤ ${fmtPct(s.ci[1])}) · n=${s.n}`),
          h('div', { class: 'small num' },
            cur ? `frei seit ${fmtDate(cur.first)}: ${cur.rounds} Rundgänge, ${fmtNum(cur.days, 0)} Tage` : 'aktuell keine Freistrecke',
            lng && (!cur || lng.rounds > cur.rounds) ? h('span', { class: 'muted' }, ` · längste: ${lng.rounds} Rg., ${fmtNum(lng.days, 0)} T.`) : null)),
        h('span', { class: 'chev' }, '›'));
    })) : h('div', { class: 'card empty' }, 'Kein Platz ist bisher auffällig selten belegt.'),
    h('p', { class: 'tiny muted' }, `Gezeigt werden Plätze mit Einstufung oder einer Quote unter ${t.seldom * 100} %.`));
}

function abdeckung(c) {
  const cov = coverage(c.rounds);
  const max = Math.max(1, ...WEEKDAY_ORDER.flatMap(d => WINDOWS.map(w => cov.matrix[d][w])));
  const we = c.rounds.filter(r => r.calendar?.weekend).length;
  const fer = c.rounds.filter(r => r.calendar?.schoolHoliday || r.calendar?.holiday).length;
  return h('div', {},
    h('div', { class: 'card' },
      h('h2', {}, 'Rundgänge je Wochentag und Zeitfenster'),
      heatmap(WEEKDAY_ORDER.map(d => WEEKDAYS[d].slice(0, 2)), WINDOWS, (ri, ci) => {
        const n = cov.matrix[WEEKDAY_ORDER[ri]][WINDOWS[ci]];
        return { text: n, bg: n ? `color-mix(in srgb, var(--accent) ${15 + Math.round(n / max * 60)}%, var(--surface))` : 'color-mix(in srgb, var(--belegt) 14%, var(--surface))' };
      }),
      h('p', { class: 'small', style: { margin: '10px 0 0' } }, 'Nächster sinnvoller Rundgang: ',
        h('strong', {}, `${WEEKDAYS[cov.gap.wd]}, ${cov.gap.window}`), ` (bisher ${cov.gap.count}).`)),
    h('div', { class: 'kpis' },
      ...WINDOWS.map(w => h('div', { class: 'kpi' }, h('div', { class: 'v' }, cov.windowTotals[w]), h('div', { class: 'l' }, w))),
      h('div', { class: 'kpi' }, h('div', { class: 'v' }, `${c.rounds.length - we} / ${we}`), h('div', { class: 'l' }, 'Werktag / Wochenende')),
      h('div', { class: 'kpi' }, h('div', { class: 'v' }, fer), h('div', { class: 'l' }, 'in Ferien/an Feiertagen'))),
    h('p', { class: 'tiny muted' }, 'Zeitfenster wie in der Excel-Tabelle: Morgen 6–12 Uhr, Tag 12–18, Abend 18–22, Nacht 22–6. Für belastbare Aussagen sollten alle Felder mehrfach vorkommen.'));
}

function zeit(c) {
  const occW = groupedOcc(c.rounds, c.ids, r => r.calendar?.window);
  const occD = groupedOcc(c.rounds, c.ids, r => r.calendar?.wd);
  const occWe = groupedOcc(c.rounds, c.ids, r => r.weather?.category || 'Unbekannt');
  const heatWrap = h('div');
  let shown = false;
  const toggle = h('button', {
    class: 'btn small', onclick: () => {
      shown = !shown; clear(heatWrap); toggle.textContent = shown ? 'Ausblenden' : 'Anzeigen';
      if (shown) heatWrap.appendChild(heatmap(c.stats.map(s => s.label), WINDOWS, (ri, ci) => {
        const q = c.stats[ri].windowQuote[WINDOWS[ci]];
        return { text: fmtPct(q), q };
      }, { onRow: ri => go('platz/' + c.stats[ri].id) }));
    }
  }, 'Anzeigen');
  return h('div', {},
    h('div', { class: 'card' }, h('h2', {}, 'Auslastung je Rundgang'), lineChart(timeline(c.rounds, c.ids).map(p => ({ t: p.t, v: p.occ })))),
    h('div', { class: 'card' }, h('h2', {}, 'Nach Zeitfenster'),
      hBars(WINDOWS.map(w => occW.find(x => x.key === w)).filter(Boolean).map(x => ({ label: x.key, value: x.mean, n: x.n })))),
    h('div', { class: 'card' }, h('h2', {}, 'Nach Wochentag'),
      hBars(WEEKDAY_ORDER.map(d => occD.find(x => x.key === d)).filter(Boolean).map(x => ({ label: WEEKDAYS[x.key], value: x.mean, n: x.n })))),
    h('div', { class: 'card' }, h('h2', {}, 'Nach Wetter'),
      hBars(WEATHER_CATS.map(w => occWe.find(x => x.key === w)).filter(Boolean).map(x => ({ label: x.key, value: x.mean, n: x.n })))),
    h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, 'Platz × Zeitfenster'), toggle),
      h('div', { class: 'tiny muted', style: { margin: '4px 0 8px' } }, 'Belegungsquote je Platz und Tageszeit.'), heatWrap));
}

// ---------------- Platz-Detail ----------------
export function placeView(id) {
  const c = compute();
  const p = c.d.places.find(x => x.id === id);
  if (!p) { go('auswertung', true); return null; }
  const s = placeStats(c.rounds, [p], c.d.settings.thresholds)[0];
  const all = selectRounds(c.d.rounds, { includeIncomplete: true, filters: app.filters });
  const cur = s.streak.current, lng = s.streak.longest;
  const editNote = async () => {
    const t = await askText(`Bemerkung zu ${p.label}`, { value: p.note, placeholder: 'z. B. Gehört Minal', hint: 'Feste Bemerkung zum Platz (≙ Blatt Bemerkungen).' });
    if (t === null) return;
    p.note = t; p.updatedAt = isoBerlin(); app.save(); go('platz/' + id, true);
  };
  return h('div', {}, h('main', { class: 'page' },
    backBtn('Auswertung', 'auswertung'),
    head(p.label, p.note || 'keine Bemerkung', h('button', { class: 'btn small', onclick: editNote }, 'Bemerkung')),
    h('div', { class: 'kpis' },
      h('div', { class: 'kpi' }, h('div', { class: 'v', style: { color: quoteColor(s.quote) } }, fmtPct(s.quote)), h('div', { class: 'l' }, 'Belegungsquote')),
      h('div', { class: 'kpi' }, h('div', { class: 'v' }, s.ci[0] == null ? '–' : `${Math.round(s.ci[0] * 100)}–${Math.round(s.ci[1] * 100)} %`), h('div', { class: 'l' }, '95-%-Intervall')),
      h('div', { class: 'kpi' }, h('div', { class: 'v' }, s.n), h('div', { class: 'l' }, `Beobachtungen (davon gesperrt ${s.G})`)),
      h('div', { class: 'kpi' }, h('div', { class: 'v small', style: { fontSize: '1.05rem' } }, s.bewertung), h('div', { class: 'l' }, 'Bewertung'))),
    s.vacancy ? h('div', { class: 'card', style: { borderLeft: '4px solid var(--frei)' } }, vacBadge(s.vacancy)) : null,
    h('div', { class: 'card' },
      h('h2', {}, 'Freistrecke'),
      h('p', { class: 'small', style: { margin: 0 } }, cur
        ? `Aktuell frei seit ${fmtDate(cur.first)} – ${cur.rounds} Rundgänge in Folge über ${fmtNum(cur.days, 1)} Tage (Zeitfenster: ${WINDOWS.map(w => `${w} ${cur.windows[w] || 0}`).join(', ')}; Werktag ${cur.weekday}, Wochenende ${cur.weekend}; größte Lücke zwischen zwei Rundgängen ${fmtNum(cur.maxGap, 0)} Tage).`
        : 'Beim letzten aussagekräftigen Rundgang war der Platz belegt.'),
      lng ? h('p', { class: 'small muted', style: { margin: '6px 0 0' } }, `Längste Freistrecke: ${lng.rounds} Rundgänge, ${fmtDate(lng.first)} – ${fmtDate(lng.last)} (${fmtNum(lng.days, 1)} Tage).`) : null),
    h('div', { class: 'card' },
      h('h2', {}, 'Alle Beobachtungen'),
      h('div', { class: 'dots' }, all.map(r => {
        const st = r.obs[id]?.s;
        return h('i', { class: st ? 'st-' + st : 'st-none', title: `${fmtDate(r.startedAt)} ${fmtTime(r.startedAt)}: ${st ? STATES[st].label : '–'}` });
      })),
      h('div', { class: 'legend' }, h('span', {}, h('i', { class: 'st-F' }), 'Frei'), h('span', {}, h('i', { class: 'st-B' }), 'Belegt'),
        h('span', {}, h('i', { class: 'st-G' }), 'Gesperrt')),
      h('div', { class: 'tiny muted' }, 'Ältester links, neuester rechts.')),
    h('div', { class: 'card' }, h('h2', {}, 'Nach Zeitfenster'),
      hBars(WINDOWS.map(w => ({ label: w, value: s.windowQuote[w], n: s.byWindow[w].B + s.byWindow[w].F })))),
    h('div', { class: 'card' }, h('h2', {}, 'Nach Wochentag'),
      hBars(WEEKDAY_ORDER.map(d => ({ label: WEEKDAYS[d], value: s.weekdayQuote[d], n: s.byWeekday[d].B + s.byWeekday[d].F })))),
    notesCard(all, id)
  ));
}

function notesCard(rounds, id) {
  const notes = rounds.filter(r => r.obs[id]?.note).map(r => h('li', {}, `${fmtDate(r.startedAt)}: ${r.obs[id].note}`));
  return notes.length ? h('div', { class: 'card' }, h('h2', {}, 'Notizen aus Rundgängen'), h('ul', { class: 'small' }, notes)) : null;
}

// ---------------- Bericht ----------------
export function reportView() {
  const c = compute();
  if (!c.rounds.length) {
    return h('div', {}, h('main', { class: 'page full' }, backBtn('Auswertung', 'auswertung'),
      h('div', { class: 'card empty' }, 'Noch keine abgeschlossenen Rundgänge für einen Bericht.')));
  }
  const t = c.d.settings.thresholds;
  let withNotes = false;
  const defaultSel = new Set(c.stats.filter(s => s.vacancy).map(s => s.id));
  if (!defaultSel.size) c.stats.filter(s => s.quote != null).sort((a, b) => a.quote - b.quote).slice(0, 10).forEach(s => defaultSel.add(s.id));
  const sel = defaultSel;
  const out = h('div');
  const cov = coverage(c.rounds);

  const draw = () => {
    clear(out);
    const chosen = c.stats.filter(s => sel.has(s.id));
    out.appendChild(h('div', { class: 'report' },
      h('h1', {}, `Beobachtung der Stellplatz-Belegung – ${c.d.settings.lot.name}`),
      h('div', { class: 'fine' }, `Erstellt am ${fmtDate(isoBerlin())}`),
      h('h2', {}, 'Grundlage'),
      h('p', {}, `Zwischen ${fmtDate(c.ov.first)} und ${fmtDate(c.ov.last)} wurden ${c.rounds.length} vollständige Rundgänge durchgeführt. Bei jedem Rundgang wurde für alle ${c.ids.length} Stellplätze festgehalten, ob sie frei, belegt oder gesperrt (Parkplatzsperre aufgestellt) waren. Belegt und gesperrt gelten als nicht nutzbar. Datum, Uhrzeit und Wetter wurden automatisch erfasst. Die mittlere Auslastung aller Plätze lag bei ${fmtPct(c.ov.meanOcc, 1)}.`),
      h('h2', {}, 'Verteilung der Rundgänge'),
      h('table', { class: 'cov' },
        h('thead', {}, h('tr', {}, h('th', {}, ''), WINDOWS.map(w => h('th', {}, w)))),
        h('tbody', {}, WEEKDAY_ORDER.map(d => h('tr', {}, h('td', {}, WEEKDAYS[d]), WINDOWS.map(w => h('td', {}, cov.matrix[d][w])))))),
      h('p', { class: 'fine' }, 'Morgen 6–12 Uhr, Tag 12–18 Uhr, Abend 18–22 Uhr, Nacht 22–6 Uhr.'),
      h('h2', {}, 'Ausgewählte Stellplätze'),
      chosen.length ? h('div', { style: { overflowX: 'auto' } }, h('table', {},
        h('thead', {}, h('tr', {}, ['Platz', 'beobachtet', 'davon belegt', 'Quote', 'Obergrenze 95 %', 'frei in Folge', 'seit', 'Einstufung', ...(withNotes ? ['Bemerkung'] : [])].map(x => h('th', {}, x)))),
        h('tbody', {}, chosen.map(s => h('tr', {},
          h('td', {}, s.label), h('td', {}, s.n), h('td', {}, s.B), h('td', {}, fmtPct(s.quote)), h('td', {}, fmtPct(s.ci[1])),
          h('td', {}, s.streak.current ? `${s.streak.current.rounds} Rg. / ${fmtNum(s.streak.current.days, 0)} T.` : '–'),
          h('td', {}, s.streak.current ? fmtDate(s.streak.current.first) : '–'),
          h('td', {}, VACANCY_LABEL[s.vacancy] || s.bewertung),
          withNotes ? h('td', {}, s.note) : null))))) : h('p', {}, 'Keine Plätze ausgewählt.'),
      h('h2', {}, 'Methode'),
      h('p', { class: 'fine' }, `Belegungsquote = (belegt + gesperrt) / alle Beobachtungen. Die Obergrenze gibt an, unter welchem Wert die tatsächliche Belegungsquote mit 95 % Sicherheit liegt (Wilson-Intervall). „Leerstand belegt“ heißt: Der Platz war zuletzt ohne Unterbrechung frei, über mindestens ${t.vacancyDays} Tage und ${t.vacancyRounds} Rundgänge, verteilt auf alle Tageszeiten sowie Werktage und Wochenende, ohne Beobachtungslücke über ${t.vacancyMaxGap} Tage. „Leerstand-Verdacht“ heißt: mindestens ${t.minObs} Beobachtungen und eine Obergrenze unter ${Math.round(t.suspectUpper * 100)} %.`),
      h('p', { class: 'fine' }, 'Hinweis: Dieser Bericht dokumentiert beobachtete Belegung, nicht automatisch die rechtliche Ungültigkeit einer Parkerlaubnis. Für einen formalen Antrag gelten die Kriterien von Vermieter oder Vergabestelle. Es wurden keine Kennzeichen oder Personen erfasst.')));
  };

  const picker = h('div', { class: 'card no-print' },
    h('div', { class: 'row between' }, h('h2', {}, 'Plätze im Bericht'),
      h('button', { class: 'btn small primary', onclick: () => window.print() }, 'Drucken / PDF')),
    h('p', { class: 'tiny muted' }, 'Auf dem iPhone: „Drucken / PDF“ → Teilen-Symbol → „In Dateien sichern“ ergibt ein PDF.'),
    h('div', { class: 'chips', style: { flexWrap: 'wrap' } }, c.stats.filter(s => s.n).map(s => {
      const b = h('button', { class: 'chip' + (sel.has(s.id) ? ' on' : ''), onclick: () => { sel.has(s.id) ? sel.delete(s.id) : sel.add(s.id); b.classList.toggle('on'); draw(); } }, s.label);
      return b;
    })),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', onchange: e => { withNotes = e.target.checked; draw(); } }),
      h('span', { class: 'small' }, 'Bemerkungen mit aufnehmen (können Namen enthalten)')));
  if (!c.rounds.length) { toast('Noch keine Rundgänge für einen Bericht.'); }
  draw();
  return h('div', {}, h('main', { class: 'page full' }, h('div', { class: 'no-print' }, backBtn('Auswertung', 'auswertung')), picker, out));
}
