// Datenmodell, Standardwerte, Migrationen.
import { uuid, isoBerlin, pad } from './util.js';
import { DEFAULT_WEATHER_THRESHOLDS } from './weather.js';

export const SCHEMA_VERSION = 1;

export const STATES = {
  B: { key: 'B', label: 'Belegt', short: 'B', sym: '●' },
  F: { key: 'F', label: 'Frei', short: 'F', sym: '✓' },
  G: { key: 'G', label: 'Gesperrt', short: 'G', sym: '✕' }
};
export const STATE_FROM_TEXT = { belegt: 'B', frei: 'F', gesperrt: 'G', unklar: 'G' };

export const DEFAULT_THRESHOLDS = {
  minObs: 10, verySeldom: 0.2, seldom: 0.4, often: 0.75, almostAlways: 0.9,
  vacancyDays: 28, vacancyRounds: 15, vacancyPerWindow: 2, vacancyMaxGap: 14, suspectUpper: 0.15
};

export function placeLabel(i) { return 'P' + pad(i); }

export function makePlaces(n, start = 1) {
  const now = isoBerlin();
  return Array.from({ length: n }, (_, k) => ({
    id: placeLabel(start + k), label: placeLabel(start + k), order: start + k,
    active: true, note: '', updatedAt: now
  }));
}

export function defaultData() {
  const now = isoBerlin();
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: {
      // Standard: Rostock (Stadtmitte). In den Einstellungen auf den Parkplatz ändern.
      lot: { name: 'Parkplatz', lat: 54.0887, lon: 12.1405, placeName: 'Rostock (Standard)', bundesland: 'MV' },
      observers: ['Jesse', 'Anna', 'Beide'],
      lastObserver: 'Jesse',
      thresholds: { ...DEFAULT_THRESHOLDS },
      weather: { ...DEFAULT_WEATHER_THRESHOLDS },
      includeIncomplete: false,
      gridColumns: 6,
      lockMinutes: 10,
      sync: null, // { owner, repo, path, token, lastSync, lastSha }
      lastBackupAt: null,
      updatedAt: now
    },
    places: makePlaces(78),
    rounds: [],
    activeRound: null
  };
}

export function migrate(data) {
  if (!data || typeof data !== 'object') return defaultData();
  const d = data;
  const def = defaultData();
  d.settings = { ...def.settings, ...(d.settings || {}) };
  d.settings.thresholds = { ...DEFAULT_THRESHOLDS, ...(d.settings.thresholds || {}) };
  d.settings.weather = { ...DEFAULT_WEATHER_THRESHOLDS, ...(d.settings.weather || {}) };
  d.settings.lot = { ...def.settings.lot, ...(d.settings.lot || {}) };
  d.places = Array.isArray(d.places) && d.places.length ? d.places : def.places;
  d.rounds = Array.isArray(d.rounds) ? d.rounds : [];
  if (d.activeRound === undefined) d.activeRound = null;
  // „Unklar“ gibt es nicht mehr: es bedeutete immer eine Parkplatzsperre -> „Gesperrt“
  for (const r of [...d.rounds, d.activeRound].filter(Boolean)) {
    for (const o of Object.values(r.obs || {})) if (o.s === 'U') o.s = 'G';
  }
  d.schemaVersion = SCHEMA_VERSION;
  return d;
}

export function orderedPlaces(data, includeInactive = false) {
  return data.places
    .filter(p => includeInactive || p.active)
    .slice()
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}
export function placesById(data) {
  const m = new Map();
  for (const p of data.places) m.set(p.id, p);
  return m;
}
/** Plätze nach Nummer sortiert (für Tabellen, Raster) */
export function placesByNumber(data, includeInactive = false) {
  return data.places.filter(p => includeInactive || p.active).slice()
    .sort((a, b) => a.id.localeCompare(b.id, 'de', { numeric: true }));
}

export function newRound({ observer, weather, calendar, startedAt = isoBerlin() }) {
  return {
    id: uuid(), startedAt, endedAt: null, observer, complete: false, source: 'app',
    weather: weather || { category: 'Unbekannt', source: 'auto' },
    calendar, note: '', obs: {}, updatedAt: startedAt, deleted: false
  };
}

export function liveRounds(data) {
  return data.rounds.filter(r => !r.deleted);
}

/** Zählung eines Rundgangs über die gegebenen Plätze */
export function countRound(round, placeIds) {
  const c = { B: 0, F: 0, G: 0, missing: 0 };
  for (const id of placeIds) {
    const o = round.obs[id];
    if (o && c[o.s] !== undefined) c[o.s]++; else c.missing++;
  }
  c.occ = c.B + c.F + c.G > 0 ? (c.B + c.G) / (c.B + c.F + c.G) : null;
  return c;
}
