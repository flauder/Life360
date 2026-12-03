/* Magasin 100 % local (IndexedDB) pour la PWA autonome LIFE 360.
   Gère : enregistrements métier, historique local des versions, photos locales,
   configuration et usage IA, actions du Life Radar, export V3 et import V3 / V2. */
import { useMemo, useSyncExternalStore } from 'react';
import { createStore, get, set } from 'idb-keyval';
import type {
  AiUsageRow,
  Challenge,
  Data,
  Decision,
  Dictation,
  Entry,
  Kind,
  LocalAiConfig,
  LocalPhoto,
  MemoryFact,
  Message,
  Profile,
  RadarActionLog,
  Report,
  Settings,
  SyncRecord
} from '../../shared/types';
import { DEFAULT_AI_CONFIG, DEFAULT_SETTINGS } from '../../shared/types';
import { SyncRecordSchema } from '../../shared/schemas';
import { addDays, isYmd, uid, ymd } from '../../shared/format';

const idb = createStore('life360-pwa', 'store');

export interface HistoryEntry {
  n: number;
  at: number;
  deleted: 0 | 1;
  data: any;
}

class LocalStore {
  recs = new Map<string, SyncRecord>();
  history = new Map<string, HistoryEntry[]>();
  photos: LocalPhoto[] = [];
  aiConfig: LocalAiConfig = { ...DEFAULT_AI_CONFIG, models: { ...DEFAULT_AI_CONFIG.models } };
  aiUsage: AiUsageRow[] = [];
  radarActions: RadarActionLog[] = [];
  onboarded = false;
  pinHash = '';
  version = 0;

  private listeners = new Set<() => void>();
  private timer: number | undefined;
  private dirty = false;

  /** Dernières références écrites : évite de réécrire (et de cloner) les données lourdes inchangées, comme les photos. */
  private written: Record<string, unknown> = {};

  /** Demande au navigateur de ne pas évincer les données locales (IndexedDB) en cas de manque d'espace. */
  async requestPersistence(): Promise<boolean> {
    try {
      if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
      if (await navigator.storage.persisted?.()) return true;
      return await navigator.storage.persist();
    } catch {
      return false;
    }
  }

  async init() {
    const [recs, hist, photos, aiCfg, usage, rActions, onboarded, pinHash] = await Promise.all([
      get<SyncRecord[]>('recs', idb),
      get<[string, HistoryEntry[]][]>('history', idb),
      get<LocalPhoto[]>('photos', idb),
      get<Partial<LocalAiConfig>>('aiConfig', idb),
      get<AiUsageRow[]>('aiUsage', idb),
      get<RadarActionLog[]>('radarActions', idb),
      get<boolean>('onboarded', idb),
      get<string>('pinHash', idb)
    ]);

    this.recs.clear();
    (recs || []).forEach((r) => this.recs.set(r.id, r));
    this.history.clear();
    (hist || []).forEach(([k, v]) => this.history.set(k, v));
    this.photos = photos || [];
    this.aiConfig = {
      ...DEFAULT_AI_CONFIG,
      ...(aiCfg || {}),
      models: { ...DEFAULT_AI_CONFIG.models, ...(aiCfg?.models || {}) }
    };
    this.aiUsage = usage || [];
    this.radarActions = rActions || [];
    this.onboarded = Boolean(onboarded || this.recs.size > 0);
    this.pinHash = pinHash || '';
    this.written = {
      photos: this.photos,
      aiUsage: this.aiUsage,
      radarActions: this.radarActions,
      onboarded: Boolean(onboarded),
      pinHash: this.pinHash
    };
    this.emit();
  }

  subscribe = (f: () => void) => {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
  };

  getVersion = () => this.version;
  private emit() {
    this.version++;
    this.listeners.forEach((f) => f());
  }

  private persist(immediate = false) {
    this.dirty = true;
    clearTimeout(this.timer);
    if (immediate) {
      void this.flush();
      return;
    }
    this.timer = window.setTimeout(() => {
      void this.flush();
    }, 150);
  }

