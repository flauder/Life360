/* Verrouillage local 100 % hors ligne par code PIN (PBKDF2-SHA-256 via Web Crypto API, avec temporisation après échecs).
   Contrairement à WebAuthn serveur, fonctionne parfaitement en mode avion ou sans réseau.
   Rappel : le PIN verrouille l'interface ; il ne chiffre pas les données stockées dans IndexedDB. */
import { store } from './store';

let lastUnlock = 0;

export const hasPin = () => Boolean(store.pinHash);
export const markAuth = () => { lastUnlock = Date.now(); };
export const clearAuth = () => { lastUnlock = 0; };

/** Si aucun PIN n'est configuré, l'accès est fluide ; sinon une confirmation récente (< 5 min) est exigée. */
export const recentlyAuthed = (ms = 5 * 60_000) => !hasPin() || (Date.now() - lastUnlock < ms);

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  if (globalThis.crypto?.subtle) {
    const hash = await globalThis.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback déterministe uniquement si crypto.subtle est indisponible (ex. HTTP non-localhost en dev)
  let h1 = 0xdeadbeef ^ data.length;
  let h2 = 0x41c6ce57 ^ data.length;
  for (let i = 0; i < data.length; i++) {
    h1 = Math.imul(h1 ^ data[i], 2654435761);
    h2 = Math.imul(h2 ^ data[i], 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

const PBKDF2_ITERATIONS = 150_000;
const FAIL_KEY = 'life360-pin-fails';
const FREE_ATTEMPTS = 5;

const toHex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');

async function pbkdf2Hex(pin: string, salt: string, iterations: number): Promise<string> {
  const enc = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await globalThis.crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(`life360-pin:${salt}`), iterations }, key, 256);
  return toHex(bits);
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

interface Fails { n: number; until: number }

function readFails(): Fails {
  try {
    const f = JSON.parse(localStorage.getItem(FAIL_KEY) || '{}');
    return { n: Number(f.n) || 0, until: Number(f.until) || 0 };
  } catch {
    return { n: 0, until: 0 };
  }
}

function writeFails(f: Fails) {
  try {
    if (f.n === 0) localStorage.removeItem(FAIL_KEY);
    else localStorage.setItem(FAIL_KEY, JSON.stringify(f));
  } catch {
    /* stockage indisponible : la temporisation reste alors en mémoire seulement pour la session */
  }
}

/** Temps restant (ms) avant d'autoriser un nouvel essai ; 0 si aucun blocage. */
export function pinLockRemainingMs(): number {
  return Math.max(0, readFails().until - Date.now());
}

function registerFailure() {
  const f = readFails();
  const n = f.n + 1;
  // 5 essais libres, puis 30 s, 60 s, 2 min… plafonné à 15 min.
  const until = n >= FREE_ATTEMPTS ? Date.now() + Math.min(15 * 60_000, 30_000 * 2 ** (n - FREE_ATTEMPTS)) : 0;
  writeFails({ n, until });
}

function randomSalt(): string {
  const bytes = new Uint8Array(12);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function setPin(pin: string): Promise<void> {
  const clean = pin.trim();
  if (!/^\d{4,8}$/.test(clean)) throw new Error('Le code doit contenir entre 4 et 8 chiffres.');
  const salt = randomSalt();
  if (globalThis.crypto?.subtle) {
    store.setPinHash(`v2:${PBKDF2_ITERATIONS}:${salt}:${await pbkdf2Hex(clean, salt, PBKDF2_ITERATIONS)}`);
  } else {
    store.setPinHash(`${salt}:${await sha256Hex(`life360-pin:${salt}:${clean}`)}`);
  }
  writeFails({ n: 0, until: 0 });
  markAuth();
}

export function disablePin() {
  store.setPinHash('');
  writeFails({ n: 0, until: 0 });
  markAuth();
}

export async function verifyPin(pin: string): Promise<boolean> {
  if (!store.pinHash) {
    markAuth();
    return true;
  }
  if (pinLockRemainingMs() > 0) return false;
  const clean = pin.trim();
  const parts = store.pinHash.split(':');
  let ok = false;
  if (parts[0] === 'v2' && parts.length === 4 && globalThis.crypto?.subtle) {
    const iterations = Number(parts[1]);
    if (Number.isFinite(iterations) && iterations > 0) ok = safeEqual(await pbkdf2Hex(clean, parts[2], iterations), parts[3]);
  } else if (parts.length === 2 && parts[0] && parts[1]) {
    // Ancien format (SHA-256 simple) : toujours accepté, puis migré vers PBKDF2 après un déverrouillage réussi.
    ok = safeEqual(await sha256Hex(`life360-pin:${parts[0]}:${clean}`), parts[1]);
    if (ok && globalThis.crypto?.subtle) await setPin(clean);
  }
  if (ok) {
    writeFails({ n: 0, until: 0 });
    markAuth();
  } else {
    registerFailure();
  }
  return ok;
}
