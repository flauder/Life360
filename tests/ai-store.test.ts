/* Tests du magasin IndexedDB local, verrouillage PIN hors ligne, export/import V3-V2 et moteur IA direct Anthropic. */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { store } from '../src/lib/store';
import { clearAuth, disablePin, hasPin, recentlyAuthed, setPin, verifyPin } from '../src/lib/lock';
import { budgetState, callJSON, chat, makeBrief, monthCost, parseDictation, summarizeDay, testConnection } from '../src/lib/ai';
import { BriefSchema } from '../shared/schemas';
import { ymd } from '../shared/format';

type MockReply = { status?: number; body: any };
let queue: MockReply[] = [];
const requests: { url: string; headers: Record<string, string>; body: any }[] = [];

beforeEach(async () => {
  await store.clearAllData(false);
  disablePin();
  queue = [];
  requests.length = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: any) => {
      requests.push({
        url: String(url),
        headers: init?.headers || {},
        body: init?.body ? JSON.parse(init.body) : null
      });
      const next = queue.shift() || { status: 200, body: { model: 'claude-haiku-5-5', content: [{ type: 'text', text: '{}' }], usage: { input_tokens: 500, output_tokens: 100 } } };
      return new Response(JSON.stringify(next.body), { status: next.status ?? 200 });
    })
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('stockage local IndexedDB', () => {
  it('persiste les enregistrements, conserve un historique et restaure une version', async () => {
    store.put('entry', 'e1', { id: 'e1', coach: 'corps', type: 'poids', date: '2026-12-01', value: 112 });
    store.put('entry', 'e1', { id: 'e1', coach: 'corps', type: 'poids', date: '2026-12-01', value: 110 });
    expect(store.get<any>('e1').value).toBe(110);
    const h = store.getHistory('e1');
    expect(h.length).toBe(2);
    expect(store.restoreVersion('e1', h[1].n)).toBe(true);
    expect(store.get<any>('e1').value).toBe(112);

    await store.flush();
    store.recs.clear();
    await store.init();
    expect(store.get<any>('e1').value).toBe(112);
  });

  it('gère les photos locales dans IndexedDB', async () => {
    const p = store.addPhoto({ date: '2026-12-01', view: 'face', dataUrl: 'data:image/jpeg;base64,AAAA', size: 3 });
    expect(store.photos.length).toBe(1);
    await store.flush();
    store.photos = [];
    await store.init();
    expect(store.photos.length).toBe(1);
    expect(store.photos[0].id).toBe(p.id);
    store.deletePhoto(p.id);
    expect(store.photos.length).toBe(0);
  });

  it('exporte au format V3 et réimporte les sauvegardes V3 et V2', async () => {
    store.put('entry', 'e-v3', { id: 'e-v3', coach: 'sport', type: 'seance', date: '2026-12-01', value: 45, label: 'Natation' });
    const exported = store.exportBackup();
    expect(exported.version).toBe(3);
    expect(exported.records.length).toBe(1);

    await store.clearAllData(true);
    expect(store.list('entry').length).toBe(0);
    expect(store.importBackup(exported)).toBe(1);
    expect(store.get<any>('e-v3').label).toBe('Natation');

    // Import V2
    const v2 = {
      entries: [{ id: 'e-v2', coach: 'tabac', type: 'cigarettes', date: '2026-12-02', value: 4 }],
      journal: [{ id: 'j-v2', ts: 1000, date: '2026-12-02', text: 'Bonne journée' }],
      settings: { name: 'Xavier', theme: 'sauge' }
    };
    expect(store.importBackup(v2)).toBe(2);
    expect(store.get<any>('e-v2').value).toBe(4);
    expect(store.get<any>('j-v2').text).toBe('Bonne journée');
  });

  it('met en pause une règle Life Radar après 3 actions ignorer et permet de la réactiver', () => {
    expect(store.isRulePaused('R-01')).toBe(false);
    store.recordRadarAction('R-01:1', 'R-01', 'ignorer');
    store.recordRadarAction('R-01:2', 'R-01', 'ignorer');
    expect(store.isRulePaused('R-01')).toBe(false);
    store.recordRadarAction('R-01:3', 'R-01', 'ignorer');
    expect(store.isRulePaused('R-01')).toBe(true);
    expect(store.pausedRules()).toContain('R-01');
    store.unpauseRule('R-01');
    expect(store.isRulePaused('R-01')).toBe(false);
  });
});

describe('verrouillage PIN local hors ligne', () => {
  it('hache le code PIN en SHA-256 et vérifie correctement sans serveur', async () => {
    await expect(setPin('12')).rejects.toThrow(/4 et 8 chiffres/);
    await setPin('4829');
    expect(hasPin()).toBe(true);
    expect(store.pinHash).not.toContain('4829');
    clearAuth();
    expect(recentlyAuthed()).toBe(false);
    expect(await verifyPin('0000')).toBe(false);
    expect(recentlyAuthed()).toBe(false);
    expect(await verifyPin('4829')).toBe(true);
    expect(recentlyAuthed()).toBe(true);
  });
});

