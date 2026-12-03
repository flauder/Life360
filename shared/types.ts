/* Types partagés pour LIFE 360 (PWA autonome, 100 % compatible avec le format d'export V3). */

export type Kind =
  | 'entry' | 'dictation' | 'challenge' | 'settings' | 'profile'
  | 'memory' | 'decision' | 'message' | 'report' | 'mail' | 'event';

export const KINDS: Kind[] = [
  'entry', 'dictation', 'challenge', 'settings', 'profile',
  'memory', 'decision', 'message', 'report', 'mail', 'event'
];

export const PRIVATE_KINDS: Kind[] = ['dictation', 'profile', 'memory', 'message', 'mail'];

export interface SyncRecord<T = any> {
  id: string;
  kind: Kind;
  data: T;
  updated_at: number;
  deleted: 0 | 1;
  seq?: number;
}

export type Source = 'dictée' | 'manuel' | 'gmail' | 'agenda' | 'photo' | 'capture';

export interface Entry {
  id: string;
  ts: number;
  coach: string;
  type: string;
  date: string;
  label?: string;
  value?: number;
  amount?: number;
  category?: string;
  person?: string;
  trigger?: string;
  intensity?: number;
  mood?: number;
  time?: string;
  due?: string;
  pages?: number;
  social?: number;
  resisted?: boolean;
  done?: boolean;
  estimate?: boolean;
  proposed?: boolean;
  src?: Source;
  dictationId?: string;
}

export interface Dictation {
  id: string;
  ts: number;
  date: string;
  text: string;
  itemIds: string[];
  reanalysedAt?: number;
}

export interface Challenge {
  id: string;
  tpl: string;
  n: number | null;
  title: string;
  days: number;
  start: string;
  checks: Record<string, boolean>;
  created: number;
}

export interface Goals {
  poidsCible: string;
  cigDepart: string;
  prixPaquet: string;
  budget: string;
  epargne: string;
  seances: string;
  ecranMax: string;
}

export interface RadarSettings {
  sportDays: number;
  budgetPct: number;
  budgetBeforeDay: number;
  contactDays: number;
  sleepHours: number;
  mailDays: number;
  maxAlerts: number;
}

export type LifeMode = 'normal' | 'charge' | 'vacances' | 'malade';

export interface Settings {
  name: string;
  theme: 'ivoire' | 'sauge' | 'clair';
  morning: string;
  evening: string;
  voice: boolean;
  lockMinutes: number;
  mode: LifeMode;
  modeUntil: string;
  goals: Goals;
  radar: RadarSettings;
  circle: { name: string; days: number }[];
  notifications: boolean;
  v: number;
}

export interface ProfileResult {
  focus: number;
  autonomie: number;
  ecart: number;
  stress: number;
  franchise: number;
  chrono: 'matin' | 'intermediaire' | 'soir';
  stages: Record<string, number>;
  date: string;
}

export interface Profile {
  answers: Record<string, string>;
  result: ProfileResult | null;
}

export interface MemoryFact {
  id: string;
  text: string;
  category: 'profil' | 'preference' | 'contrainte' | 'fait' | 'miroir';
  status: 'proposé' | 'confirmé' | 'rejeté';
  source: string;
  date: string;
}

export interface Decision {
  id: string;
  text: string;
  why?: string;
  expected?: string;
  review: string;
  outcome?: string;
  status: 'ouverte' | 'revue';
  date: string;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  ts: number;
}

export interface Report {
  id: string;
  type: 'brief' | 'bilan' | 'miroir' | 'day' | 'week' | 'evening';
  key: string;
  data: any;
  created: number;
  model?: string;
}

export interface Mail {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  date: string;
  snippet: string;
  category: 'urgent' | 'repondre' | 'lire' | 'sans';
  summary: string;
  status: 'a-traiter' | 'brouillon' | 'traite';
  draft?: { subject: string; body: string; tone: string; gmailDraftId?: string };
  sent?: boolean;
  awaitingReply?: boolean;
  filtered?: boolean;
}

export interface CalEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
}

export interface LocalPhoto {
  id: string;
  date: string;
  view: 'face' | 'profil' | 'dos';
  dataUrl: string;
  size: number;
  created: number;
}

export interface AiUsageRow {
  ts: number;
  fn: string;
  model: string;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  cost: number;
}

export interface RadarActionLog {
  key: string;
  rule: string;
  action: 'fait' | 'ignorer';
  ts: number;
}

export interface LocalAiConfig {
  apiKey: string;
  monthlyCapUsd: number;
  models: {
    fast: string;
    balanced: string;
    deep: string;
  };
}

export const DEFAULT_AI_CONFIG: LocalAiConfig = {
  apiKey: '',
  monthlyCapUsd: 15,
  models: {
    fast: 'claude-haiku-5-5',
    balanced: 'claude-sonnet-5-5',
    deep: 'claude-opus-5-5'
  }
};

export const DEFAULT_SETTINGS: Settings = {
  name: '',
  theme: 'ivoire',
  morning: '07:30',
  evening: '21:00',
  voice: false,
  lockMinutes: 5,
  mode: 'normal',
  modeUntil: '',
  goals: { poidsCible: '', cigDepart: '', prixPaquet: '12', budget: '', epargne: '', seances: '3', ecranMax: '' },
  radar: { sportDays: 8, budgetPct: 85, budgetBeforeDay: 20, contactDays: 30, sleepHours: 6, mailDays: 3, maxAlerts: 3 },
  circle: [],
  notifications: true,
  v: 1
};

export interface Data {
  entries: Entry[];
  dictations: Dictation[];
  challenges: Challenge[];
  settings: Settings;
  photoCount: number;
  today?: string;
}
