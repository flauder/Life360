/* Moteur IA 100 % côté client : appels directs à l'API Anthropic depuis le navigateur.
   La clé API ne quitte jamais l'appareil sauf vers https://api.anthropic.com.
   Inclut : cache de prompt, plafond mensuel, validation Zod + retry, et toutes les fonctions du Stratège. */
import type { ZodTypeAny, infer as Infer } from 'zod';
import type { CalEvent, Data, Decision, Entry, Mail, MemoryFact, Message, Profile, Report } from '../../shared/types';
import { COACHES, CO, CATEGORIES, TRIGGERS, describe } from '../../shared/coaches';
import {
  BilanSchema,
  BriefSchema,
  DaySummarySchema,
  DecisionProposalSchema,
  EveningSchema,
  MealSchema,
  MiroirSchema,
  ParseResultSchema,
  ScreenTimeSchema,
  WeekSummarySchema,
  cleanItems,
  extractJSON
} from '../../shared/schemas';
import { byDate, defiState, inLast, lastContacts, onDay, openItems, stats, trend } from '../../shared/stats';
import { profileRules } from '../../shared/profile';
import { activeMode } from '../../shared/radar';
import { addDays, hmNow, longDate, uid, weekId, ymd } from '../../shared/format';
import { buildDataSnapshot, store } from './store';

export type Tier = 'fast' | 'balanced' | 'deep';
export type Content =
  | string
  | ({ type: 'text'; text: string } | { type: 'image'; source: { type: 'base64'; media_type: string; data: string } })[];

export interface Msg {
  role: 'user' | 'assistant';
  content: Content;
}

export interface CallOpts {
  fn: string;
  tier: Tier;
  system: string;
  context?: string;
  messages: Msg[];
  maxTokens?: number;
  essential?: boolean;
}

export class AiError extends Error {
  constructor(public code: 'budget' | 'nokey' | 'http' | 'invalid' | 'network', msg: string) {
    super(msg);
  }
}

const API_BASE = 'https://api.anthropic.com';
const ESSENTIAL = new Set(['parse']);

/** Tarifs Anthropic en $/million de jetons (décembre 2026), avec repli sur les modèles 4.5 / 4.6. */
export const PRICES: Record<string, { in: number; out: number; cacheWrite: number; cacheRead: number }> = {
  'claude-haiku-5-5': { in: 0.10, out: 0.50, cacheWrite: 0.125, cacheRead: 0.01 },
  'claude-sonnet-5-5': { in: 2, out: 10, cacheWrite: 2.5, cacheRead: 0.10 },
  'claude-opus-5-5': { in: 4, out: 20, cacheWrite: 5, cacheRead: 0.20 },
  'claude-haiku-4-5': { in: 1, out: 5, cacheWrite: 1.25, cacheRead: 0.10 },
  'claude-sonnet-4-6': { in: 3, out: 15, cacheWrite: 3.75, cacheRead: 0.30 },
  'claude-opus-4-6': { in: 5, out: 25, cacheWrite: 6.25, cacheRead: 0.50 }
};

function monthStartTs(): number {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0).getTime();
}

export function hasApiKey(): boolean {
  return store.aiConfig.apiKey.trim().length > 0;
}

export function monthCost(): number {
  const start = monthStartTs();
  return store.aiUsage.filter((u) => u.ts >= start).reduce((a, u) => a + u.cost, 0);
}

export function budgetState(): 'ok' | 'eco' | 'stop' {
  const c = monthCost();
  const cap = store.aiConfig.monthlyCapUsd;
  if (cap <= 0) return 'ok';
  return c >= cap ? 'stop' : c >= cap * 0.8 ? 'eco' : 'ok';
}

export function usageByFn() {
  const start = monthStartTs();
  const map = new Map<string, { fn: string; calls: number; cost: number; input: number; output: number; cacheRead: number }>();
  for (const u of store.aiUsage) {
    if (u.ts < start) continue;
    const cur = map.get(u.fn) || { fn: u.fn, calls: 0, cost: 0, input: 0, output: 0, cacheRead: 0 };
    cur.calls += 1;
    cur.cost += u.cost;
    cur.input += u.input;
    cur.output += u.output;
    cur.cacheRead += u.cacheRead;
    map.set(u.fn, cur);
  }
  return [...map.values()].sort((a, b) => b.cost - a.cost);
}

