// Allgemeine Hilfsfunktionen. Kein innerHTML: alles wird über DOM-Knoten gebaut.

export const TZ = 'Europe/Berlin';

/** DOM-Knoten bauen: h('div', {class:'x', onclick:fn}, 'Text', kind, [kinder]) */
export function h(tag, attrs, ...children) {
  const svg = tag.startsWith('svg:');
  const el = svg
    ? document.createElementNS('http://www.w3.org/2000/svg', tag.slice(4))
    : document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k === 'value' && !svg) el.value = v;
      else if (k === 'checked' && !svg) el.checked = !!v;
      else if (k === 'class' && svg) el.setAttribute('class', v);
      else if (k === 'class') el.className = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  append(el, children);
  return el;
}
function append(el, children) {
  for (const c of children) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else if (c instanceof Node) el.appendChild(c);
    else el.appendChild(document.createTextNode(String(c)));
  }
}
export const s = (tag, attrs, ...ch) => h('svg:' + tag, attrs, ...ch);

export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

export function uuid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const x = [...b].map(v => v.toString(16).padStart(2, '0')).join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

// ---------- Zeit (immer Europe/Berlin) ----------
const partsFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', weekday: 'short'
});
const WD = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 0 };

/** Wanduhr-Bestandteile in Berlin für ein Date/ISO */
export function berlinParts(d) {
  const date = d instanceof Date ? d : new Date(d);
  const p = {};
  for (const { type, value } of partsFmt.formatToParts(date)) p[type] = value;
  return {
    y: +p.year, m: +p.month, d: +p.day, hh: +p.hour, mi: +p.minute, ss: +p.second,
    wd: WD[p.weekday]
  };
}

/** Berliner Wanduhrzeit -> Date (berücksichtigt Sommer-/Winterzeit) */
export function berlinToDate(y, m, d, hh = 0, mi = 0, ss = 0) {
  const target = Date.UTC(y, m - 1, d, hh, mi, ss);
  let t = target;
  for (let i = 0; i < 3; i++) {
    const p = berlinParts(new Date(t));
    const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mi, p.ss);
    t += target - asUtc;
  }
  return new Date(t);
}

/** ISO-String mit Berliner Offset, z. B. 2026-07-16T19:30:00+02:00 */
export function isoBerlin(d = new Date()) {
  const date = d instanceof Date ? d : new Date(d);
  const p = berlinParts(date);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mi, p.ss);
  const off = Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
  const sign = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}T${pad(p.hh)}:${pad(p.mi)}:${pad(p.ss)}${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}
export const pad = n => String(n).padStart(2, '0');

export function dateKey(iso) { const p = berlinParts(iso); return `${p.y}-${pad(p.m)}-${pad(p.d)}`; }

export function fmtDate(iso) { const p = berlinParts(iso); return `${pad(p.d)}.${pad(p.m)}.${p.y}`; }
export function fmtTime(iso) { const p = berlinParts(iso); return `${pad(p.hh)}:${pad(p.mi)}`; }
export function fmtDateTime(iso) { return `${fmtDate(iso)}, ${fmtTime(iso)}`; }
export function fmtPct(x, digits = 0) {
  if (x == null || Number.isNaN(x)) return '–';
  return (x * 100).toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits }) + ' %';
}
export function fmtNum(x, digits = 1) {
  if (x == null || Number.isNaN(x)) return '–';
  return x.toLocaleString('de-DE', { minimumFractionDigits: 0, maximumFractionDigits: digits });
}
export function relTime(iso, now = Date.now()) {
  const diff = (now - new Date(iso).getTime()) / 1000;
  if (diff < 90) return 'gerade eben';
  if (diff < 3600) return `vor ${Math.round(diff / 60)} Min.`;
  if (diff < 86400 * 1.5) return `vor ${Math.round(diff / 3600)} Std.`;
  return `vor ${Math.round(diff / 86400)} Tagen`;
}
export const DAY_MS = 86400000;

// ---------- Base64 ----------
export function b64(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function unb64(str) {
  const s = atob(str);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function debounce(fn, ms) {
  let t;
  const f = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  f.flush = (...a) => { clearTimeout(t); return fn(...a); };
  return f;
}

export function download(filename, data, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Datei teilen (iOS-Teilen-Menü) mit Fallback auf Download */
export async function shareFile(filename, data, type) {
  const file = new File([data], filename, { type });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  download(filename, file, type);
  return true;
}

export function pickFile(accept) {
  return new Promise(resolve => {
    const inp = h('input', { type: 'file', accept, style: { display: 'none' } });
    inp.addEventListener('change', () => { resolve(inp.files[0] || null); inp.remove(); });
    document.body.appendChild(inp);
    inp.click();
  });
}
