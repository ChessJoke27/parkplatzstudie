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

/** Zustand normalisieren: früheres „Unklar“ bedeutete „Gesperrt“ (Parkplatzsperre) */
export const stateOf = (round, id) => { const s = round.obs[id]?.s; return s === 'U' ? 'G' : s; };

/** Zählung eines Rundgangs. Auslastung = nicht nutzbare Plätze (belegt oder gesperrt) / alle erfassten */
export function roundCounts(round, placeIds) {
  const c = { B: 0, F: 0, G: 0, missing: 0 };
  for (const id of placeIds) {
    const s = stateOf(round, id);
    if (s && c[s] !== undefined) c[s]++; else c.missing++;
  }
  const n = c.B + c.F + c.G;
  c.occ = n ? (c.B + c.G) / n : null;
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
    const s = stateOf(r, placeId);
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
    } else if (s === 'B' || s === 'G') {
      close(); cur = null; lastInformative = s;
    }
    // fehlend: unterbricht nicht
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
      id: p.id, label: p.label, note: p.note || '', B: 0, F: 0, G: 0,
      byWindow: Object.fromEntries(WINDOWS.map(w => [w, { B: 0, F: 0 }])),
      byWeekday: Object.fromEntries(WEEKDAY_ORDER.map(d => [d, { B: 0, F: 0 }]))
    };
    for (const r of rounds) {
      const s = stateOf(r, p.id);
      if (!s || st[s] === undefined) continue;
      st[s]++;
      const k = s === 'F' ? 'F' : 'B'; // belegt oder gesperrt = nicht nutzbar
      const w = r.calendar?.window;
      if (w && st.byWindow[w]) st.byWindow[w][k]++;
      const d = r.calendar?.wd ?? new Date(r.startedAt).getDay();
      if (st.byWeekday[d]) st.byWeekday[d][k]++;
    }
    st.n = st.obs = st.B + st.F + st.G;
    st.blocked = st.B + st.G;
    st.quote = st.n ? st.blocked / st.n : null;
    st.freeQuote = st.n ? st.F / st.n : null;
    st.windowQuote = Object.fromEntries(WINDOWS.map(w => {
      const x = st.byWindow[w]; const n = x.B + x.F;
      return [w, n ? x.B / n : null];
    }));
    st.weekdayQuote = Object.fromEntries(WEEKDAY_ORDER.map(d => {
      const x = st.byWeekday[d]; const n = x.B + x.F;
      return [d, n ? x.B / n : null];
    }));
    st.ci = wilson(st.blocked, st.n);
    st.freeCi = wilson(st.F, st.n);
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

// ---------------- Wo und wann am sichersten parken? ----------------

/** Zeitfenster eines Zeitpunkts als Slot {wd, window, weekend} */
export function slotOf(cal) { return { wd: cal.wd, window: cal.window, weekend: !!cal.weekend }; }

const LEVELS = [
  ['exact', 'gleicher Wochentag, gleiches Zeitfenster', (r, s) => r.calendar?.wd === s.wd && r.calendar?.window === s.window],
  ['daytype', 'gleiche Tagesart, gleiches Zeitfenster', (r, s) => !!r.calendar?.weekend === s.weekend && r.calendar?.window === s.window],
  ['window', 'gleiches Zeitfenster, alle Tage', (r, s) => r.calendar?.window === s.window],
  ['all', 'alle Rundgänge', () => true]
];

export const PARK_GROUPS = {
  immer: { label: 'Immer frei', hint: 'In keinem einzigen Rundgang belegt oder gesperrt – die sicherste Wahl.' },
  meist: { label: 'Fast immer frei', hint: 'Insgesamt nur selten belegt und zu dieser Zeit meist frei.' },
  zeitweise: { label: 'Nur zu dieser Zeit oft frei', hint: 'Sonst häufig belegt. Kann jederzeit doch belegt sein – nur als Notlösung.' }
};

/**
 * Wo kann man zu einem Zeitpunkt am sichersten parken?
 * Entscheidend ist zuerst, wie verlässlich ein Platz INSGESAMT frei ist (über alle Rundgänge),
 * erst danach, wie oft er im gewählten Zeitfenster frei war.
 * Gruppen: immer (nie belegt/gesperrt) · meist (insgesamt ≥ meistShare frei) · zeitweise (nur im Zeitfenster oft frei).
 */
export function parkingRanking(rounds, places, slot, { minN = 3, meistShare = 0.75, slotShare = 0.5 } = {}) {
  const out = [];
  for (const p of places) {
    let F = 0, n = 0;
    for (const r of rounds) { const s = stateOf(r, p.id); if (!s) continue; n++; if (s === 'F') F++; }
    if (!n || !F) continue;
    // Zeitfenster: genaueste Ebene mit genug Beobachtungen
    let sl = null;
    for (const [key, label, match] of LEVELS) {
      let f = 0, m = 0;
      for (const r of rounds) {
        if (!match(r, slot)) continue;
        const s = stateOf(r, p.id);
        if (!s) continue;
        m++; if (s === 'F') f++;
      }
      if (m >= minN || key === 'all') { sl = { F: f, n: m, free: m ? f / m : null, level: key, levelLabel: label }; break; }
    }
    const free = F / n;
    const group = F === n ? 'immer' : free >= meistShare ? 'meist' : 'zeitweise';
    if (group !== 'immer' && (sl.free == null || sl.free < slotShare)) continue; // zu dieser Zeit meist nicht frei
    out.push({
      id: p.id, label: p.label, note: p.note || '', group,
      F, n, free, lower: wilson(F, n)[0],
      slotF: sl.F, slotN: sl.n, slotFree: sl.free, level: sl.level, levelLabel: sl.levelLabel
    });
  }
  const gOrder = { immer: 0, meist: 1, zeitweise: 2 };
  return out.sort((a, b) => gOrder[a.group] - gOrder[b.group] || b.lower - a.lower || (b.slotFree ?? 0) - (a.slotFree ?? 0) || b.n - a.n);
}

/** Mittlere Zahl freier Plätze je Wochentag × Zeitfenster */
export function freeByTime(rounds, placeIds) {
  const m = {};
  for (const d of WEEKDAY_ORDER) m[d] = Object.fromEntries(WINDOWS.map(w => [w, { sum: 0, n: 0 }]));
  for (const r of rounds) {
    const d = r.calendar?.wd, w = r.calendar?.window;
    if (!m[d] || !w) continue;
    m[d][w].sum += roundCounts(r, placeIds).F; m[d][w].n++;
  }
  for (const d of WEEKDAY_ORDER) for (const w of WINDOWS) { const x = m[d][w]; x.mean = x.n ? x.sum / x.n : null; }
  return m;
}
