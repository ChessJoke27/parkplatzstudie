// Verschlüsselung mit der eingebauten Web Crypto API.
// Aufbau: zufälliger Datenschlüssel (DEK, AES-GCM 256). Er wird
//  a) mit einem aus der Passphrase abgeleiteten Schlüssel (PBKDF2-SHA-256) und
//  b) optional mit einem Face-ID-/Passkey-Schlüssel (WebAuthn-PRF)
// verschlüsselt gespeichert. Die Nutzdaten sind mit dem DEK verschlüsselt.
import { b64, unb64 } from './util.js';

const subtle = globalThis.crypto.subtle;
export const PBKDF2_ITER = 600000;
const enc = new TextEncoder(), dec = new TextDecoder();
const rand = n => globalThis.crypto.getRandomValues(new Uint8Array(n));

export async function deriveKEK(passphrase, salt, iter = PBKDF2_ITER) {
  const base = await subtle.importKey('raw', enc.encode(passphrase.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
  );
}

export function generateDEK() {
  return subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}

async function encBytes(key, bytes, aad) {
  const iv = rand(12);
  const p = { name: 'AES-GCM', iv };
  if (aad) p.additionalData = enc.encode(aad);
  const ct = await subtle.encrypt(p, key, bytes);
  return { iv: b64(iv), ct: b64(ct) };
}
async function decBytes(key, box, aad) {
  const p = { name: 'AES-GCM', iv: unb64(box.iv) };
  if (aad) p.additionalData = enc.encode(aad);
  return new Uint8Array(await subtle.decrypt(p, key, unb64(box.ct)));
}

export async function wrapDEK(dek, kek) {
  const raw = new Uint8Array(await subtle.exportKey('raw', dek));
  try { return await encBytes(kek, raw, 'dek'); } finally { raw.fill(0); }
}
export async function unwrapDEK(box, kek) {
  const raw = await decBytes(kek, box, 'dek'); // wirft bei falschem Schlüssel
  try { return await subtle.importKey('raw', raw, 'AES-GCM', true, ['encrypt', 'decrypt']); }
  finally { raw.fill(0); }
}

export async function encryptJSON(dek, obj) {
  return encBytes(dek, enc.encode(JSON.stringify(obj)), 'data');
}
export async function decryptJSON(dek, box) {
  return JSON.parse(dec.decode(await decBytes(dek, box, 'data')));
}

/** Neue Tresor-Metadaten für eine Passphrase anlegen */
export async function createVaultMeta(passphrase, dek) {
  const salt = rand(16);
  const kek = await deriveKEK(passphrase, salt);
  return {
    format: 'parkplatz-vault', v: 1,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iter: PBKDF2_ITER, salt: b64(salt) },
    wrapPass: await wrapDEK(dek, kek),
    prf: null
  };
}

export async function unlockWithPassphrase(meta, passphrase) {
  const kek = await deriveKEK(passphrase, unb64(meta.kdf.salt), meta.kdf.iter);
  return unwrapDEK(meta.wrapPass, kek);
}

export async function changePassphrase(meta, dek, newPass) {
  const fresh = await createVaultMeta(newPass, dek);
  return { ...meta, kdf: fresh.kdf, wrapPass: fresh.wrapPass };
}

// ---------- Face ID / Passkey über WebAuthn-PRF ----------

export function prfAvailable() {
  return !!(globalThis.PublicKeyCredential && navigator.credentials?.create);
}

async function prfKeyFromOutput(out) {
  const ikm = await subtle.importKey('raw', out, 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: enc.encode('parkplatzstudie-prf'), info: enc.encode('kek') },
    ikm, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
  );
}

async function prfGet(credIdB64, saltB64) {
  const cred = await navigator.credentials.get({
    publicKey: {
      challenge: rand(32),
      allowCredentials: [{ type: 'public-key', id: unb64(credIdB64) }],
      userVerification: 'required',
      timeout: 60000,
      extensions: { prf: { eval: { first: unb64(saltB64) } } }
    }
  });
  const out = cred.getClientExtensionResults()?.prf?.results?.first;
  if (!out) throw new Error('PRF wird von diesem Gerät nicht unterstützt.');
  return prfKeyFromOutput(out);
}

/** Passkey anlegen und DEK zusätzlich damit verschlüsseln. Gibt prf-Metadaten zurück. */
export async function enrollPrf(dek) {
  const prfSalt = rand(32);
  const cred = await navigator.credentials.create({
    publicKey: {
      rp: { name: 'Parkplatzstudie', id: location.hostname },
      user: { id: rand(16), name: 'parkplatzstudie', displayName: 'Parkplatzstudie' },
      challenge: rand(32),
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
      timeout: 60000,
      extensions: { prf: { eval: { first: prfSalt } } }
    }
  });
  const ext = cred.getClientExtensionResults()?.prf;
  if (ext && ext.enabled === false) throw new Error('Face ID-Entsperren wird auf diesem Gerät nicht unterstützt.');
  const credId = b64(cred.rawId);
  const saltB64 = b64(prfSalt);
  let kek;
  if (ext?.results?.first) kek = await prfKeyFromOutput(ext.results.first);
  else kek = await prfGet(credId, saltB64);
  return { credId, salt: saltB64, wrap: await wrapDEK(dek, kek) };
}

export async function unlockWithPrf(meta) {
  const kek = await prfGet(meta.prf.credId, meta.prf.salt);
  return unwrapDEK(meta.prf.wrap, kek);
}

export function passphraseStrength(p) {
  if (!p) return 0;
  let pool = 0;
  if (/[a-zäöüß]/.test(p)) pool += 30;
  if (/[A-ZÄÖÜ]/.test(p)) pool += 26;
  if (/\d/.test(p)) pool += 10;
  if (/[^A-Za-z0-9äöüÄÖÜß]/.test(p)) pool += 30;
  const bits = p.length * Math.log2(Math.max(pool, 2));
  return bits; // < 50 schwach, < 70 ok, sonst stark
}
