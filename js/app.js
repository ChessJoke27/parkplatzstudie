// Gemeinsamer App-Kontext: Daten, Navigation, Dialoge.
import { h, clear } from './util.js';
import { session, save, saveNow } from './store.js';

export const app = {
  version: 'dev',
  ferien: {},
  routes: {},
  current: null,
  filters: {},          // Auswertungsfilter
  analysisTab: 'parken',
  parkSlot: null,
  get data() { return session.data; },
  save, saveNow,
  roundActive: false
};

export function ferienFor(land) { return app.ferien[land] || []; }

// ---------- Navigation (Hash-Routen) ----------
export function route(name, fn) { app.routes[name] = fn; }
export function go(path, replace = false) {
  const h = '#/' + path.replace(/^#?\/?/, '');
  if (replace) history.replaceState(null, '', h); else if (location.hash !== h) history.pushState(null, '', h);
  render();
}
export function back(fallback = 'start') {
  if (history.length > 1 && app.cameFromApp) history.back(); else go(fallback, true);
}
export function render() {
  const root = document.getElementById('app');
  const path = (location.hash.replace(/^#\/?/, '') || 'start').split('/');
  const fn = app.routes[path[0]] || app.routes.start;
  app.current = path[0];
  app.cameFromApp = true;
  clear(root);
  const node = fn(...path.slice(1).map(decodeURIComponent));
  if (node) root.appendChild(node);
  window.scrollTo(0, 0);
}

// ---------- Tabbar ----------
const ICONS = {
  start: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  auswertung: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  verlauf: 'M12 7v5l3 2M21 12a9 9 0 1 1-3-6.7M21 4v4h-4',
  einstellungen: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z'
};
export function icon(name) {
  return h('svg:svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
    h('svg:path', { d: ICONS[name] }));
}
export function tabbar(active) {
  const tabs = [['start', 'Start'], ['auswertung', 'Auswertung'], ['verlauf', 'Verlauf'], ['einstellungen', 'Einstellungen']];
  return h('nav', { class: 'tabbar' }, tabs.map(([k, l]) =>
    h('button', { class: active === k ? 'on' : '', onclick: () => go(k), 'aria-label': l }, icon(k), l)));
}
export function page(active, ...children) {
  return h('div', {}, h('main', { class: 'page' }, ...children), tabbar(active));
}
export function head(title, sub, right) {
  return h('header', { class: 'page-head' },
    h('div', { class: 'grow' }, h('h1', {}, title), sub ? h('div', { class: 'sub' }, sub) : null), right || null);
}
export function backBtn(label = 'Zurück', fallback = 'start') {
  return h('button', { class: 'back no-print', onclick: () => back(fallback) }, '‹ ' + label);
}

// ---------- Dialoge ----------
export function toast(text, ms = 2600) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = h('div', { class: 'toast', role: 'status' }, text);
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

export function sheet(title, content, { onClose } = {}) {
  // close(): von Knöpfen im Sheet – Ergebnis setzt der Knopf selbst.
  // dismiss(): Tipp neben das Sheet – gilt als Abbrechen.
  const close = () => bd.remove();
  const dismiss = () => { close(); onClose?.(); };
  const bd = h('div', { class: 'backdrop', onclick: e => { if (e.target === bd) dismiss(); } },
    h('div', { class: 'sheet', role: 'dialog', 'aria-label': title },
      h('div', { class: 'grab' }), title ? h('h2', {}, title) : null,
      typeof content === 'function' ? content(close) : content));
  document.body.appendChild(bd);
  return close;
}

export function confirmBox(text, { ok = 'OK', cancel = 'Abbrechen', danger = false, title = '' } = {}) {
  return new Promise(res => {
    sheet(title, close => h('div', {},
      h('p', { class: 'muted' }, text),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn', onclick: () => { close(); res(false); } }, cancel),
        h('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), onclick: () => { close(); res(true); } }, ok))),
    { onClose: () => res(false) });
  });
}

export function choose(title, options, current) {
  return new Promise(res => {
    sheet(title, close => h('div', { class: 'opts' },
      options.map(o => {
        const [val, label] = Array.isArray(o) ? o : [o, o];
        return h('button', { class: 'btn block' + (val === current ? ' primary' : ''), onclick: () => { close(); res(val); } }, label);
      })), { onClose: () => res(undefined) });
  });
}

export function askText(title, { value = '', placeholder = '', multiline = false, ok = 'Speichern', hint = '' } = {}) {
  return new Promise(res => {
    const inp = multiline
      ? h('textarea', { placeholder, value })
      : h('input', { type: 'text', placeholder, value, enterkeyhint: 'done' });
    sheet(title, close => {
      const done = () => { close(); res(inp.value.trim()); };
      if (!multiline) inp.addEventListener('keydown', e => { if (e.key === 'Enter') done(); });
      setTimeout(() => inp.focus(), 60);
      return h('div', {},
        hint ? h('p', { class: 'muted small' }, hint) : null,
        h('label', { class: 'field' }, inp),
        h('div', { class: 'btn-row' },
          h('button', { class: 'btn', onclick: () => { close(); res(null); } }, 'Abbrechen'),
          h('button', { class: 'btn primary', onclick: done }, ok)));
    }, { onClose: () => res(null) });
  });
}

/** Kurzes haptisches Feedback (iOS 18+: Trick über Schalter-Element; sonst Vibration falls vorhanden) */
let hapticLabel = null;
export function haptic() {
  try {
    if (navigator.vibrate) { navigator.vibrate(12); return; }
    if (!hapticLabel) {
      const inp = h('input', { type: 'checkbox', switch: true, id: 'haptic-sw' });
      hapticLabel = h('label', { for: 'haptic-sw', class: 'sr', 'aria-hidden': 'true' }, inp);
      document.body.appendChild(hapticLabel);
    }
    hapticLabel.click();
  } catch { /* ohne Feedback weiter */ }
}

export function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}
export function isIOS() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
