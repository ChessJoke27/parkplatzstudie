// Alle Auswertungen. Reine Funktionen ohne DOM, damit sie mit Node getestet werden können.
import { WINDOWS, WEEKDAY_ORDER } from './calendar.js';
import { DAY_MS } from './util.js';

const Z = 1.959964;

/** 95-%-Wilson-Intervall für k Erfolge bei n Versuchen */
export function wilson(k, n, z = Z) {
  if (!n) return [null, null];
  const p = k / n, z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt(p * (1 - p) / n + z2 / (4 * n * n))) / denom;
  return [Math.max(0, center - half), Math.min(1, center + half)];
}

/** Bewertung exakt wie im Excel-Dashboard (Schwellen einstellbar) */
export function bewertung(n, q, t) {
  if (n < t.minObs || q == null) return 'Zu wenig Daten';
  if (q < t.verySeldom) return 'sehr selten belegt';
  if (q < t.seldom) return 'selten belegt';
  if (q > t.almostAlways) return 'nahezu dauerbelegt';
  if (q > t.often) return 'häufig belegt';
  return 'unauffällig';
}

const byTime = (a, b) => new Date(a.startedAt) - new Date(b.startedAt);

/** Rundgänge nach Filtern auswählen */
export function selectRounds(rounds, { includeIncomplete = false, filters = {} } = {}) {
  const f = filters;
  return rounds.filter(r => {
    if (r.deleted) return false;
    if (!r.complete && !includeIncomplete) return false;
    const t = new Date(r.startedAt).getTime();
    if (f.from && t < new Date(f.from + 'T00:00:00').getTime()) return false;
    if (f.to && t > new Date(f.to + 'T23:59:59').getTime()) return false;
    if (f.window && r.calendar?.window !== f.window) return false;
    if (f.dayType === 'werktag' && r.calendar?.weekend) return false;
    if (f.dayType === 'wochenende' && !r.calendar?.weekend) return false;
    if (f.weather && (r.weather?.category || 'Unbekannt') !== f.weather) return false;
    if (f.observer && r.observer !== f.observer) return false;
    if (f.holiday === 'ferien' && !(r.calendar?.schoolHoliday || r.calendar?.holiday)) return false;
    if (f.holiday === 'normal' && (r.calendar?.schoolHoliday || r.calendar?.holiday)) return false;
    return true;
  }).sort(byTime);
}

/** Zählung eines Rundgangs (≙ Excel-Spalten H–K) */
export function roundCounts(round, placeIds) {
  const c = { B: 0, F: 0, G: 0, U: 0, missing: 0 };
  for (const id of placeIds) {
    const s = round.obs[id]?.s;
    if (s && c[s] !== undefined) c[s]++; else c.missing++;
  }
  c.occ = c.B + c.F ? c.B / (c.B + c.F) : null;
  return c;
}

/** Übersicht (≙ Dashboard A3:B6) */
export function overview(rounds, placeIds) {
  const occs = rounds.map(r => roundCounts(r, placeIds).occ).filter(x => x != null);
  const last = rounds.length ? rounds[rounds.length - 1].startedAt : null;
  return {
    count: rounds.length,
    last,
    meanOcc: occs.length ? occs.reduce((a, b) => a + b, 0) / occs.length : null,
    first: rounds.length ? rounds[0].startedAt : null
  };
}

/** Freistrecken eines Platzes. rounds aufsteigend sortiert. */
export function freeStreaks(rounds, placeId) {
  let cur = null, longest = null;
  const close = () => {
    if (cur && (!longest || cur.rounds > longest.rounds ||
      (cur.rounds === longest.rounds && cur.days > longest.days))) longest = { ...cur };
  };
  let lastInformative = null;
  for (const r of rounds) {
    const s = r.obs[placeId]?.s;
    if (s === 'F') {
      if (!cur) cur = { rounds: 0, first: r.startedAt, last: r.startedAt, days: 0, maxGap: 0, windows: {}, weekend: 0, weekday: 0 };
      else cur.maxGap = Math.max(cur.maxGap, (new Date(r.startedAt) - new Date(cur.last)) / DAY_MS);
      cur.rounds++;
      cur.last = r.startedAt;
      cur.days = (new Date(cur.last) - new Date(cur.first)) / DAY_MS;
      const w = r.calendar?.window;
      if (w) cur.windows[w] = (cur.windows[w] || 0) + 1;
      if (r.calendar?.weekend) cur.weekend++; else cur.weekday++;
      lastInformative = 'F';
    } else if (s === 'B') {
      close(); cur = null; lastInformative = 'B';
    }
    // G, U, fehlend: unterbrechen nicht, zählen nicht
  }
  close();
  return { current: lastInformative === 'F' ? cur : null, longest };
}

