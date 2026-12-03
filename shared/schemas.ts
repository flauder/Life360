/* Schémas de validation des réponses de l'IA et des données importées/exportées. */
import { z } from 'zod';
import { COACH_IDS, CATEGORIES, TRIGGERS, isValidType } from './coaches';
import { KINDS } from './types';
import { num } from './format';

const optNum = z.preprocess((v) => num(v), z.number().nullable()).optional();
const optStr = (max = 200) =>
  z.preprocess((v) => (v === null || v === undefined ? undefined : String(v).trim() || undefined), z.string().max(max).optional());
const optDate = z.preprocess((v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined), z.string().optional());
const optTime = z.preprocess((v) => (typeof v === 'string' && /^\d{1,2}:\d{2}$/.test(v.trim()) ? v.trim().padStart(5, '0') : undefined), z.string().optional());
const scale = z.preprocess((v) => {
  const n = num(v);
  return n === null ? undefined : Math.round(Math.min(5, Math.max(1, n)));
}, z.number().optional());

export const ParsedItemSchema = z.object({
  coach: z.enum(COACH_IDS),
  type: z.string(),
  date: optDate,
  label: optStr(),
  value: optNum,
  amount: optNum,
  category: z.preprocess((v) => (CATEGORIES.includes(String(v)) ? v : undefined), z.string().optional()),
  person: optStr(80),
  trigger: z.preprocess((v) => (TRIGGERS.includes(String(v)) ? v : undefined), z.string().optional()),
  intensity: scale,
  mood: scale,
  time: optTime,
  due: optDate,
  pages: optNum,
  social: optNum,
  resisted: z.preprocess((v) => (typeof v === 'boolean' ? v : undefined), z.boolean().optional()),
  uncertain: z.preprocess((v) => v === true, z.boolean()).optional(),
  question: optStr(160)
}).refine((it) => isValidType(it.coach, it.type), { message: 'type inconnu pour ce coach' });

export type ParsedItem = z.infer<typeof ParsedItemSchema>;

export const ParseResultSchema = z.object({
  intent: z.enum(['recit', 'question', 'mode']).default('recit'),
  items: z.array(z.unknown()).default([]),
  clarification: optStr(160),
  mode: z.object({ mode: z.enum(['normal', 'charge', 'vacances', 'malade']), until: optDate }).nullable().optional(),
  question: optStr(500)
});

export function cleanItems(raw: unknown[]): ParsedItem[] {
  const out: ParsedItem[] = [];
  for (const r of raw) {
    const p = ParsedItemSchema.safeParse(r);
    if (p.success) out.push(p.data);
  }
  return out;
}

export const BriefSchema = z.object({
  titre: z.string().min(1).max(160),
  message: z.string().min(1).max(900),
  priorites: z.array(z.object({
    coach: z.preprocess((v) => (COACH_IDS.includes(String(v)) ? v : 'secretaire'), z.string()),
    texte: z.string().min(1).max(200),
    quand: optStr(60)
  })).max(3).default([]),
  conseil: optStr(300)
});
export type Brief = z.infer<typeof BriefSchema>;

export const BilanSchema = z.object({
  titre: z.string().min(1).max(160),
  constats: z.array(z.string().min(1).max(300)).min(1).max(3),
  actions: z.array(z.string().min(1).max(300)).min(1).max(3),
  a_ta_place: optStr(300),
  decisions_a_revoir: z.array(z.string().max(200)).max(5).default([])
});
export type Bilan = z.infer<typeof BilanSchema>;

export const MiroirSchema = z.object({
  items: z.array(z.object({ texte: z.string().min(1).max(300), preuve: z.string().min(1).max(400) })).max(3)
});

export const DaySummarySchema = z.object({
  resume: z.string().min(1).max(800),
  faits: z.array(z.object({
    texte: z.string().min(1).max(240),
    categorie: z.enum(['profil', 'preference', 'contrainte', 'fait']).catch('fait')
  })).max(3).default([])
});

export const WeekSummarySchema = z.object({ resume: z.string().min(1).max(1500) });
export const EveningSchema = z.object({ texte: z.string().min(1).max(500) });

export const ScreenTimeSchema = z.object({
  date: optDate,
  total_min: z.preprocess((v) => num(v), z.number().min(0).max(1440)),
  reseaux_min: optNum,
  deverrouillages: optNum,
  top: z.array(z.object({ app: z.string().max(60), min: z.preprocess((v) => num(v) ?? 0, z.number()) })).max(8).default([])
});

export const MealSchema = z.object({
  repas: z.string().min(1).max(160),
  kcal: z.preprocess((v) => num(v), z.number().min(0).max(5000).nullable()),
  remarque: optStr(240)
});

export const DecisionProposalSchema = z.object({
  decision: z.object({
    texte: z.string().min(1).max(240),
    raison: optStr(300),
    attendu: optStr(240),
    revue: optDate
  }).nullable()
});

export const SyncRecordSchema = z.object({
  id: z.string().min(1).max(80).regex(/^[A-Za-z0-9_.:-]+$/),
  kind: z.enum(KINDS as [string, ...string[]]),
  data: z.record(z.unknown()),
  updated_at: z.number().int().positive(),
  deleted: z.union([z.literal(0), z.literal(1)])
});

export function extractJSON(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : text;
  const a = body.indexOf('{');
  const b = body.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('réponse sans JSON');
  return JSON.parse(body.slice(a, b + 1));
}