  async flush() {
    if (!this.dirty) return;
    this.dirty = false;
    clearTimeout(this.timer);
    // recs et history sont modifiés en place : toujours réécrits. Le reste est remplacé immuablement : on compare les références.
    const lazy: Record<string, unknown> = {
      photos: this.photos,
      aiConfig: this.aiConfig,
      aiUsage: this.aiUsage,
      radarActions: this.radarActions,
      onboarded: this.onboarded,
      pinHash: this.pinHash
    };
    const jobs: Promise<unknown>[] = [
      set('recs', [...this.recs.values()], idb),
      set('history', [...this.history.entries()], idb)
    ];
    for (const [key, value] of Object.entries(lazy)) {
      if (this.written[key] === value) continue;
      jobs.push(set(key, value, idb).then(() => { this.written[key] = value; }));
    }
    try {
      await Promise.all(jobs);
    } catch {
      // Ne rien perdre en silence : on réessaiera à la prochaine modification ou à la fermeture de la page.
      this.dirty = true;
      window.dispatchEvent(
        new CustomEvent('toast', { detail: 'Sauvegarde locale impossible (espace plein ou stockage bloqué). Exporte tes données dans Réglages.' })
      );
    }
  }

  get<T = any>(id: string): T | null {
    const r = this.recs.get(id);
    return r && !r.deleted ? (r.data as T) : null;
  }

  getRecord<T = any>(id: string): SyncRecord<T> | null {
    return (this.recs.get(id) as SyncRecord<T> | undefined) || null;
  }

  list<T = any>(kind: Kind): T[] {
    const out: T[] = [];
    for (const r of this.recs.values()) if (r.kind === kind && !r.deleted) out.push(r.data as T);
    return out;
  }

  put<T extends object>(kind: Kind, id: string, data: T): T {
    const now = Date.now();
    const prev = this.recs.get(id);
    const updated_at = Math.max(now, (prev?.updated_at || 0) + 1);
    const rec: SyncRecord = { id, kind, data, updated_at, deleted: 0 };
    this.recs.set(id, rec);
    const list = this.history.get(id) || [];
    const nextN = (list[0]?.n || 0) + 1;
    const entry: HistoryEntry = { n: nextN, at: now, deleted: 0, data };
    this.history.set(id, [entry, ...list].slice(0, 20));
    this.persist();
    this.emit();
    return data;
  }

  del(id: string) {
    const cur = this.recs.get(id);
    if (!cur || cur.deleted) return;
    const now = Date.now();
    const rec: SyncRecord = { ...cur, updated_at: Math.max(now, cur.updated_at + 1), deleted: 1 };
    this.recs.set(id, rec);
    const list = this.history.get(id) || [];
    const nextN = (list[0]?.n || 0) + 1;
    const entry: HistoryEntry = { n: nextN, at: now, deleted: 1, data: cur.data };
    this.history.set(id, [entry, ...list].slice(0, 20));
    this.persist();
    this.emit();
  }

  getHistory(id: string): HistoryEntry[] {
    return this.history.get(id) || [];
  }

  restoreVersion(id: string, n: number): boolean {
    const cur = this.recs.get(id);
    const h = (this.history.get(id) || []).find((x) => x.n === n);
    if (!cur || !h) return false;
    const now = Date.now();
    const rec: SyncRecord = { id, kind: cur.kind, data: h.data, updated_at: Math.max(now, cur.updated_at + 1), deleted: h.deleted };
    this.recs.set(id, rec);
    this.persist();
    this.emit();
    return true;
  }

  purgeIds(ids: string[]): number {
    let count = 0;
    for (const id of ids) {
      if (this.recs.has(id) || this.history.has(id)) {
        this.recs.delete(id);
        this.history.delete(id);
        count++;
      }
    }
    if (count) {
      this.persist(true);
      this.emit();
    }
    return count;
  }

  purgeKind(kind: Kind): number {
    const ids: string[] = [];
    for (const r of this.recs.values()) if (r.kind === kind) ids.push(r.id);
    return this.purgeIds(ids);
  }

