// Speicher: IndexedDB mit verschlüsseltem Datensatz. Klartext existiert nur im Arbeitsspeicher.
import {
  generateDEK, createVaultMeta, unlockWithPassphrase, unlockWithPrf, encryptJSON, decryptJSON,
  changePassphrase, enrollPrf
} from './crypto.js';
import { defaultData, migrate, SCHEMA_VERSION } from './model.js';
import { isoBerlin } from './util.js';

const DB = 'parkplatzstudie', STORE = 'kv';
let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, mode);
    const st = t.objectStore(STORE);
    const out = fn(st);
    t.oncomplete = () => res(out?.result);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}
export const idbGet = k => tx('readonly', st => st.get(k));
export const idbSet = (k, v) => tx('readwrite', st => st.put(v, k));
export const idbDel = k => tx('readwrite', st => st.delete(k));

// ---------- Sitzung ----------
export const session = { meta: null, dek: null, data: null };
let saveTimer = null, savePromise = Promise.resolve(), dirty = false;
const listeners = new Set();
export const onSaved = fn => listeners.add(fn);

export async function hasVault() { return !!(await idbGet('meta')); }

export async function setupVault(passphrase, initialData = null) {
  const dek = await generateDEK();
  const meta = await createVaultMeta(passphrase, dek);
  const data = migrate(initialData || defaultData());
  session.meta = meta; session.dek = dek; session.data = data;
  await idbSet('meta', meta);
  await saveNow();
  requestPersistence();
  return data;
}

/** Übernimmt einen fertigen Tresor (aus Backup oder GitHub) */
export async function adoptVault(meta, dek, data) {
  session.meta = { ...meta, prf: null }; session.dek = dek; session.data = migrate(data);
  await idbSet('meta', session.meta);
  await saveNow();
  requestPersistence();
  return session.data;
}

async function openData() {
  const box = await idbGet('data');
  let data = box ? await decryptJSON(session.dek, box) : defaultData();
  if ((data.schemaVersion || 0) < SCHEMA_VERSION && box) await idbSet('data-before-migration', box);
  session.data = migrate(data);
  return session.data;
}

export async function unlock(passphrase) {
  const meta = await idbGet('meta');
  const dek = await unlockWithPassphrase(meta, passphrase);
  session.meta = meta; session.dek = dek;
  return openData();
}
export async function unlockFaceId() {
  const meta = await idbGet('meta');
  const dek = await unlockWithPrf(meta);
  session.meta = meta; session.dek = dek;
  return openData();
}
export async function vaultMeta() { return session.meta || idbGet('meta'); }

export function lock() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  session.dek = null; session.data = null;
}
export const isUnlocked = () => !!session.dek;

/** Speichern verzögert (bündelt schnelle Tipps) */
export function save(delay = 300) {
  dirty = true;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { saveTimer = null; saveNow(); }, delay);
}
export function saveNow() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  if (!session.dek || !session.data) return savePromise;
  const snapshot = JSON.parse(JSON.stringify(session.data));
  const dek = session.dek;
  dirty = false;
  savePromise = savePromise.then(async () => {
    const box = await encryptJSON(dek, snapshot);
    await idbSet('data', box);
    listeners.forEach(f => f());
  }).catch(e => { console.error('Speichern fehlgeschlagen', e); dirty = true; });
  return savePromise;
}
export const isDirty = () => dirty;

export async function setPassphrase(newPass) {
  session.meta = await changePassphrase(session.meta, session.dek, newPass);
  await idbSet('meta', session.meta);
}
export async function addFaceId() {
  session.meta = { ...session.meta, prf: await enrollPrf(session.dek) };
  await idbSet('meta', session.meta);
}
export async function removeFaceId() {
  session.meta = { ...session.meta, prf: null };
  await idbSet('meta', session.meta);
}

/** Verschlüsselte Backup-Datei (gleiches Format wie der Tresor) */
export async function makeBackup() {
  await saveNow();
  const data = JSON.parse(JSON.stringify(session.data));
  if (data.settings.sync) data.settings.sync = { ...data.settings.sync, token: '' };
  return JSON.stringify({
    format: 'parkplatz-backup', v: 1, createdAt: isoBerlin(),
    meta: { ...session.meta, prf: null }, data: await encryptJSON(session.dek, data)
  });
}
export async function readBackup(text, passphrase) {
  const f = JSON.parse(text);
  if (f.format !== 'parkplatz-backup' && f.format !== 'parkplatz-sync') throw new Error('Keine Parkplatzstudie-Sicherung.');
  const dek = await unlockWithPassphrase(f.meta, passphrase);
  const data = await decryptJSON(dek, f.data);
  return { meta: f.meta, dek, data };
}

export async function wipeAll() {
  lock();
  await idbDel('data'); await idbDel('meta'); await idbDel('data-before-migration');
}

export async function requestPersistence() {
  try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch { /* egal */ }
}
