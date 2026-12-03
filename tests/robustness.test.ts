/* Tests des améliorations de robustesse : PIN (PBKDF2, temporisation, migration), sauvegarde avec photos,
   écriture IndexedDB défaillante et nouvelles tentatives sur erreurs transitoires de l'API. */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { set as idbSet } from 'idb-keyval';
import { store } from '../src/lib/store';
import { clearAuth, disablePin, pinLockRemainingMs, setPin, verifyPin } from '../src/lib/lock';
import { call, retryConfig } from '../src/lib/ai';

vi.mock('idb-keyval', async (orig) => {
  const actual = await orig<typeof import('idb-keyval')>();
  return { ...actual, set: vi.fn(actual.set) };
});

async function legacyHash(salt: string, pin: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`life360-pin:${salt}:${pin}`));
  return `${salt}:${Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

beforeEach(async () => {
  localStorage.clear();
  await store.clearAllData(false);
  disablePin();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('PIN renforcé', () => {
  it('utilise PBKDF2 et ne stocke jamais le code en clair', async () => {
    await setPin('4829');
    expect(store.pinHash.startsWith('v2:')).toBe(true);
    expect(store.pinHash).not.toContain('4829');
    clearAuth();
    expect(await verifyPin('4829')).toBe(true);
  });

  it("accepte l'ancien format SHA-256 puis le migre vers PBKDF2", async () => {
    store.setPinHash(await legacyHash('abc123', '9081'));
    expect(await verifyPin('0000')).toBe(false);
    expect(await verifyPin('9081')).toBe(true);
    expect(store.pinHash.startsWith('v2:')).toBe(true);
    expect(await verifyPin('9081')).toBe(true);
  });

  it('temporise les essais après 5 échecs, même avec le bon code, puis se réinitialise', async () => {
    await setPin('1357');
    for (let i = 0; i < 5; i++) expect(await verifyPin('0000')).toBe(false);
    expect(pinLockRemainingMs()).toBeGreaterThan(0);
    expect(await verifyPin('1357')).toBe(false);
    localStorage.clear();
    expect(await verifyPin('1357')).toBe(true);
    expect(pinLockRemainingMs()).toBe(0);
  });
});

describe('sauvegarde et stockage', () => {
  it('exporte et réimporte les photos locales sans doublon et ignore les photos invalides', async () => {
    const p = store.addPhoto({ date: '2026-12-01', view: 'dos', dataUrl: 'data:image/jpeg;base64,AAAA', size: 3 });
    const backup = JSON.parse(JSON.stringify(store.exportBackup()));
    expect(backup.photos).toHaveLength(1);

    await store.clearAllData(true);
    backup.photos.push({ id: 'x', date: '2026-12-01', view: 'face', dataUrl: 'javascript:alert(1)', size: 1, created: 1 });
    backup.records = [];
    expect(store.importBackup(backup)).toBe(1);
    expect(store.photos.map((x) => x.id)).toEqual([p.id]);
    expect(store.importBackup(backup)).toBe(0);
  });

  it("ne perd pas les modifications si l'écriture IndexedDB échoue, et réessaie ensuite", async () => {
    const toasts: string[] = [];
    const onToast = (e: Event) => toasts.push((e as CustomEvent).detail);
    window.addEventListener('toast', onToast);
    vi.mocked(idbSet).mockRejectedValueOnce(new Error('QuotaExceededError'));
    store.put('entry', 'q1', { id: 'q1', coach: 'sport', type: 'seance', date: '2026-12-01', value: 20 });
    await store.flush();
    window.removeEventListener('toast', onToast);
    expect(toasts.some((t) => /Sauvegarde locale impossible/.test(t))).toBe(true);

    await store.flush(); // la donnée était restée « à enregistrer »
    store.recs.clear();
    await store.init();
    expect(store.get<any>('q1').value).toBe(20);
  });
});

describe('moteur IA : erreurs transitoires', () => {
  const ok = { model: 'claude-haiku-5-5', content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 1, output_tokens: 1 } };
  const opts = { fn: 'parse', tier: 'fast' as const, system: 's', messages: [{ role: 'user' as const, content: 'x' }] };

  beforeEach(() => {
    retryConfig.baseMs = 1;
    store.setAiConfig({ apiKey: 'sk-ant-test' });
  });

  it('réessaie sur 529 puis réussit', async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'overloaded' } }), { status: 529 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(ok), { status: 200 }));
    vi.stubGlobal('fetch', f);
    expect((await call(opts)).text).toBe('ok');
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('abandonne avec un message clair après 3 essais sur 429', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ error: { message: 'rate' } }), { status: 429 }));
    vi.stubGlobal('fetch', f);
    await expect(call(opts)).rejects.toThrow(/Limite de requêtes/);
    expect(f).toHaveBeenCalledTimes(3);
  });

  it("ne réessaie pas sur une clé invalide (401) et signale l'absence de clé sans appel réseau", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ error: { message: 'bad' } }), { status: 401 }));
    vi.stubGlobal('fetch', f);
    await expect(call(opts)).rejects.toThrow(/invalide/);
    expect(f).toHaveBeenCalledTimes(1);

    store.setAiConfig({ apiKey: '' });
    await expect(call(opts)).rejects.toThrow(/clé API/);
    expect(f).toHaveBeenCalledTimes(1);
  });
});