  /* ---------- Photos locales (IndexedDB, jamais envoyées à l'IA) ---------- */
  addPhoto(p: Omit<LocalPhoto, 'id' | 'created'>): LocalPhoto {
    const photo: LocalPhoto = { ...p, id: uid(), created: Date.now() };
    this.photos = [...this.photos, photo].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.created - b.created));
    this.persist(true);
    this.emit();
    return photo;
  }

  deletePhoto(id: string) {
    this.photos = this.photos.filter((p) => p.id !== id);
    this.persist(true);
    this.emit();
  }

  /* ---------- Configuration & coût IA ---------- */
  setAiConfig(patch: Partial<LocalAiConfig>) {
    this.aiConfig = {
      ...this.aiConfig,
      ...patch,
      models: { ...this.aiConfig.models, ...(patch.models || {}) }
    };
    this.persist(true);
    this.emit();
  }

  logAiUsage(row: AiUsageRow) {
    this.aiUsage = [...this.aiUsage.slice(-1999), row];
    this.persist();
    this.emit();
  }

  /* ---------- Actions du Life Radar (dismiss + pause après 3 "ignorer") ---------- */
  recordRadarAction(key: string, rule: string, action: 'fait' | 'ignorer') {
    const lastTs = this.radarActions.at(-1)?.ts || 0;
    const ts = Math.max(Date.now(), lastTs + 1);
    this.radarActions = [
      ...this.radarActions.filter((a) => a.key !== key),
      { key, rule, action, ts }
    ].slice(-500);
    this.persist();
    this.emit();
  }

  isAlertHandled(key: string): boolean {
    return this.radarActions.some((a) => a.key === key);
  }

  isRulePaused(rule: string): boolean {
    const recent = this.radarActions
      .filter((a) => a.rule === rule)
      .sort((a, b) => b.ts - a.ts)
      .slice(0, 3);
    return recent.length >= 3 && recent.every((a) => a.action === 'ignorer');
  }

  pausedRules(): string[] {
    const rules = new Set(this.radarActions.map((a) => a.rule));
    return [...rules].filter((r) => this.isRulePaused(r)).sort();
  }

  unpauseRule(rule: string) {
    this.radarActions = this.radarActions.filter((a) => a.rule !== rule);
    this.persist();
    this.emit();
  }

  /* ---------- Onboarding & PIN local ---------- */
  completeOnboarding() {
    this.onboarded = true;
    this.persist(true);
    this.emit();
  }

  setPinHash(hash: string) {
    this.pinHash = hash;
    this.persist(true);
    this.emit();
  }

  /* ---------- Export V3 compatible & Import V3 / V2 ---------- */
  exportBackup() {
    const records = [...this.recs.values()].filter((r) => !r.deleted);
    return {
      app: 'LIFE 360',
      version: 3,
      mode: 'pwa-local',
      exportedAt: new Date().toISOString(),
      records,
      // Extension LIFE 360 PWA : les photos locales font partie de la sauvegarde (ignorées par les anciens importeurs V3).
      photos: this.photos
    };
  }

  /** Fusionne des photos issues d'une sauvegarde (sans doublons d'identifiant). */
  private mergePhotos(raw: unknown): number {
    if (!Array.isArray(raw)) return 0;
    const known = new Set(this.photos.map((p) => p.id));
    const fresh: LocalPhoto[] = raw
      .filter((p) => !!p && typeof p.id === 'string' && typeof p.dataUrl === 'string' && p.dataUrl.startsWith('data:image/') && isYmd(p.date) && !known.has(p.id))
      .map((p) => ({
        id: p.id,
        date: p.date,
        view: ['face', 'profil', 'dos'].includes(p.view) ? p.view : 'face',
        dataUrl: p.dataUrl,
        size: Number(p.size) || 0,
        created: Number(p.created) || Date.now()
      }));
    if (!fresh.length) return 0;
    this.photos = [...this.photos, ...fresh].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.created - b.created));
    return fresh.length;
  }

  importBackup(raw: any): number {
    const payload = raw?.data && !Array.isArray(raw?.records) ? raw.data : raw;
    if (!payload || typeof payload !== 'object') throw new Error('Fichier JSON non reconnu.');

    // Format LIFE 360 V3 : { records: SyncRecord[] }
    if (Array.isArray(payload.records)) {
      let n = 0;
      for (const item of payload.records) {
        const parsed = SyncRecordSchema.safeParse(item);
        if (!parsed.success) continue;
        const r = parsed.data;
        if (r.deleted === 1) continue;
        const cur = this.recs.get(r.id);
        if (!cur || r.updated_at >= cur.updated_at) {
          this.recs.set(r.id, { ...r, kind: r.kind as Kind });
          n++;
        }
      }
      if (!n && payload.records.length > 0) throw new Error('Aucun enregistrement valide trouvé dans ce fichier V3.');
      n += this.mergePhotos(payload.photos);
      this.onboarded = true;
      this.persist(true);
      this.emit();
      return n;
    }

    // Format LIFE 360 V2 : { entries: Entry[], journal?, challenges?, chat?, profile?, settings? }
    if (Array.isArray(payload.entries)) {
      let n = 0;
      for (const e of payload.entries as Entry[]) {
        if (e?.id && e.coach && e.type && isYmd(e.date) && !this.recs.get(e.id)) {
          this.put('entry', e.id, { ...e, ts: e.ts || Date.now() });
          n++;
        }
      }
      for (const j of (payload.journal || []) as { id: string; ts: number; date: string; text: string }[]) {
        if (j?.id && !this.recs.get(j.id)) {
          this.put<Dictation>('dictation', j.id, { id: j.id, ts: j.ts || Date.now(), date: j.date || ymd(), text: j.text || '', itemIds: [] });
          n++;
        }
      }
      for (const c of (payload.challenges || []) as Challenge[]) {
        if (c?.id && !this.recs.get(c.id)) {
          this.put('challenge', c.id, c);
          n++;
        }
      }
      for (const m of (payload.chat || []) as Message[]) {
        if (m?.id && !this.recs.get(m.id)) {
          this.put('message', m.id, m);
          n++;
        }
      }
      if (payload.profile?.result && !this.get('profile')) {
        this.put<Profile>('profile', 'profile', { answers: payload.profile.answers || {}, result: payload.profile.result });
        n++;
      }
      for (const m of (payload.profile?.miroir || []) as { text: string; ok: boolean; date: string }[]) {
        const f: MemoryFact = { id: uid(), text: m.text, category: 'miroir', status: m.ok ? 'confirmé' : 'rejeté', source: 'V2', date: m.date || ymd() };
        this.put('memory', f.id, f);
        n++;
      }
      if (payload.settings) {
        const cur = settingsOf();
        this.put<Settings>('settings', 'settings', {
          ...cur,
          name: payload.settings.name || cur.name,
          theme: payload.settings.theme || cur.theme,
          voice: !!payload.settings.voice,
          morning: payload.settings.morning || cur.morning,
          evening: payload.settings.evening || cur.evening,
          goals: {
            ...cur.goals,
            ...Object.fromEntries(Object.entries(payload.settings.goals || {}).map(([k, v]) => [k, String(v ?? '')]))
          }
        });
      }
      this.onboarded = true;
      this.persist(true);
      this.emit();
      return n;
    }

    throw new Error('Format de sauvegarde non reconnu (attendu : export LIFE 360 V3 ou V2).');
  }

  /** Charge un jeu de données réaliste pour tester immédiatement tous les écrans. */
  loadDemoData() {
    const t = ymd();
    const now = Date.now();
    const addEntry = (e: Omit<Entry, 'id' | 'ts'>, idx: number) => {
      const id = `demo-e-${idx}-${e.coach}-${e.type}`;
      this.put<Entry>('entry', id, { ...e, id, ts: now - (30 - idx) * 3600_000 });
    };

    for (let i = 0; i < 18; i++) {
      const d = addDays(t, -i);
      if (i % 3 === 0) addEntry({ coach: 'sport', type: 'seance', date: d, label: i % 6 === 0 ? 'Natation' : 'Marche rapide', value: i % 6 === 0 ? 45 : 30, src: 'dictée' }, i);
      addEntry({ coach: 'tabac', type: 'cigarettes', date: d, value: Math.max(2, 10 - Math.floor(i < 7 ? 5 : 2) + (i % 3)), trigger: i % 2 === 0 ? 'café' : 'stress', src: 'dictée' }, 100 + i);
      if (i % 2 === 0) addEntry({ coach: 'corps', type: 'poids', date: d, value: Number((108.5 + i * 0.15).toFixed(1)), src: 'manuel' }, 200 + i);
      addEntry({ coach: 'sommeil', type: 'nuit', date: d, value: i < 3 ? 5.5 : 7.2, time: i < 3 ? '00:20' : '23:15', intensity: i < 3 ? 4 : 2, src: 'dictée' }, 300 + i);
      addEntry({ coach: 'ecran', type: 'ecran', date: d, value: 140 + (i % 4) * 20, social: 45 + (i % 3) * 15, src: 'capture' }, 400 + i);
      if (i % 2 === 0) addEntry({ coach: 'finance', type: 'depense', date: d, amount: 28 + (i % 5) * 12, category: i % 4 === 0 ? 'Restaurants' : 'Courses', label: i % 4 === 0 ? 'Déjeuner' : 'Marché', src: 'dictée' }, 500 + i);
      if (i % 3 === 0) addEntry({ coach: 'mental', type: 'humeur', date: d, mood: i < 3 ? 3 : 4, label: i < 3 ? 'Fatigué mais concentré' : 'Belle énergie', src: 'dictée' }, 600 + i);
      if (i % 4 === 0) addEntry({ coach: 'apprentissage', type: 'session', date: d, label: 'Lecture technique', value: 30, pages: 18, src: 'dictée' }, 700 + i);
    }

    addEntry({ coach: 'secretaire', type: 'promesse', date: t, label: 'Envoyer le devis final', person: 'Marc', due: addDays(t, 1), src: 'dictée' }, 801);
    addEntry({ coach: 'secretaire', type: 'rdv', date: t, label: 'Dentiste', due: addDays(t, 2), time: '10:30', src: 'dictée' }, 802);
    addEntry({ coach: 'relations', type: 'moment', date: addDays(t, -12), person: 'Maman', label: 'Appel du dimanche', src: 'dictée' }, 803);
    addEntry({ coach: 'relations', type: 'anniversaire', date: t, person: 'Julie', due: addDays(t, 3), src: 'manuel' }, 804);
    addEntry({ coach: 'carriere', type: 'avancee', date: addDays(t, -1), label: 'Maquette V3 validée', src: 'dictée' }, 805);
    addEntry({ coach: 'nutrition', type: 'repas', date: t, label: 'Salade poulet avocat', time: '12:45', value: 620, estimate: true, src: 'photo' }, 806);

    this.put<Dictation>('dictation', 'demo-d1', {
      id: 'demo-d1',
      ts: now - 3600_000,
      date: t,
      text: "Ce midi j'ai nagé 45 minutes, j'ai fumé 5 cigarettes surtout avec le café. J'ai promis à Marc de lui envoyer le devis demain.",
      itemIds: []
    });

    this.put<Challenge>('challenge', 'demo-c1', {
      id: 'demo-c1',
      tpl: 'tabac',
      n: 6,
      title: 'Pas plus de 6 cigarettes par jour',
      days: 30,
      start: addDays(t, -9),
      checks: {},
      created: now - 9 * 86400_000
    });

    this.put<Decision>('decision', 'demo-dec1', {
      id: 'demo-dec1',
      text: 'Couper le café après 15 h pour mieux dormir',
      why: 'Trois nuits courtes de suite',
      expected: 'Endormissement avant 23 h 30',
      review: addDays(t, -1),
      status: 'ouverte',
      date: addDays(t, -21)
    });

    this.put<MemoryFact>('memory', 'demo-m1', {
      id: 'demo-m1',
      text: 'Préfère nager le midi plutôt que le soir',
      category: 'preference',
      status: 'proposé',
      source: `résumé du ${addDays(t, -1)}`,
      date: addDays(t, -1)
    });

    this.put<MemoryFact>('memory', 'demo-m2', {
      id: 'demo-m2',
      text: 'Objectif prioritaire : réduire le tabac sans pression excessive',
      category: 'profil',
      status: 'confirmé',
      source: 'ajout manuel',
      date: addDays(t, -7)
    });

    this.put<Report>('report', `brief-${t}`, {
      id: `brief-${t}`,
      type: 'brief',
      key: t,
      created: now,
      model: 'demo',
      data: {
        titre: 'Journée à alléger après trois nuits courtes.',
        message: "Tu as dormi 5 h 30 en moyenne sur les trois dernières nuits, mais ton tabac baisse bien cette semaine. Protège ton énergie aujourd'hui.",
        priorites: [
          { coach: 'secretaire', texte: 'Préparer le devis pour Marc (échéance demain)', quand: 'Ce matin' },
          { coach: 'sommeil', texte: 'Viser un coucher avant 23 h ce soir', quand: 'Ce soir' },
          { coach: 'relations', texte: "Penser à l'anniversaire de Julie dans 3 jours", quand: 'Fin de journée' }
        ],
        conseil: 'Une marche de 20 minutes vaut mieux qu’une séance intense quand la fatigue s’accumule.'
      }
    });

    const cur = settingsOf();
    this.put<Settings>('settings', 'settings', {
      ...cur,
      name: cur.name || 'Xavier',
      circle: cur.circle.length ? cur.circle : [{ name: 'Maman', days: 10 }],
      goals: {
        ...cur.goals,
        poidsCible: cur.goals.poidsCible || '98',
        cigDepart: cur.goals.cigDepart || '14',
        budget: cur.goals.budget || '1800',
        epargne: cur.goals.epargne || '400',
        seances: cur.goals.seances || '3',
        ecranMax: cur.goals.ecranMax || '150'
      }
    });

    this.onboarded = true;
    this.persist(true);
  }

  async clearAllData(keepAiConfig = true) {
    this.recs.clear();
    this.history.clear();
    this.photos = [];
    this.radarActions = [];
    if (!keepAiConfig) {
      this.aiConfig = { ...DEFAULT_AI_CONFIG, models: { ...DEFAULT_AI_CONFIG.models } };
      this.aiUsage = [];
      this.pinHash = '';
      this.onboarded = false;
    }
    this.dirty = true;
    await this.flush();
    this.emit();
  }
}