function priceFor(model: string) {
  if (PRICES[model]) return PRICES[model];
  const lower = model.toLowerCase();
  if (lower.includes('haiku-5')) return PRICES['claude-haiku-5-5'];
  if (lower.includes('sonnet-5')) return PRICES['claude-sonnet-5-5'];
  if (lower.includes('opus-5')) return PRICES['claude-opus-5-5'];
  if (lower.includes('haiku')) return PRICES['claude-haiku-4-5'];
  if (lower.includes('opus')) return PRICES['claude-opus-4-6'];
  return PRICES['claude-sonnet-4-6'];
}

function costOf(model: string, u: any): number {
  const p = priceFor(model);
  return (
    ((u.input_tokens || 0) * p.in +
      (u.output_tokens || 0) * p.out +
      (u.cache_creation_input_tokens || 0) * p.cacheWrite +
      (u.cache_read_input_tokens || 0) * p.cacheRead) /
    1e6
  );
}

function modelFor(opts: CallOpts): string {
  const m = store.aiConfig.models;
  const st = budgetState();
  if (st === 'stop') {
    if (!(opts.essential || ESSENTIAL.has(opts.fn))) {
      throw new AiError('budget', 'Plafond IA du mois atteint : seule la dictée reste active (tu peux ajuster le plafond dans Réglages).');
    }
    return m.fast;
  }
  if (st === 'eco') return m.fast;
  return m[opts.tier];
}

function headers(): Record<string, string> {
  const key = store.aiConfig.apiKey.trim();
  if (!key) throw new AiError('nokey', 'Ajoute ta clé API Anthropic dans Réglages pour activer l’IA.');
  return {
    'content-type': 'application/json',
    'x-api-key': key,
    'anthropic-version': '2023-06-01',
    'anthropic-dangerous-direct-browser-access': 'true'
  };
}

function buildParams(opts: CallOpts, model: string) {
  const system: any[] = [{ type: 'text', text: opts.system, cache_control: { type: 'ephemeral' } }];
  if (opts.context) system.push({ type: 'text', text: opts.context, cache_control: { type: 'ephemeral' } });
  return { model, max_tokens: opts.maxTokens ?? 1200, system, messages: opts.messages };
}

/** Erreurs transitoires d'Anthropic (surcharge, limite de débit, panne passagère) : on réessaie avec un délai croissant. */
const RETRYABLE = new Set([408, 429, 500, 502, 503, 504, 529]);
export const retryConfig = { attempts: 3, baseMs: 1000, maxMs: 10_000 };
const sleep = (ms: number) => new Promise<void>((res) => window.setTimeout(res, ms));

function retryDelay(attempt: number, r?: Response): number {
  const header = Number(r?.headers.get('retry-after'));
  const ms = Number.isFinite(header) && header > 0 ? header * 1000 : retryConfig.baseMs * 2 ** (attempt - 1);
  return Math.min(ms, retryConfig.maxMs);
}

export async function call(opts: CallOpts): Promise<{ text: string; model: string }> {
  const model = modelFor(opts);
  const init = { method: 'POST', headers: headers(), body: JSON.stringify(buildParams(opts, model)) };
  let r!: Response;
  for (let attempt = 1; ; attempt++) {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 90_000);
    try {
      r = await fetch(`${API_BASE}/v1/messages`, { ...init, signal: ctrl.signal });
    } catch (e: any) {
      if (e?.name === 'AbortError') throw new AiError('network', "L'IA met trop de temps à répondre (plus de 90 s). Réessaie dans un instant.");
      if (navigator.onLine === false) throw new AiError('network', 'Tu es hors ligne : l’IA nécessite une connexion.');
      if (attempt < retryConfig.attempts) {
        await sleep(retryDelay(attempt));
        continue;
      }
      throw new AiError('network', 'IA injoignable : ' + (e?.message || e));
    } finally {
      clearTimeout(timer);
    }
    if (!r.ok && RETRYABLE.has(r.status) && attempt < retryConfig.attempts) {
      await sleep(retryDelay(attempt, r));
      continue;
    }
    break;
  }
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) {
    const raw = j?.error?.message || `erreur ${r.status}`;
    if (r.status === 401) throw new AiError('http', 'Clé API Anthropic invalide ou refusée.');
    if (r.status === 404) throw new AiError('http', `Modèle introuvable (${model}). Vérifie les modèles dans Réglages.`);
    if (r.status === 429) throw new AiError('http', "Limite de requêtes Anthropic atteinte : patiente une minute puis réessaie.");
    if (r.status === 529) throw new AiError('http', "Anthropic est surchargé en ce moment : réessaie dans quelques minutes.");
    throw new AiError('http', raw);
  }
  const usedModel = j.model || model;
  const u = j.usage || {};
  store.logAiUsage({
    ts: Date.now(),
    fn: opts.fn,
    model: usedModel,
    input: u.input_tokens || 0,
    output: u.output_tokens || 0,
    cacheRead: u.cache_read_input_tokens || 0,
    cacheWrite: u.cache_creation_input_tokens || 0,
    cost: costOf(usedModel, u)
  });
  return {
    text: (j.content || []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join(''),
    model: usedModel
  };
}

