/* Formats et dates (heure locale, jamais UTC pour les jours). */

export const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (d: Date = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const hmNow = (d: Date = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const toDate = (s: string) => new Date(s + 'T12:00:00');
export const addDays = (s: string, n: number) => {
  const d = toDate(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
};
export const daysBetween = (a: string, b: string) => Math.round((toDate(b).getTime() - toDate(a).getTime()) / 86400000);
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
export const isYmd = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** Lit un nombre saisi ou dicté : virgule ou point, espaces, null si vide. */
export const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const n = Number(String(v).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export const fmtNum = (n: number | null | undefined, d = 1) =>
  n === null || n === undefined || Number.isNaN(n) ? '—' : Number(n).toLocaleString('fr-FR', { maximumFractionDigits: d });

export const fmtEur = (n: number | null | undefined) => fmtNum(n, 0) + ' €';

export const fmtMin = (m: number | null | undefined) => {
  if (m === null || m === undefined || Number.isNaN(m)) return '—';
  m = Math.round(m);
  if (m < 60) return m + ' min';
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h + ' h' + (r ? ' ' + pad(r) : '');
};

export const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
export const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const MOIS_C = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

export const fmtDate = (s?: string) => {
  if (!s) return '';
  const d = toDate(s);
  return `${d.getDate()} ${MOIS_C[d.getMonth()]}`;
};

export const longDate = (d: Date = new Date()) => `${JOURS[d.getDay()]} ${d.getDate()} ${MOIS[d.getMonth()]}`;

export const ago = (s: string, today = ymd()) => {
  const n = daysBetween(s, today);
  return n <= 0 ? "aujourd'hui" : n === 1 ? 'hier' : `il y a ${n} j`;
};

export const weekKey = (d: Date = new Date()) => {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return { y: t.getUTCFullYear(), w: Math.ceil(((t.getTime() - y0.getTime()) / 86400000 + 1) / 7) };
};

export const weekId = (d: Date = new Date()) => {
  const k = weekKey(d);
  return `${k.y}-S${pad(k.w)}`;
};