export const store = new LocalStore();

export function useStoreVersion() {
  return useSyncExternalStore(store.subscribe, store.getVersion);
}

export function settingsOf(): Settings {
  const s = store.get<Partial<Settings>>('settings') || {};
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    goals: { ...DEFAULT_SETTINGS.goals, ...(s.goals || {}) },
    radar: { ...DEFAULT_SETTINGS.radar, ...(s.radar || {}) },
    circle: s.circle || []
  };
}

export function saveSettings(patch: Partial<Settings>) {
  store.put('settings', 'settings', { ...settingsOf(), ...patch });
}

export function buildDataSnapshot(): Data {
  return {
    entries: store.list<Entry>('entry'),
    dictations: store.list<Dictation>('dictation'),
    challenges: store.list<Challenge>('challenge'),
    settings: settingsOf(),
    photoCount: store.photos.length,
    today: ymd()
  };
}

export function useData(): Data {
  const v = useStoreVersion();
  return useMemo(() => buildDataSnapshot(), [v]);
}

export function useKind<T>(kind: Kind): T[] {
  const v = useStoreVersion();
  return useMemo(() => store.list<T>(kind), [v, kind]);
}

export function useRecord<T>(id: string): T | null {
  const v = useStoreVersion();
  return useMemo(() => store.get<T>(id), [v, id]);
}