export async function callJSON<S extends ZodTypeAny>(schema: S, opts: CallOpts): Promise<{ data: Infer<S>; model: string }> {
  const first = await call(opts);
  const tryParse = (t: string) => {
    try {
      return schema.safeParse(extractJSON(t));
    } catch (e: any) {
      return { success: false as const, error: { message: e.message } };
    }
  };
  const p1 = tryParse(first.text);
  if (p1.success) return { data: p1.data, model: first.model };

  const retry = await call({
    ...opts,
    messages: [
      ...opts.messages,
      { role: 'assistant', content: first.text.slice(0, 4000) || '(vide)' },
      {
        role: 'user',
        content: `Ta réponse n'est pas valide (${String((p1 as any).error?.message || '').slice(0, 300)}). Renvoie uniquement l'objet JSON demandé, sans texte autour.`
      }
    ]
  });
  const p2 = tryParse(retry.text);
  if (p2.success) return { data: p2.data, model: retry.model };
  throw new AiError('invalid', "Réponse de l'IA non conforme après deux essais.");
}

/** Vérifie la clé API et retourne la liste des modèles disponibles chez Anthropic. */
export async function testConnection(): Promise<{ ok: boolean; models: string[]; missing: string[]; error?: string }> {
  try {
    const r = await fetch(`${API_BASE}/v1/models?limit=100`, { headers: headers() });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, models: [], missing: [], error: j?.error?.message || `Erreur ${r.status}` };
    const ids: string[] = (j.data || []).map((m: any) => m.id);
    const configured = Object.values(store.aiConfig.models);
    const missing = configured.filter((m) => ids.length > 0 && !ids.includes(m));
    return { ok: true, models: ids, missing };
  } catch (e: any) {
    return { ok: false, models: [], missing: [], error: e?.message || 'Connexion impossible' };
  }
}

/* ---------- Prompts & contexte ---------- */

export function strategeSystem(D: Data, profile: Profile | null, facts: MemoryFact[]): string {
  const rules = profileRules(profile?.result);
  const known = facts.filter((f) => f.status === 'confirmé').slice(-40).map((f) => `- [${f.category}] ${f.text}`);
  const mode = activeMode(D);
  return [
    `Tu es le Stratège de LIFE 360, le coach de vie personnel de ${D.settings.name || "l'utilisateur"}. Tu réunis trois rôles : coach (tu motives et tu challenges), conseiller (tu aides à décider) et assistant (tu organises).`,
    "Tu arbitres entre les domaines au lieu d'empiler les objectifs : quand la charge est forte, tu allèges. Ton ton est chaleureux et concret, en français, au tutoiement, sans emoji et sans jargon.",
    "Règles de fiabilité : tu ne t'appuies que sur les faits présents dans les données et tu cites tes sources (dates, chiffres). S'il manque des données, tu le dis. Tu repères les contradictions entre ce qu'il veut et ce qu'il fait. Tu ne poses aucun diagnostic médical ou psychologique et tu ne prends aucune décision financière à sa place ; pour un sujet de santé sérieux, tu l'orientes vers un professionnel.",
    mode !== 'normal' ? `Mode de vie actuel : ${mode}${D.settings.modeUntil ? " jusqu'au " + D.settings.modeUntil : ''}. Adapte tes exigences en conséquence.` : '',
    rules.length ? 'Réglages de coaching issus de son profil, à respecter :\n- ' + rules.join('\n- ') : '',
    known.length ? 'Ce que tu sais de lui (confirmé par lui) :\n' + known.join('\n') : ''
  ].filter(Boolean).join('\n\n');
}

