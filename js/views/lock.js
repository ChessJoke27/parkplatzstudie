// Einrichtung, Sperrbildschirm, Hinweis zur Installation.
import { h, pickFile } from '../util.js';
import { app, sheet, toast, isIOS, isStandalone } from '../app.js';
import { setupVault, unlock, unlockFaceId, vaultMeta, readBackup, adoptVault, addFaceId } from '../store.js';
import { passphraseStrength, prfAvailable } from '../crypto.js';
import { restoreFromGitHub } from '../sync.js';

const logo = () => h('img', { class: 'logo', src: 'icons/icon-192.png', alt: '' });

export function installView(onContinue) {
  return h('div', { class: 'lock' }, logo(),
    h('h1', {}, 'Parkplatzstudie'),
    h('p', {}, 'Zuerst die App auf den Home-Bildschirm legen. Danach startet sie wie eine normale App, funktioniert offline und aktualisiert sich selbst.'),
    h('ol', { class: 'steps' },
      h('li', {}, 'Unten in Safari auf das Teilen-Symbol tippen (Quadrat mit Pfeil nach oben).'),
      h('li', {}, '„Zum Home-Bildschirm“ wählen und „Hinzufügen“ tippen.'),
      h('li', {}, 'Die App über das neue Symbol „Parkplatz“ öffnen und dort einrichten.')),
    h('div', { class: 'card info small' },
      'Wichtig: Safari und die Home-Bildschirm-App haben auf dem iPhone getrennte Speicher. Richte die App deshalb erst in der Home-Bildschirm-App ein.'),
    h('button', { class: 'btn ghost', onclick: onContinue }, 'Trotzdem im Browser verwenden'));
}

function strengthMeter(inp) {
  const bar = h('i');
  const label = h('div', { class: 'tiny muted' }, ' ');
  const upd = () => {
    const bits = passphraseStrength(inp.value);
    const pct = Math.min(100, bits / 90 * 100);
    bar.style.width = pct + '%';
    bar.style.background = bits < 50 ? 'var(--belegt)' : bits < 70 ? 'var(--unklar)' : 'var(--frei)';
    label.textContent = !inp.value ? 'Mindestens 12 Zeichen. Gut: mehrere Wörter, z. B. „Laterne Kiesweg Sonntag 7“.'
      : bits < 50 ? 'Schwach' : bits < 70 ? 'Mittel' : 'Stark';
  };
  inp.addEventListener('input', upd); upd();
  return [h('div', { class: 'meter' }, bar), label];
}

export function setupView(onDone) {
  const p1 = h('input', { type: 'password', autocomplete: 'new-password', placeholder: 'Passphrase' });
  const p2 = h('input', { type: 'password', autocomplete: 'new-password', placeholder: 'Passphrase wiederholen' });
  const ack = h('input', { type: 'checkbox' });
  const err = h('div', { class: 'err' });
  const btn = h('button', { class: 'btn primary block' }, 'Einrichten');
  btn.addEventListener('click', async () => {
    err.textContent = '';
    if (p1.value.length < 12) { err.textContent = 'Die Passphrase muss mindestens 12 Zeichen haben.'; return; }
    if (p1.value !== p2.value) { err.textContent = 'Die beiden Eingaben stimmen nicht überein.'; return; }
    if (!ack.checked) { err.textContent = 'Bitte bestätigen, dass die Passphrase sicher notiert ist.'; return; }
    btn.disabled = true; btn.textContent = 'Verschlüssle …';
    try { await setupVault(p1.value); onDone({ fresh: true }); }
    catch (e) { err.textContent = 'Einrichtung fehlgeschlagen: ' + e.message; btn.disabled = false; btn.textContent = 'Einrichten'; }
  });
  return h('div', { class: 'lock' }, logo(),
    h('h1', {}, 'Einrichten'),
    h('p', {}, 'Alle Beobachtungen werden auf diesem Gerät mit AES-256 verschlüsselt. Den Schlüssel bildet deine Passphrase. Sie wird nirgends gespeichert.'),
    h('label', { class: 'field' }, h('span', {}, 'Passphrase'), p1, ...strengthMeter(p1)),
    h('label', { class: 'field' }, h('span', {}, 'Wiederholen'), p2),
    h('label', { class: 'check' }, ack, h('span', { class: 'small' }, 'Ich habe die Passphrase sicher notiert (z. B. im Passwort-Manager). Ohne sie lassen sich die Daten nicht wiederherstellen.')),
    err, btn,
    h('div', { class: 'row', style: { marginTop: '18px', justifyContent: 'center', flexWrap: 'wrap', gap: '4px' } },
      h('button', { class: 'btn ghost small', onclick: () => restoreBackupSheet(onDone) }, 'Aus Backup-Datei wiederherstellen'),
      h('button', { class: 'btn ghost small', onclick: () => restoreGitHubSheet(onDone) }, 'Von GitHub wiederherstellen')));
}

function restoreBackupSheet(onDone) {
  pickFile('.parkplatz,application/json,.json').then(file => {
    if (!file) return;
    const pass = h('input', { type: 'password', placeholder: 'Passphrase der Sicherung' });
    const err = h('div', { class: 'err' });
    sheet('Backup wiederherstellen', close => h('div', {},
      h('p', { class: 'muted small' }, file.name),
      h('label', { class: 'field' }, pass), err,
      h('button', {
        class: 'btn primary block', onclick: async e => {
          e.target.disabled = true;
          try {
            const { meta, dek, data } = await readBackup(await file.text(), pass.value);
            await adoptVault(meta, dek, data);
            close(); onDone({ restored: true });
          } catch { err.textContent = 'Passphrase falsch oder Datei beschädigt.'; e.target.disabled = false; }
        }
      }, 'Wiederherstellen')));
  });
}

