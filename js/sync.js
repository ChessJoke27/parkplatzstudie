// Optionale Synchronisation über eine einzelne verschlüsselte Datei in einem privaten GitHub-Repository.
// Das Token braucht nur Zugriff auf dieses Repo mit "Contents: Read and write".
import { encryptJSON, decryptJSON, unlockWithPassphrase } from './crypto.js';
import { b64, unb64, isoBerlin } from './util.js';

const te = new TextEncoder(), td = new TextDecoder();
const newer = (a, b) => new Date(a?.updatedAt || 0) >= new Date(b?.updatedAt || 0);

function mergeById(a = [], b = []) {
  const m = new Map();
  for (const x of a) m.set(x.id, x);
  for (const y of b) { const x = m.get(y.id); if (!x || !newer(x, y)) m.set(y.id, y); }
  return [...m.values()];
}

/** Lokale und entfernte Daten vereinigen; bei gleicher ID gewinnt der neuere Stand. */
export function mergeData(local, remote) {
  if (!remote) return local;
  const out = { ...local };
  out.rounds = mergeById(local.rounds, remote.rounds)
    .sort((a, b) => new Date(a.startedAt) - new Date(b.startedAt));
  out.places = mergeById(local.places, remote.places);
  const s = newer(local.settings, remote.settings) ? local.settings : remote.settings;
  // gerätespezifische Einstellungen bleiben lokal
  out.settings = { ...s, sync: local.settings.sync, lastBackupAt: local.settings.lastBackupAt, lockMinutes: local.settings.lockMinutes };
  out.activeRound = local.activeRound;
  return out;
}

function api(cfg, path, init = {}) {
  const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/${path}`;
  return fetch(url, {
    ...init,
    cache: 'no-store',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${cfg.token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.body ? { 'Content-Type': 'application/json' } : {})
    }
  });
}

async function getRemote(cfg) {
  const r = await api(cfg, `contents/${encodeURIComponent(cfg.path || 'parkplatz.sync.json')}`);
  if (r.status === 404) return null;
  if (r.status === 401 || r.status === 403) throw new Error('GitHub lehnt das Token ab (abgelaufen oder ohne Zugriff auf das Repository).');
  if (!r.ok) throw new Error('GitHub-Fehler ' + r.status);
  const j = await r.json();
  const text = td.decode(unb64(j.content.replace(/\s/g, '')));
  return { sha: j.sha, file: JSON.parse(text) };
}

async function putRemote(cfg, file, sha) {
  const body = { message: 'sync', content: b64(te.encode(JSON.stringify(file))) };
  if (sha) body.sha = sha;
  const r = await api(cfg, `contents/${encodeURIComponent(cfg.path || 'parkplatz.sync.json')}`, { method: 'PUT', body: JSON.stringify(body) });
  if (r.status === 409 || r.status === 422) return null; // Konflikt -> erneut versuchen
  if (!r.ok) throw new Error('GitHub-Fehler beim Schreiben ' + r.status);
  return (await r.json()).content.sha;
}

/** Synchronisieren. Gibt die zusammengeführten Daten zurück. */
export async function syncNow(data, dek, meta) {
  const cfg = data.settings.sync;
  if (!cfg?.owner || !cfg?.repo || !cfg?.token) throw new Error('Synchronisation ist nicht eingerichtet.');
  for (let attempt = 0; attempt < 3; attempt++) {
    const remote = await getRemote(cfg);
    let merged = data;
    if (remote) {
      let rdata;
      try { rdata = await decryptJSON(dek, remote.file.data); }
      catch { throw new Error('Die Datei auf GitHub wurde mit einem anderen Schlüssel verschlüsselt. Bitte auf diesem Gerät „Von GitHub wiederherstellen“ verwenden.'); }
      merged = mergeData(data, rdata);
    }
    const toUpload = { ...merged, settings: { ...merged.settings, sync: null } }; // Token nicht hochladen
    const file = { format: 'parkplatz-sync', v: 1, meta: { ...meta, prf: null }, data: await encryptJSON(dek, toUpload), at: null };
    const sha = await putRemote(cfg, file, remote?.sha);
    if (sha) {
      merged.settings.sync = { ...cfg, lastSync: isoBerlin(), lastSha: sha };
      return merged;
    }
  }
  throw new Error('Synchronisation fehlgeschlagen (gleichzeitige Änderung). Bitte erneut versuchen.');
}

/** Für ein neues Gerät: entfernte Datei laden und mit der Passphrase öffnen. */
export async function restoreFromGitHub(cfg, passphrase) {
  const remote = await getRemote(cfg);
  if (!remote) throw new Error('Auf GitHub wurde noch keine Sync-Datei gefunden.');
  const meta = remote.file.meta;
  const dek = await unlockWithPassphrase(meta, passphrase);
  const data = await decryptJSON(dek, remote.file.data);
  data.settings.sync = { ...cfg, lastSync: isoBerlin(), lastSha: remote.sha };
  return { meta, dek, data };
}