interface Ctx {
  mails?: Mail[];
  events?: CalEvent[];
  summaries?: Report[];
  decisions?: Decision[];
  detail?: number;
}

export function buildContext(D: Data, c: Ctx = {}): string {
  const t = D.today!;
  const g = D.settings.goals;
  const L: string[] = [];
  L.push(`Date : ${longDate(new Date(t + 'T12:00:00'))} (${t}).`);
  L.push(`Objectifs : poids cible ${g.poidsCible || 'non défini'} kg ; cigarettes au départ ${g.cigDepart || '?'} par jour ; budget ${g.budget || '?'} € par mois ; épargne visée ${g.epargne || '?'} € ; ${g.seances || '?'} séances de sport par semaine ; écran max ${g.ecranMax || '?'} min par jour.`);
  L.push('Indicateurs :');
  COACHES.forEach((co) => L.push(`- ${co.name} : ${stats(D, co.id).map((s) => `${s.l} ${s.v}`).join(' ; ')} ; tendance ${trend(D, co.id).txt}.`));
  const ch = D.challenges.filter((x) => !defiState(D, x).finished);
  if (ch.length) {
    L.push('Défis en cours :');
    ch.forEach((x) => {
      const s = defiState(D, x);
      L.push(`- ${x.title} : jour ${s.elapsed}/${x.days}, ${s.ok} réussis, ${s.ko} ratés, série ${s.streak}.`);
    });
  }
  const o = openItems(D);
  if (o.length) {
    L.push('Engagements ouverts :');
    o.slice(0, 20).forEach((e) => L.push(`- [${CO[e.coach]?.name}] ${describe(e)}`));
  }
  if (c.decisions?.length) {
    const openDec = c.decisions.filter((d) => d.status === 'ouverte').slice(0, 10);
    if (openDec.length) {
      L.push('Décisions en cours :');
      openDec.forEach((d) => L.push(`- ${d.date} : ${d.text}${d.expected ? ' (attendu : ' + d.expected + ')' : ''} ; revue le ${d.review}`));
    }
  }
  if (c.events?.length) {
    const evs = c.events.filter((e) => e.start.slice(0, 10) >= t).sort((a, b) => (a.start < b.start ? -1 : 1)).slice(0, 12);
    if (evs.length) {
      L.push('Agenda à venir :');
      evs.forEach((e) => L.push(`- ${e.allDay ? e.start.slice(0, 10) : e.start.slice(0, 16).replace('T', ' ')} ${e.title}`));
    }
  }
  const lc = lastContacts(D).slice(0, 5);
  if (lc.length) L.push('Proches les moins vus récemment : ' + lc.map((p) => `${p.name} (${p.date})`).join(', ') + '.');
  if (c.summaries?.length) {
    L.push('Résumés récents :');
    c.summaries.slice(-4).forEach((r) => L.push(`- ${r.type === 'week' ? 'Semaine ' : ''}${r.key} : ${r.data?.resume || ''}`));
  }
  const n = c.detail ?? 7;
  const recent = inLast(D.entries.filter((e) => !e.proposed), n, t).sort(byDate).slice(-60);
  if (recent.length) {
    L.push(`Saisies des ${n} derniers jours :`);
    recent.forEach((e) => L.push(`- ${e.date} [${CO[e.coach]?.name || e.coach}] ${describe(e)}`));
  }
  return L.join('\n');
}

