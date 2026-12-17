// Wetter über Open-Meteo (kein Schlüssel, kein Konto). Gesendet werden nur Parkplatz-Koordinaten und Zeit.
import { berlinParts, pad, DAY_MS } from './util.js';

export const WEATHER_CATS = ['Trocken', 'Nass', 'Regen', 'Schnee', 'Sturm', 'Unbekannt'];

export const DEFAULT_WEATHER_THRESHOLDS = { stormGustKmh: 75, stormWindKmh: 62, minPrecipMm: 0.1, wetHours: 3 };

const RAIN_CODES = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]);
const SNOW_CODES = new Set([71, 73, 75, 77, 85, 86]);

export const WMO_TEXT = {
  0: 'klar', 1: 'überwiegend klar', 2: 'teils bewölkt', 3: 'bedeckt', 45: 'Nebel', 48: 'Reifnebel',
  51: 'leichter Niesel', 53: 'Niesel', 55: 'starker Niesel', 56: 'gefrierender Niesel', 57: 'gefrierender Niesel',
  61: 'leichter Regen', 63: 'Regen', 65: 'starker Regen', 66: 'gefrierender Regen', 67: 'gefrierender Regen',
  71: 'leichter Schneefall', 73: 'Schneefall', 75: 'starker Schneefall', 77: 'Schneegriesel',
  80: 'Regenschauer', 81: 'Regenschauer', 82: 'heftige Schauer', 85: 'Schneeschauer', 86: 'Schneeschauer',
  95: 'Gewitter', 96: 'Gewitter mit Hagel', 99: 'Gewitter mit Hagel'
};

/** Rohwerte -> Kategorie der Excel-Liste. Reihenfolge: Sturm, Schnee, Regen, Nass, Trocken */
export function classify(w, t = DEFAULT_WEATHER_THRESHOLDS) {
  if (!w) return 'Unbekannt';
  const min = t.minPrecipMm ?? 0.1;
  if ((w.gustKmh ?? 0) >= t.stormGustKmh || (w.windKmh ?? 0) >= t.stormWindKmh) return 'Sturm';
  if ((w.snowCm ?? 0) > 0 || SNOW_CODES.has(w.wmo)) return 'Schnee';
  if ((w.precipMm ?? 0) > min || RAIN_CODES.has(w.wmo)) return 'Regen';
  if ((w.precip3hMm ?? 0) > min) return 'Nass';
  return 'Trocken';
}

async function getJSON(url, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(timer); }
}

const HOURLY = 'temperature_2m,precipitation,snowfall,weather_code,wind_speed_10m,wind_gusts_10m,is_day';

/** Aktuelles Wetter. Liefert null bei Fehler/Zeitüberschreitung. */
export async function fetchCurrent(lat, lon, thresholds, timeoutMs = 3000) {
  if (lat == null || lon == null) return null;
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=temperature_2m,precipitation,rain,showers,snowfall,weather_code,wind_speed_10m,wind_gusts_10m,is_day` +
    `&hourly=precipitation&past_hours=${(thresholds?.wetHours ?? 3)}&forecast_hours=1` +
    `&daily=sunrise,sunset&forecast_days=1&timezone=Europe%2FBerlin`;
  try {
    const j = await getJSON(url, timeoutMs);
    const c = j.current;
    const hp = j.hourly?.precipitation || [];
    const n = thresholds?.wetHours ?? 3;
    const precip3h = hp.slice(0, n).reduce((a, b) => a + (b || 0), 0);
    const w = {
      tempC: c.temperature_2m, precipMm: c.precipitation, precip3hMm: round1(precip3h),
      snowCm: c.snowfall, windKmh: c.wind_speed_10m, gustKmh: c.wind_gusts_10m,
      wmo: c.weather_code, isDay: c.is_day === 1,
      sunrise: j.daily?.sunrise?.[0] ? j.daily.sunrise[0] : null,
      sunset: j.daily?.sunset?.[0] ? j.daily.sunset[0] : null
    };
    w.category = classify(w, thresholds);
    w.source = 'auto';
    return w;
  } catch { return null; }
}

/** Historisches Wetter für einen Zeitpunkt (zum Nachtragen). */
export async function fetchHistoric(lat, lon, iso, thresholds, timeoutMs = 8000) {
  const p = berlinParts(iso);
  const day = `${p.y}-${pad(p.m)}-${pad(p.d)}`;
  const prev = berlinParts(new Date(new Date(iso).getTime() - DAY_MS));
  const start = `${prev.y}-${pad(prev.m)}-${pad(prev.d)}`;
  const age = (Date.now() - new Date(iso).getTime()) / DAY_MS;
  const host = age > 80 ? 'https://archive-api.open-meteo.com/v1/archive' : 'https://api.open-meteo.com/v1/forecast';
  const url = `${host}?latitude=${lat}&longitude=${lon}&hourly=${HOURLY}&daily=sunrise,sunset` +
    `&start_date=${start}&end_date=${day}&timezone=Europe%2FBerlin`;
  try {
    const j = await getJSON(url, timeoutMs);
    const times = j.hourly.time; // 'YYYY-MM-DDTHH:00' lokal
    const target = `${day}T${pad(p.hh)}:00`;
    const i = times.indexOf(target);
    if (i < 0) return null;
    const H = j.hourly;
    const n = thresholds?.wetHours ?? 3;
    let precip3h = 0;
    for (let k = Math.max(0, i - n); k < i; k++) precip3h += H.precipitation[k] || 0;
    const di = (j.daily?.time || []).indexOf(day);
    const w = {
      tempC: H.temperature_2m[i], precipMm: H.precipitation[i], precip3hMm: round1(precip3h),
      snowCm: H.snowfall[i], windKmh: H.wind_speed_10m[i], gustKmh: H.wind_gusts_10m[i],
      wmo: H.weather_code[i], isDay: H.is_day[i] === 1,
      sunrise: di >= 0 ? j.daily.sunrise[di] : null, sunset: di >= 0 ? j.daily.sunset[di] : null
    };
    if (w.wmo == null && w.precipMm == null) return null;
    w.category = classify(w, thresholds);
    w.source = 'nachgetragen';
    return w;
  } catch { return null; }
}

/** Ortssuche (nur Ortsnamen, keine Hausnummern) */
export async function geocode(name) {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=8&language=de&format=json`;
  const j = await getJSON(url, 6000);
  return (j.results || []).map(r => ({
    name: [r.name, r.admin3 || r.admin2, r.admin1, r.country_code].filter(Boolean).join(', '),
    lat: round4(r.latitude), lon: round4(r.longitude)
  }));
}

export function weatherText(w) {
  if (!w || w.category === 'Unbekannt' && w.tempC == null) return 'Wetter unbekannt';
  const parts = [w.category];
  if (w.tempC != null) parts.push(`${Math.round(w.tempC)} °C`);
  if (w.wmo != null && WMO_TEXT[w.wmo]) parts.push(WMO_TEXT[w.wmo]);
  return parts.join(' · ');
}

const round1 = x => Math.round(x * 10) / 10;
const round4 = x => Math.round(x * 10000) / 10000;