function restoreGitHubSheet(onDone) {
  const owner = h('input', { type: 'text', placeholder: 'GitHub-Benutzer', value: 'ChessJoke27', autocapitalize: 'off' });
  const repo = h('input', { type: 'text', placeholder: 'Repository', value: 'parkplatz-daten', autocapitalize: 'off' });
  const token = h('input', { type: 'password', placeholder: 'Fine-grained Token' });
  const pass = h('input', { type: 'password', placeholder: 'Passphrase' });
  const err = h('div', { class: 'err' });
  sheet('Von GitHub wiederherstellen', close => h('div', {},
    h('div', { class: 'grid2' }, h('label', { class: 'field' }, h('span', {}, 'Benutzer'), owner), h('label', { class: 'field' }, h('span', {}, 'Repository'), repo)),
    h('label', { class: 'field' }, h('span', {}, 'Token'), token),
    h('label', { class: 'field' }, h('span', {}, 'Passphrase'), pass), err,
    h('button', {
      class: 'btn primary block', onclick: async e => {
        e.target.disabled = true; err.textContent = '';
        try {
          const cfg = { owner: owner.value.trim(), repo: repo.value.trim(), path: 'parkplatz.sync.json', token: token.value.trim() };
          const { meta, dek, data } = await restoreFromGitHub(cfg, pass.value);
          await adoptVault(meta, dek, data);
          close(); onDone({ restored: true });
        } catch (x) { err.textContent = x.name === 'OperationError' ? 'Passphrase falsch.' : x.message; e.target.disabled = false; }
      }
    }, 'Wiederherstellen')));
}

export function lockView(onUnlocked) {
  const pass = h('input', { type: 'password', autocomplete: 'current-password', placeholder: 'Passphrase', enterkeyhint: 'go' });
  const err = h('div', { class: 'err' });
  const btn = h('button', { class: 'btn primary block' }, 'Entsperren');
  const tryPass = async () => {
    if (!pass.value) return;
    btn.disabled = true; btn.textContent = 'Entsperre …'; err.textContent = '';
    try { await unlock(pass.value); onUnlocked(); }
    catch { err.textContent = 'Passphrase ist falsch.'; btn.disabled = false; btn.textContent = 'Entsperren'; pass.select(); }
  };
  btn.addEventListener('click', tryPass);
  pass.addEventListener('keydown', e => { if (e.key === 'Enter') tryPass(); });
  const faceBtn = h('button', { class: 'btn primary block hidden', style: { marginBottom: '14px', minHeight: '58px', fontSize: '1.1rem' } }, 'Mit Face ID entsperren');
  const tryFace = async () => {
    err.textContent = '';
    try { await unlockFaceId(); onUnlocked(); }
    catch (e) { if (e.name !== 'NotAllowedError' && e.name !== 'AbortError') err.textContent = 'Face ID hat nicht geklappt. Bitte Passphrase verwenden.'; }
  };
  faceBtn.addEventListener('click', tryFace);
  vaultMeta().then(m => { if (m?.prf) { faceBtn.classList.remove('hidden'); tryFace(); } else setTimeout(() => pass.focus(), 100); });
  return h('div', { class: 'lock' }, logo(),
    h('h1', {}, 'Parkplatzstudie'),
    h('p', {}, 'Gesperrt. Die Daten sind verschlüsselt.'),
    faceBtn,
    h('label', { class: 'field' }, pass), err, btn);
}

/** Nach der Einrichtung: Face ID anbieten und Excel-Import vorschlagen */
export function afterSetupView(onDone, importFn) {
  const face = prfAvailable() && isStandalone();
  const status = h('div', { class: 'small muted' });
  return h('div', { class: 'lock' }, logo(),
    h('h1', {}, 'Fertig eingerichtet'),
    h('p', {}, 'Zwei optionale Schritte. Beides geht auch später in den Einstellungen.'),
    face ? h('div', { class: 'card' },
      h('h2', {}, 'Face ID'),
      h('p', { class: 'muted small' }, 'Damit entsperrst du die App ohne Passphrase. Die Passphrase bleibt als Rückfall.'),
      h('button', {
        class: 'btn block', onclick: async e => {
          e.target.disabled = true;
          try { await addFaceId(); e.target.textContent = 'Face ID aktiv ✓'; }
          catch (x) { e.target.disabled = false; toast(x.name === 'NotAllowedError' ? 'Abgebrochen.' : x.message); }
        }
      }, 'Face ID einrichten')) : null,
    h('div', { class: 'card' },
      h('h2', {}, 'Bisherige Excel-Tabelle'),
      h('p', { class: 'muted small' }, 'Die Rundgänge und Bemerkungen aus „Parkplatzstudie_2.xlsx“ übernehmen.'),
      h('button', { class: 'btn block', onclick: async () => { const r = await importFn(); if (r) status.textContent = r; } }, 'Excel-Datei importieren'),
      status),
    h('button', { class: 'btn primary block', onclick: onDone }, 'Los geht’s'));
}

export { isIOS };