export function parseSystem(now: { date: string; hm: string }, people: string[]): string {
  const types = COACHES.map((c) => `${c.id} : ${Object.entries(c.types).map(([k, ty]) => `${k} (${ty.name} ; champs ${ty.f.join(', ')})`).join(' | ')}`).join('\n');
  return `Tu es le moteur d'analyse de LIFE 360. On te donne ce que la personne dit à voix haute. Nous sommes le ${longDate(new Date(now.date + 'T12:00:00'))} (${now.date}), il est ${now.hm}.
D'abord, reconnais l'intention :
- "recit" : elle raconte ce qu'elle a fait ou ce qui l'attend ; découpe en éléments.
- "question" : elle pose une question au coach (« combien j'ai dépensé ce mois-ci ? ») ; recopie la question dans "question", items vide.
- "mode" : elle annonce un changement de rythme (« je suis en vacances jusqu'au 4 janvier », « je suis malade ») ; remplis "mode" avec mode parmi normal, charge, vacances, malade et until (AAAA-MM-JJ) si une date est donnée.
Une commande comme « ajoute le dentiste jeudi à 10 h » est un récit : elle produit un élément secretaire/rdv.
Types autorisés par coach :
${types}
Sens des champs : label = texte court ; value = nombre (minutes pour sport, écran et apprentissage ; heures décimales pour une nuit ; kg ; cm ; % de masse grasse ; nombre de cigarettes ou de verres ; calories d'un repas seulement si la personne les donne) ; amount = euros ; category = ${CATEGORIES.join(', ')} ; person = prénom ou lien ; trigger = ${TRIGGERS.join(', ')} ; intensity = 1 à 5 (envie, stress, ou fatigue pour une nuit) ; mood = 1 à 5 ; time = HH:MM (heure de coucher pour une nuit) ; due = échéance AAAA-MM-JJ ; pages = nombre ; social = minutes de réseaux sociaux ; resisted = true si l'envie de fumer a été tenue.
Personnes déjà connues (réutilise exactement ces noms) : ${people.length ? people.join(', ') : 'aucune'}.
Règles : n'invente rien ; nombres en chiffres ; "date" = jour où l'événement a eu lieu (AAAA-MM-JJ, aujourd'hui par défaut ; « cette nuit » donne une nuit datée d'aujourd'hui) ; résous les dates relatives ; une phrase peut produire plusieurs éléments (un dîner au restaurant à 18 € donne nutrition/repas et finance/depense) ; une promesse faite à quelqu'un va dans secretaire/promesse ; un appel ou un moment avec un proche va dans relations/moment ; une émotion positive va dans mental/bien, une contrariété dans mental/pesant ; une humeur générale donne mental/humeur.
Si UNE information importante est ambiguë (un nombre comme trois ou treize, une date floue), marque l'élément "uncertain": true avec une "question" courte, et mets la question la plus importante dans "clarification". Une seule clarification au maximum.
Réponds uniquement par du JSON : {"intent":"recit","items":[{"coach":"","type":"","date":"AAAA-MM-JJ","label":"","value":null,"amount":null,"category":"","person":"","trigger":"","intensity":null,"mood":null,"time":"","due":"","pages":null,"social":null,"resisted":null,"uncertain":false,"question":""}],"clarification":"","mode":null,"question":""}`;
}

/* ---------- Fonctions métier IA ---------- */

const saveReport = (type: Report['type'], key: string, data: unknown, model?: string): Report =>
  store.put<Report>('report', `${type}-${key}`, { id: `${type}-${key}`, type, key, data, created: Date.now(), model });

const loadProfile = () => store.get<Profile>('profile');
const loadFacts = () => store.list<MemoryFact>('memory');
const loadDecisions = () => store.list<Decision>('decision');
const loadEvents = () => store.list<CalEvent>('event');
const loadMessages = () => store.list<Message>('message').sort((a, b) => a.ts - b.ts);
const loadReports = (type?: Report['type']) =>
  store.list<Report>('report').filter((r) => !type || r.type === type).sort((a, b) => (a.key < b.key ? -1 : 1));
const summaries = () => loadReports().filter((r) => r.type === 'day' || r.type === 'week');

