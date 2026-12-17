// Einstiegspunkt: Start, Sperre, Routen, Updates.
import { h, clear } from './util.js';
import { app, route, render, go, toast, isIOS, isStandalone } from './app.js';
import { hasVault, isUnlocked, lock, saveNow, session } from './store.js';
import { VERSION } from './version.js';
import { installView, setupView, lockView, afterSetupView } from './views/lock.js';
import { startView } from './views/start.js';
import { roundView, summaryView } from './views/round.js';
import { analysisView, placeView, reportView } from './views/analysis.js';
import { historyView, roundDetailView } from './views/history.js';
import { settingsView, helpView, importExcelFlow, backgroundSync } from './views/settings.js';

app.version = VERSION;

route('start', startView);
route('rundgang', roundView);
route('abschluss', summaryView);
route('auswertung', analysisView);
route('platz', placeView);
route('bericht', reportView);
route('verlauf', historyView);
route('rundgang-detail', roundDetailView);
route('einstellungen', settingsView);
route('hilfe', helpView);

const root = () => document.getElementById('app');
function show(node) { clear(root()); root().appendChild(node); window.scrollTo(0, 0); }

// ---------- Sperre bei Inaktivität ----------
let lastActive = Date.now(), hiddenAt = 0;
['pointerdown', 'keydown', 'touchstart'].forEach(ev => addEventListener(ev, () => { lastActive = Date.now(); }, { passive: true, capture: true }));
const lockAfter = () => (session.data?.settings.lockMinutes || 10) * 60000;
async function autoLock() {
  if (!isUnlocked()) return;
  await saveNow();
  lock();
  document.querySelectorAll('.backdrop, .toast').forEach(e => e.remove());
  show(lockView(onUnlocked));
}
setInterval(() => { if (isUnlocked() && Date.now() - lastActive > lockAfter()) autoLock(); }, 20000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); if (isUnlocked()) saveNow(); }
  else if (hiddenAt && isUnlocked() && Date.now() - hiddenAt > lockAfter()) autoLock();
  else if (isUnlocked()) backgroundSync();
});
addEventListener('pagehide', () => { if (isUnlocked()) saveNow(); });

addEventListener('popstate', () => { if (isUnlocked()) render(); });

function onUnlocked() {
  lastActive = Date.now();
  render();
  setTimeout(() => backgroundSync(), 1500);
  if (pendingReg) showUpdateBanner(pendingReg);
}

// ---------- Updates ----------
let pendingReg = null, reloading = false;
function showUpdateBanner(reg) {
  pendingReg = reg;
  if (app.roundActive || !isUnlocked() || document.querySelector('.banner')) return;
  const b = h('div', { class: 'banner', role: 'status' },
    h('div', { class: 'grow small' }, h('strong', {}, 'Neue Version verfügbar'), h('div', {}, 'Deine Daten bleiben unverändert.')),
    h('button', { class: 'btn small', onclick: async () => {
      b.remove(); await saveNow();
      (reg.waiting || pendingReg?.waiting)?.postMessage('SKIP_WAITING');
      setTimeout(() => location.reload(), 1500);
    } }, 'Aktualisieren'),
    h('button', { class: 'btn ghost small', style: { color: 'inherit' }, onclick: () => b.remove(), 'aria-label': 'Später' }, '✕'));
  document.body.appendChild(b);
}
// Nach dem Rundgang ein ggf. zurückgehaltenes Update anbieten
addEventListener('hashchange', () => { if (pendingReg && !app.roundActive) showUpdateBanner(pendingReg); });

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker?.register('sw.js').then(reg => {
    const watch = w => w?.addEventListener('statechange', () => {
      if (w.state === 'installed' && navigator.serviceWorker.controller) showUpdateBanner(reg);
    });
    if (reg.waiting && navigator.serviceWorker.controller) showUpdateBanner(reg);
    watch(reg.installing);
    reg.addEventListener('updatefound', () => watch(reg.installing));
    setInterval(() => reg.update().catch(() => {}), 30 * 60000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(e => console.warn('Service Worker', e));
  navigator.serviceWorker?.addEventListener('controllerchange', () => {
    if (reloading) return; reloading = true; location.reload();
  });
}

// ---------- Start ----------
async function boot() {
  try {
    const r = await fetch('data/ferien.json');
    const f = await r.json();
    delete f._hinweis;
    app.ferien = f;
  } catch { app.ferien = {}; }

  if (await hasVault()) { show(lockView(onUnlocked)); return; }
  const setup = () => show(setupView(({ restored }) => {
    if (restored) { toast('Wiederhergestellt.'); go('start', true); return; }
    show(afterSetupView(() => go('start', true), importExcelFlow));
  }));
  if (isIOS() && !isStandalone() && !sessionStorage.getItem('pp-browser')) {
    show(installView(() => { sessionStorage.setItem('pp-browser', '1'); setup(); }));
  } else setup();
}
boot();