describe('moteur IA direct Anthropic', () => {
  it("envoie l'en-tête direct-browser-access, analyse une dictée et filtre les items invalides", async () => {
    store.setAiConfig({ apiKey: 'sk-ant-test' });
    queue.push({
      body: {
        model: 'claude-haiku-5-5',
        content: [
          {
            type: 'text',
            text: '```json\n' + JSON.stringify({
              intent: 'recit',
              clarification: 'Trois ou treize ?',
              items: [
                { coach: 'sport', type: 'seance', label: 'Natation', value: 40 },
                { coach: 'finance', type: 'licorne' }
              ]
            }) + '\n```'
          }
        ],
        usage: { input_tokens: 1000, output_tokens: 200 }
      }
    });

    const r = await parseDictation("J'ai nagé 40 min");
    expect(r.items.length).toBe(1);
    expect(r.items[0].date).toBe(ymd());
    expect(requests[0].headers['anthropic-dangerous-direct-browser-access']).toBe('true');
    expect(requests[0].headers['x-api-key']).toBe('sk-ant-test');
    expect(requests[0].body.system[0].cache_control).toEqual({ type: 'ephemeral' });
    expect(monthCost()).toBeGreaterThan(0);
  });

  it('redemande une fois une réponse JSON non conforme puis échoue proprement', async () => {
    store.setAiConfig({ apiKey: 'sk-ant-test' });
    queue.push(
      { body: { model: 'claude-sonnet-5-5', content: [{ type: 'text', text: 'pas du json' }], usage: { input_tokens: 100, output_tokens: 20 } } },
      { body: { model: 'claude-sonnet-5-5', content: [{ type: 'text', text: JSON.stringify({ titre: 'OK', message: 'Calme.', priorites: [] }) }], usage: { input_tokens: 100, output_tokens: 20 } } }
    );
    const r = await callJSON(BriefSchema, { fn: 'brief', tier: 'balanced', system: 's', messages: [{ role: 'user', content: 'x' }] });
    expect(r.data.titre).toBe('OK');
    expect(requests.length).toBe(2);
  });

  it('applique le plafond mensuel (eco à 80 %, stop à 100 % sauf dictée)', async () => {
    store.setAiConfig({ apiKey: 'sk-ant-test', monthlyCapUsd: 10 });
    store.logAiUsage({ ts: Date.now(), fn: 'test', model: 'claude-sonnet-5-5', input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 8.5 });
    expect(budgetState()).toBe('eco');

    store.logAiUsage({ ts: Date.now(), fn: 'test', model: 'claude-sonnet-5-5', input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 2 });
    expect(budgetState()).toBe('stop');
    await expect(makeBrief()).rejects.toThrow(/Plafond IA/);

    queue.push({ body: { model: 'claude-haiku-5-5', content: [{ type: 'text', text: JSON.stringify({ intent: 'recit', items: [] }) }], usage: { input_tokens: 100, output_tokens: 10 } } });
    const p = await parseDictation('bonjour');
    expect(p.intent).toBe('recit');
    expect(requests[0].body.model).toBe('claude-haiku-5-5');
  });

  it('conversation Stratège : enregistre les messages, détecte une décision et nettoie si erreur', async () => {
    store.setAiConfig({ apiKey: 'sk-ant-test' });
    queue.push(
      { body: { model: 'claude-sonnet-5-5', content: [{ type: 'text', text: 'Excellente décision.' }], usage: { input_tokens: 300, output_tokens: 40 } } },
      { body: { model: 'claude-haiku-5-5', content: [{ type: 'text', text: JSON.stringify({ decision: { texte: 'Arrêter le café après 15h', revue: '2027-01-10' } }) }], usage: { input_tokens: 100, output_tokens: 30 } } }
    );
    const r = await chat("J'ai décidé d'arrêter le café après 15h.");
    expect(r.reply.text).toBe('Excellente décision.');
    expect(r.decision?.texte).toContain('café');
    expect(store.list('message').length).toBe(2);

    // En cas d'erreur réseau/HTTP, le message utilisateur orphelin est annulé
    queue.push({ status: 401, body: { error: { message: 'invalid key' } } });
    await expect(chat('Test erreur')).rejects.toThrow(/invalide/);
    expect(store.list('message').length).toBe(2);
  });

  it('résume une journée et propose des faits sans doublon', async () => {
    store.setAiConfig({ apiKey: 'sk-ant-test' });
    const d = ymd();
    store.put('entry', 'e1', { id: 'e1', ts: 1, coach: 'sport', type: 'seance', date: d, value: 30, label: 'Natation' });
    queue.push({
      body: {
        model: 'claude-haiku-5-5',
        content: [{ type: 'text', text: JSON.stringify({ resume: 'Natation 30 min.', faits: [{ texte: 'Nage le midi', categorie: 'preference' }] }) }],
        usage: { input_tokens: 200, output_tokens: 40 }
      }
    });
    const rep = await summarizeDay(d);
    expect(rep?.data.resume).toContain('Natation');
    expect(store.list<any>('memory').some((f) => f.text === 'Nage le midi' && f.status === 'proposé')).toBe(true);
  });

  it('vérifie la clé et détecte les modèles manquants via /v1/models', async () => {
    store.setAiConfig({ apiKey: 'sk-ant-test' });
    queue.push({ body: { data: [{ id: 'claude-haiku-5-5' }, { id: 'claude-sonnet-5-5' }] } });
    const res = await testConnection();
    expect(res.ok).toBe(true);
    expect(res.missing).toEqual(['claude-opus-5-5']);
  });
});