export async function parseDictation(text: string) {
  const now = { date: ymd(), hm: hmNow() };
  const D = buildDataSnapshot();
  const people = [
    ...new Set([
      ...D.entries.filter((e) => e.person).map((e) => e.person!.trim()),
      ...D.settings.circle.map((c) => c.name)
    ])
  ].slice(0, 40);
  const { data } = await callJSON(ParseResultSchema, {
    fn: 'parse',
    tier: 'fast',
    essential: true,
    system: parseSystem(now, people),
    messages: [{ role: 'user', content: text.slice(0, 6000) }],
    maxTokens: 2500
  });
  const items = cleanItems(data.items).map((it) => ({ ...it, date: it.date || now.date }));
  return {
    intent: data.intent,
    items,
    clarification: data.clarification || '',
    mode: data.mode || null,
    question: data.question || ''
  };
}

const DECISION_RX = /(j'ai décidé|je décide|c'est décidé|je vais (arrêter|commencer|prendre|passer|quitter|accepter|refuser)|on part sur|je m'engage|je choisis)/i;

export async function chat(text: string) {
  const D = buildDataSnapshot();
  const today = ymd();
  const sys =
    strategeSystem(D, loadProfile(), loadFacts()) +
    '\n\nTu échanges en conversation. Réponds en 150 mots maximum, en texte simple, sans titres ni listes à puces, et termine si utile par une seule question.';
  const ctx = buildContext(D, { summaries: summaries(), decisions: loadDecisions(), events: loadEvents(), detail: 3 });

  const userMsg: Message = { id: uid(), role: 'user', text: text.slice(0, 4000), ts: Date.now() };
  store.put('message', userMsg.id, userMsg);

  let hist = loadMessages().slice(-12);
  while (hist.length && hist[0].role !== 'user') hist = hist.slice(1);

  try {
    const { text: answer } = await call({
      fn: 'chat',
      tier: 'balanced',
      system: sys,
      context: ctx,
      messages: hist.map((m) => ({ role: m.role, content: m.text })),
      maxTokens: 900
    });
    const reply: Message = { id: uid(), role: 'assistant', text: answer.trim(), ts: Date.now() };
    store.put('message', reply.id, reply);

    let decision: { texte: string; raison?: string; attendu?: string; revue?: string } | null = null;
    if (DECISION_RX.test(text)) {
      try {
        const r = await callJSON(DecisionProposalSchema, {
          fn: 'decision',
          tier: 'fast',
          system: `Nous sommes le ${today}. Repère si le message contient une décision personnelle ferme. Si oui, résume-la, sa raison, le résultat attendu et une date de revue raisonnable (AAAA-MM-JJ, entre 2 et 8 semaines). Sinon "decision": null. Réponds uniquement en JSON : {"decision":{"texte":"","raison":"","attendu":"","revue":""}}`,
          messages: [{ role: 'user', content: text }],
          maxTokens: 300
        });
        decision = r.data.decision;
      } catch {
        decision = null;
      }
    }
    return { reply, decision };
  } catch (e) {
    // Si l'appel échoue, on retire le message utilisateur qui n'a pas reçu de réponse afin d'éviter un historique cassé
    store.purgeIds([userMsg.id]);
    throw e;
  }
}

export async function makeBrief() {
  const D = buildDataSnapshot();
  const { data, model } = await callJSON(BriefSchema, {
    fn: 'brief',
    tier: 'balanced',
    maxTokens: 1200,
    system: strategeSystem(D, loadProfile(), loadFacts()),
    context: buildContext(D, { events: loadEvents(), summaries: summaries(), decisions: loadDecisions() }),
    messages: [
      {
        role: 'user',
        content: `Prépare le briefing du ${D.today}. Au plus trois priorités réalistes, en arbitrant entre les domaines, en tenant compte des engagements et des défis. Réponds uniquement en JSON : {"titre":"une phrase qui donne le ton","message":"trois phrases maximum, avec les chiffres utiles","priorites":[{"coach":"id parmi ${Object.keys(CO).join(', ')}","texte":"action concrète","quand":"moment ou heure"}],"conseil":"une phrase"}`
      }
    ]
  });
  return saveReport('brief', ymd(), data, model);
}

export async function evening() {
  const D = buildDataSnapshot();
  const t = D.today!;
  const today = onDay(D.entries.filter((e) => !e.proposed), t).sort(byDate).map((e) => `- [${CO[e.coach]?.name}] ${describe(e)}`).join('\n');
  const tomorrow = openItems(D).filter((e) => e.due === addDays(t, 1)).map((e) => `- ${describe(e)}`).join('\n');
  const { data, model } = await callJSON(EveningSchema, {
    fn: 'evening',
    tier: 'fast',
    maxTokens: 300,
    system: strategeSystem(D, loadProfile(), []),
    messages: [
      {
        role: 'user',
        content: `Saisies du jour :\n${today || 'aucune'}\n\nÀ faire demain :\n${tomorrow || 'rien de daté'}\n\nRédige le retour du soir en trois phrases maximum : ce qui a avancé, ce qui attend demain, un encouragement sobre. JSON : {"texte":""}`
      }
    ]
  });
  return saveReport('evening', t, data, model);
}

export async function bilan() {
  const D = buildDataSnapshot();
  const due = loadDecisions().filter((d) => d.status === 'ouverte' && d.review <= D.today!);
  const { data, model } = await callJSON(BilanSchema, {
    fn: 'bilan',
    tier: 'balanced',
    maxTokens: 1400,
    system: strategeSystem(D, loadProfile(), loadFacts()),
    context: buildContext(D, { summaries: summaries(), decisions: loadDecisions(), events: loadEvents(), detail: 14 }),
    messages: [
      {
        role: 'user',
        content: `Fais le bilan de la semaine : compare avec la semaine précédente, repère les contradictions et les déséquilibres entre domaines.${due.length ? ' Décisions arrivées à date de revue : ' + due.map((d) => d.text).join(' ; ') + '.' : ''} Réponds uniquement en JSON : {"titre":"une phrase","constats":["trois constats factuels et chiffrés"],"actions":["trois actions concrètes pour la semaine"],"a_ta_place":"la seule chose que tu changerais à ma place","decisions_a_revoir":["décisions à revoir"]}`
      }
    ]
  });
  return saveReport('bilan', weekId(new Date(D.today + 'T12:00:00')), data, model);
}

export async function miroir() {
  const D = buildDataSnapshot();
  const dict = D.dictations
    .filter((d) => d.date >= addDays(D.today!, -30))
    .sort((a, b) => a.ts - b.ts)
    .slice(-40)
    .map((d) => `- ${d.date} : « ${d.text} »`)
    .join('\n');
  const prev = loadFacts().filter((f) => f.category === 'miroir').map((f) => `- ${f.text} (${f.status})`).join('\n');
  const { data, model } = await callJSON(MiroirSchema, {
    fn: 'miroir',
    tier: 'deep',
    maxTokens: 1400,
    system:
      strategeSystem(D, loadProfile(), loadFacts()) +
      "\n\nTu joues le rôle du Miroir : tu repères des schémas récurrents dans ses récits (sources d'énergie, d'usure, déclencheurs, écarts entre ce qu'il dit vouloir et ce qu'il fait). Chaque observation s'appuie sur au moins deux faits datés ; ce sont des hypothèses, jamais des certitudes ; aucun diagnostic, aucune étiquette psychologique.",
    context: buildContext(D, { summaries: summaries(), detail: 30 }),
    messages: [
      {
        role: 'user',
        content: `Ses dictées des 30 derniers jours :\n${dict || 'aucune'}\n${prev ? '\nObservations déjà soumises (ne les répète pas) :\n' + prev : ''}\n\nAu plus trois observations. JSON : {"items":[{"texte":"hypothèse en une phrase, au tutoiement","preuve":"faits datés"}]}`
      }
    ]
  });
  return saveReport('miroir', ymd().slice(0, 7), data, model);
}

export async function summarizeDay(date = addDays(ymd(), -1)) {
  const D = buildDataSnapshot();
  const ent = onDay(D.entries.filter((e) => !e.proposed), date).sort(byDate);
  const dict = D.dictations.filter((d) => d.date === date);
  if (!ent.length && !dict.length) return null;
  const { data, model } = await callJSON(DaySummarySchema, {
    fn: 'memoire',
    tier: 'fast',
    maxTokens: 700,
    system: 'Tu tiens la mémoire de LIFE 360. Résume une journée en cinq lignes factuelles au plus, sans jugement. Puis propose au plus trois faits durables nouveaux sur la personne (préférence, contrainte, fait marquant), uniquement s\'ils sont explicitement dits. Réponds uniquement en JSON : {"resume":"","faits":[{"texte":"","categorie":"profil|preference|contrainte|fait"}]}',
    messages: [
      {
        role: 'user',
        content: `Journée du ${date}.\nSaisies :\n${ent.map((e) => `- [${CO[e.coach]?.name}] ${describe(e)}`).join('\n') || 'aucune'}\nDictées :\n${dict.map((d) => '« ' + d.text + ' »').join('\n') || 'aucune'}`
      }
    ]
  });
  const rep = saveReport('day', date, { resume: data.resume }, model);
  const known = new Set(loadFacts().map((f) => f.text.toLowerCase()));
  for (const f of data.faits) {
    if (known.has(f.texte.toLowerCase())) continue;
    const fact: MemoryFact = { id: uid(), text: f.texte, category: f.categorie, status: 'proposé', source: `résumé du ${date}`, date };
    store.put('memory', fact.id, fact);
  }
  return rep;
}

export async function summarizeWeek() {
  const days = loadReports('day').slice(-7);
  if (!days.length) return null;
  const { data, model } = await callJSON(WeekSummarySchema, {
    fn: 'memoire',
    tier: 'fast',
    maxTokens: 600,
    system: 'Tu tiens la mémoire de LIFE 360. Condense les résumés quotidiens en un résumé de semaine de dix lignes au plus, factuel. JSON : {"resume":""}',
    messages: [{ role: 'user', content: days.map((d) => `${d.key} : ${d.data?.resume}`).join('\n') }]
  });
  return saveReport('week', weekId(new Date(ymd() + 'T12:00:00')), data, model);
}

type Img = { data: string; mediaType: 'image/jpeg' | 'image/png' | 'image/webp' };
const imgMsg = (img: Img, text: string): Msg[] => [
  {
    role: 'user',
    content: [
      { type: 'image', source: { type: 'base64', media_type: img.mediaType, data: img.data } },
      { type: 'text', text }
    ]
  }
];

export async function screenFromCapture(img: Img): Promise<Partial<Entry>> {
  const date = ymd();
  const { data } = await callJSON(ScreenTimeSchema, {
    fn: 'capture-ecran',
    tier: 'fast',
    maxTokens: 500,
    system: "Tu lis une capture d'écran de Bien-être numérique (Android). Extrais uniquement les chiffres visibles ; n'invente rien. Les durées sont en minutes. Les réseaux sociaux regroupent Instagram, Facebook, TikTok, X, Snapchat, LinkedIn, YouTube, Reddit, Threads.",
    messages: imgMsg(img, `Nous sommes le ${date}. JSON : {"date":"AAAA-MM-JJ si visible","total_min":0,"reseaux_min":null,"deverrouillages":null,"top":[{"app":"","min":0}]}`)
  });
  return {
    coach: 'ecran',
    type: 'ecran',
    date: data.date || date,
    value: Math.round(data.total_min),
    social: data.reseaux_min ?? undefined,
    label: data.top.slice(0, 3).map((t) => `${t.app} ${Math.round(t.min)} min`).join(', '),
    src: 'capture'
  };
}

export async function mealFromPhoto(img: Img): Promise<Partial<Entry>> {
  const date = ymd();
  const hm = hmNow();
  const { data } = await callJSON(MealSchema, {
    fn: 'photo-repas',
    tier: 'fast',
    maxTokens: 400,
    system: 'Tu identifies un repas sur une photo et tu estimes ses calories de façon prudente. Si tu ne peux pas estimer, kcal = null.',
    messages: imgMsg(img, 'JSON : {"repas":"description courte","kcal":0,"remarque":""}')
  });
  return {
    coach: 'nutrition',
    type: 'repas',
    date,
    time: hm,
    label: data.repas,
    value: data.kcal ?? undefined,
    estimate: true,
    src: 'photo'
  };
}

export function decisionFrom(p: { texte: string; raison?: string; attendu?: string; revue?: string }): Decision {
  const d: Decision = {
    id: uid(),
    text: p.texte,
    why: p.raison,
    expected: p.attendu,
    review: p.revue || addDays(ymd(), 28),
    status: 'ouverte',
    date: ymd()
  };
  return store.put('decision', d.id, d);
}