/** Leerstand-Einstufung. Gibt 'belegt' | 'verdacht' | null zurück */
export function vacancyStatus(stat, t) {
  const c = stat.streak.current;
  if (c && c.rounds >= t.vacancyRounds && c.days >= t.vacancyDays &&
    WINDOWS.every(w => (c.windows[w] || 0) >= t.vacancyPerWindow) && c.weekend > 0 && c.weekday > 0 && c.maxGap <= (t.vacancyMaxGap ?? 14)) {
    return 'belegt';
  }
  if (stat.n >= t.minObs && stat.ci[1] != null && stat.ci[1] < t.suspectUpper) return 'verdacht';
  return null;
}

export const VACANCY_LABEL = { belegt: 'Leerstand belegt', verdacht: 'Leerstand-Verdacht' };

/** Statistik je Platz (≙ Blatt Auswertung + Dashboard + Zusatz) */
export function placeStats(rounds, places, t) {
  return places.map(p => {
    const st = {
      id: p.id, label: p.label, note: p.note || '', B: 0, F: 0, G: 0, U: 0,
      byWindow: Object.fromEntries(WINDOWS.map(w => [w, { B: 0, F: 0 }])),
      byWeekday: Object.fromEntries(WEEKDAY_ORDER.map(d => [d, { B: 0, F: 0 }]))
    };
    for (const r of rounds) {
      const s = r.obs[p.id]?.s;
      if (!s) continue;
      st[s]++;
      if (s === 'B' || s === 'F') {
        const w = r.calendar?.window;
        if (w && st.byWindow[w]) st.byWindow[w][s]++;
        const d = r.calendar?.wd ?? new Date(r.startedAt).getDay();
        if (st.byWeekday[d]) st.byWeekday[d][s]++;
      }
    }
    st.obs = st.B + st.F + st.G + st.U;
    st.n = st.B + st.F;
    st.quote = st.n ? st.B / st.n : null;
    st.freeQuote = st.n ? st.F / st.n : null;
    st.windowQuote = Object.fromEntries(WINDOWS.map(w => {
      const x = st.byWindow[w]; const n = x.B + x.F;
      return [w, n ? x.B / n : null];
    }));
    st.weekdayQuote = Object.fromEntries(WEEKDAY_ORDER.map(d => {
      const x = st.byWeekday[d]; const n = x.B + x.F;
      return [d, n ? x.B / n : null];
    }));
    st.ci = wilson(st.B, st.n);
    st.bewertung = bewertung(st.n, st.quote, t);
    st.streak = freeStreaks(rounds, p.id);
    st.vacancy = vacancyStatus(st, t);
    return st;
  });
}

/** Abdeckungsmatrix Wochentag × Zeitfenster */
export function coverage(rounds) {
  const m = {};
  for (const d of WEEKDAY_ORDER) m[d] = Object.fromEntries(WINDOWS.map(w => [w, 0]));
  for (const r of rounds) {
    const d = r.calendar?.wd ?? new Date(r.startedAt).getDay();
    const w = r.calendar?.window;
    if (m[d] && w) m[d][w]++;
  }
  // größte Lücke: kleinste Anzahl; bei Gleichstand Nacht/Abend/Wochenende bevorzugt (meist unterrepräsentiert)
  const prioW = { Nacht: 0, Abend: 1, Morgen: 2, Tag: 3 };
  let gap = null;
  for (const d of WEEKDAY_ORDER) for (const w of WINDOWS) {
    const c = m[d][w];
    const cand = { wd: d, window: w, count: c, prio: prioW[w] * 10 + (d === 0 || d === 6 ? 0 : 1) };
    if (!gap || c < gap.count || (c === gap.count && cand.prio < gap.prio)) gap = cand;
  }
  const windowTotals = Object.fromEntries(WINDOWS.map(w => [w, WEEKDAY_ORDER.reduce((a, d) => a + m[d][w], 0)]));
  return { matrix: m, gap, windowTotals };
}

/** Mittlere Auslastung je Wetterkategorie und je Zeitfenster */
export function groupedOcc(rounds, placeIds, keyFn) {
  const g = new Map();
  for (const r of rounds) {
    const occ = roundCounts(r, placeIds).occ;
    if (occ == null) continue;
    const k = keyFn(r);
    if (!g.has(k)) g.set(k, []);
    g.get(k).push(occ);
  }
  return [...g.entries()].map(([k, v]) => ({ key: k, n: v.length, mean: v.reduce((a, b) => a + b, 0) / v.length }));
}

export function timeline(rounds, placeIds) {
  return rounds.map(r => ({ t: r.startedAt, occ: roundCounts(r, placeIds).occ, id: r.id }));
}
