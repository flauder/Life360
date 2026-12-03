/* Indicateurs, tendances, séries, objectifs et défis. */
import type { Challenge, Data, Entry } from './types';
import { OPENABLE } from './coaches';
import { addDays, ago, clamp, daysBetween, fmtDate, fmtEur, fmtMin, fmtNum, num, pad, ymd } from './format';

export interface Stat { l: string; v: string }
export type Tone = 'good' | 'warn' | 'muted';

const today = (D: Data) => D.today || ymd();
export const byDate = (a: Entry, b: Entry) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.ts || 0) - (b.ts || 0));
export const E = (D: Data, coach: string, type?: string) => D.entries.filter((e) => e.coach === coach && !e.proposed && (!type || e.type === type));
export const inLast = <T extends { date: string }>(arr: T[], n: number, ref: string) => arr.filter((e) => { const d = daysBetween(e.date, ref); return d >= 0 && d < n; });
export const onDay = <T extends { date: string }>(arr: T[], d: string) => arr.filter((e) => e.date === d);
export const sum = (arr: Entry[], k: keyof Entry = 'value') => arr.reduce((a, e) => a + (num(e[k]) || 0), 0);
export const avg = (arr: Entry[], k: keyof Entry = 'value') => {
  const v = arr.map((e) => num(e[k])).filter((x): x is number => x !== null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
export const last = (arr: Entry[]) => arr.slice().sort(byDate).at(-1);
export const first = (arr: Entry[]) => arr.slice().sort(byDate)[0];
export const byDay = (arr: Entry[], k: keyof Entry = 'value') => {
  const m: Record<string, number> = {};
  arr.forEach((e) => { m[e.date] = (m[e.date] || 0) + (num(e[k]) || 0); });
  return m;
};
export const avgPerDay = (arr: Entry[], k: keyof Entry = 'value') => {
  const v = Object.values(byDay(arr, k));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
export const monthOf = (s: string) => s.slice(0, 7);
const topOf = (vals: (string | undefined)[]) => {
  const c: Record<string, number> = {};
  vals.filter(Boolean).forEach((v) => { c[v!] = (c[v!] || 0) + 1; });
  const t = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
  return t ? t[0] : null;
};
export const toMinOfNight = (hhmm?: string) => {
  if (!hhmm || !/^\d{1,2}:\d{2}/.test(hhmm)) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return (h < 12 ? h + 24 : h) * 60 + m;
};
const fromMinOfNight = (m: number | null) => {
  if (m === null) return '—';
  m = Math.round(m) % 1440;
  return `${pad(Math.floor(m / 60))} h ${pad(m % 60)}`;
};
export const openItems = (D: Data) => D.entries.filter((e) => OPENABLE.includes(e.type) && !e.done && !e.proposed);
export const loggedDay = (D: Data, d: string) => D.entries.some((e) => e.date === d && !e.proposed) || D.dictations.some((j) => j.date === d);
export const monthSpend = (D: Data, m = monthOf(today(D))) => sum(E(D, 'finance', 'depense').filter((e) => monthOf(e.date) === m), 'amount');

export function savedCig(D: Data) {
  const g = D.settings.goals;
  const base = num(g.cigDepart);
  const price = (num(g.prixPaquet) || 12) / 20;
  if (!base) return null;
  return Object.values(byDay(E(D, 'tabac', 'cigarettes'))).reduce((a, n) => a + Math.max(0, base - n), 0) * price;
}

export function lastContacts(D: Data) {
  const m: Record<string, { name: string; date: string }> = {};
  E(D, 'relations', 'moment').forEach((e) => {
    const p = (e.person || '').trim();
    if (!p) return;
    const k = p.toLowerCase();
    if (!m[k] || m[k].date < e.date) m[k] = { name: p, date: e.date };
  });
  return Object.values(m).sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** Tous les anniversaires à venir triés par date (corrige le bug V3.1 qui ignorait un 2e anniversaire proche). */
export function upcomingBirthdays(D: Data): { name: string; d: string }[] {
  const t = today(D);
  const y = Number(t.slice(0, 4));
  return E(D, 'relations', 'anniversaire')
    .filter((e) => e.due && e.due.length >= 10)
    .map((e) => {
      let d = `${y}${e.due!.slice(4)}`;
      if (d < t) d = `${y + 1}${e.due!.slice(4)}`;
      return { name: e.person || e.label || '?', d };
    })
    .sort((a, b) => (a.d < b.d ? -1 : 1));
}

export function nextBirthday(D: Data) {
  return upcomingBirthdays(D)[0] || null;
}

export function stats(D: Data, id: string): Stat[] {
  const t = today(D);
  const g = D.settings.goals;
  switch (id) {
    case 'sport': {
      const a = E(D, 'sport');
      const w = inLast(a, 7, t);
      const l = last(a);
      const weeks = new Set(inLast(a, 84, t).map((e) => Math.floor(daysBetween(e.date, t) / 7))).size;
      return [
        { l: 'Séances 7 j', v: w.length + (num(g.seances) ? ' / ' + g.seances : '') },
        { l: 'Durée 7 j', v: fmtMin(sum(w)) },
        { l: 'Régularité', v: weeks + ' sem. / 12' },
        { l: 'Dernière séance', v: l ? ago(l.date, t) : '—' }
      ];
    }
    case 'tabac': {
      const c = E(D, 'tabac', 'cigarettes');
      const a7 = avgPerDay(inLast(c, 7, t));
      const trig = topOf(inLast(E(D, 'tabac'), 30, t).map((e) => e.trigger));
      const sv = savedCig(D);
      return [
        { l: "Aujourd'hui", v: c.length ? sum(onDay(c, t)) + ' cig.' : '—' },
        { l: 'Moyenne 7 j', v: a7 === null ? '—' : fmtNum(a7) + ' / jour' },
        { l: 'Déclencheur n° 1', v: trig || '—' },
        { l: 'Économisés', v: sv === null ? 'À régler' : fmtEur(sv) }
      ];
    }
    case 'corps': {
      const p = E(D, 'corps', 'poids');
      const lp = last(p);
      const fp = first(p);
      const lt = last(E(D, 'corps', 'taille'));
      const lg = last(E(D, 'corps', 'grasse'));
      const d = lp && fp && lp !== fp ? (num(lp.value) || 0) - (num(fp.value) || 0) : null;
      return [
        { l: 'Poids', v: lp ? fmtNum(lp.value) + ' kg' : '—' },
        { l: 'Depuis le début', v: d === null ? '—' : (d > 0 ? '+' : '') + fmtNum(d) + ' kg' },
        { l: lg ? 'Masse grasse' : 'Tour de taille', v: lg ? fmtNum(lg.value) + ' %' : lt ? fmtNum(lt.value, 0) + ' cm' : '—' },
        { l: 'Photos', v: String(D.photoCount) }
      ];
    }
    case 'nutrition': {
      const lr = last(E(D, 'nutrition', 'repas'));
      return [
        { l: "Repas aujourd'hui", v: String(onDay(E(D, 'nutrition', 'repas'), t).length) },
        { l: 'Grignotages 7 j', v: String(inLast(E(D, 'nutrition', 'grignotage'), 7, t).length) },
        { l: 'Alcool 7 j', v: fmtNum(sum(inLast(E(D, 'nutrition', 'alcool'), 7, t)), 0) + ' verres' },
        { l: 'Dernier repas', v: lr ? (lr.label || 'Repas') : '—' }
      ];
    }
    case 'sommeil': {
      const n = E(D, 'sommeil', 'nuit');
      const w = inLast(n, 7, t);
      const a = avg(w);
      const ln = last(n);
      const bt = w.map((e) => toMinOfNight(e.time)).filter((x): x is number => x !== null);
      return [
        { l: 'Durée moyenne', v: a === null ? '—' : fmtMin(a * 60) },
        { l: 'Coucher moyen', v: bt.length ? fromMinOfNight(bt.reduce((x, y) => x + y, 0) / bt.length) : '—' },
        { l: 'Fatigue moyenne', v: avg(w, 'intensity') === null ? '—' : fmtNum(avg(w, 'intensity')) + ' / 5' },
        { l: 'Dernière nuit', v: ln ? fmtMin((num(ln.value) || 0) * 60) : '—' }
      ];
    }
    case 'ecran': {
      const s = E(D, 'ecran');
      const a7 = avgPerDay(inLast(s, 7, t));
      const p7 = avgPerDay(inLast(s, 7, addDays(t, -7)));
      const ls = last(s);
      const tr = a7 !== null && p7 !== null ? a7 - p7 : null;
      return [
        { l: 'Dernier jour', v: ls ? fmtMin(num(ls.value)) : '—' },
        { l: 'Moyenne 7 j', v: a7 === null ? '—' : fmtMin(a7) },
        { l: 'Réseaux sociaux', v: ls && num(ls.social) !== null ? fmtMin(num(ls.social)) : '—' },
        { l: 'Sur 7 jours', v: tr === null ? '—' : (tr > 0 ? '+' : '−') + fmtMin(Math.abs(tr)) }
      ];
    }
    case 'finance': {
      const m = monthOf(t);
      const dep = monthSpend(D, m);
      const ep = sum(E(D, 'finance', 'epargne').filter((e) => monthOf(e.date) === m), 'amount');
      const b = num(g.budget);
      return [
        { l: 'Dépensé ce mois', v: fmtEur(dep) },
        { l: 'Budget', v: b ? fmtEur(b) : 'À régler' },
        { l: 'Consommé', v: b ? Math.round(dep / b * 100) + ' %' : '—' },
        { l: 'Épargne du mois', v: fmtEur(ep) + (num(g.epargne) ? ' / ' + fmtEur(num(g.epargne)) : '') }
      ];
    }
    case 'secretaire': {
      const o = openItems(D).filter((e) => e.coach === 'secretaire');
      const rdv = o
        .filter((e) => e.type === 'rdv' && (!e.due || e.due >= t))
        .sort((a, b) => ((a.due || '') + (a.time || '') < (b.due || '') + (b.time || '') ? -1 : 1));
      return [
        { l: 'Rendez-vous à venir', v: String(rdv.length) },
        { l: 'Promesses à tenir', v: String(o.filter((e) => e.type === 'promesse').length) },
        { l: 'Tâches ouvertes', v: String(o.filter((e) => e.type === 'tache').length) },
        { l: 'Prochain', v: rdv[0] ? (rdv[0].label || 'RDV') + (rdv[0].due ? ', ' + fmtDate(rdv[0].due) : '') : '—' }
      ];
    }
    case 'relations': {
      const lc = lastContacts(D);
      const old = lc[0];
      const nb = nextBirthday(D);
      const lm = last(E(D, 'relations', 'moment'));
      return [
        { l: 'Moments 7 j', v: String(inLast(E(D, 'relations', 'moment'), 7, t).length) },
        { l: 'Sans nouvelles', v: old ? `${old.name}, ${daysBetween(old.date, t)} j` : '—' },
        { l: 'Anniversaire', v: nb ? `${nb.name}, J−${daysBetween(t, nb.d)}` : '—' },
        { l: 'Dernier moment', v: lm ? (lm.person || lm.label || '—') : '—' }
      ];
    }
    case 'mental': {
      const h = inLast(E(D, 'mental', 'humeur'), 7, t);
      const st = inLast(E(D, 'mental', 'stress'), 7, t);
      const b = last(E(D, 'mental', 'bien'));
      const p = last(E(D, 'mental', 'pesant'));
      return [
        { l: 'Humeur 7 j', v: avg(h, 'mood') === null ? '—' : fmtNum(avg(h, 'mood')) + ' / 5' },
        { l: 'Stress 7 j', v: avg(st, 'intensity') === null ? '—' : fmtNum(avg(st, 'intensity')) + ' / 5' },
        { l: "T'a fait du bien", v: b?.label || '—' },
        { l: "T'a pesé", v: p?.label || '—' }
      ];
    }
    case 'apprentissage': {
      const s = inLast(E(D, 'apprentissage'), 7, t);
      const ls = last(E(D, 'apprentissage'));
      return [
        { l: 'Sessions 7 j', v: String(s.length) },
        { l: 'Temps 7 j', v: fmtMin(sum(s)) },
        { l: 'Pages 7 j', v: fmtNum(sum(s, 'pages'), 0) },
        { l: 'Dernière', v: ls ? (ls.label || 'Session') : '—' }
      ];
    }
    case 'carriere': {
      const o = openItems(D).filter((e) => e.coach === 'carriere');
      const la = last(E(D, 'carriere', 'avancee'));
      return [
        { l: 'Avancées 30 j', v: String(inLast(E(D, 'carriere', 'avancee'), 30, t).length) },
        { l: 'Étapes ouvertes', v: String(o.filter((e) => e.type === 'etape').length) },
        { l: 'Décisions en attente', v: String(o.filter((e) => e.type === 'decision').length) },
        { l: 'Dernière avancée', v: la?.label || '—' }
      ];
    }
  }
  return [];
}

function keyMetric(D: Data, id: string, ref: string): { v: number | null; up: boolean; zeroOk?: boolean; now?: boolean } {
  const w = (c: string, ty?: string) => inLast(E(D, c, ty), 7, ref);
  switch (id) {
    case 'sport': return { v: sum(w('sport')), up: true, zeroOk: true };
    case 'tabac': return { v: avgPerDay(w('tabac', 'cigarettes')), up: false };
    case 'corps': return { v: avg(w('corps', 'poids')), up: false };
    case 'nutrition': return { v: w('nutrition', 'grignotage').length + sum(w('nutrition', 'alcool')), up: false, zeroOk: true };
    case 'sommeil': return { v: avg(w('sommeil', 'nuit')), up: true };
    case 'ecran': return { v: avgPerDay(w('ecran')), up: false };
    case 'finance': return { v: sum(w('finance', 'depense'), 'amount'), up: false, zeroOk: true };
    case 'secretaire': return { v: openItems(D).filter((e) => e.coach === 'secretaire' && e.due && e.due < today(D)).length, up: false, now: true };
    case 'relations': return { v: w('relations', 'moment').length, up: true, zeroOk: true };
    case 'mental': return { v: avg(w('mental', 'humeur'), 'mood'), up: true };
    case 'apprentissage': return { v: sum(w('apprentissage')), up: true, zeroOk: true };
    case 'carriere': return { v: w('carriere', 'avancee').length, up: true, zeroOk: true };
  }
  return { v: null, up: true };
}

export function trend(D: Data, id: string): { txt: string; tone: Tone } {
  if (!E(D, id).length) return { txt: 'Pas encore de données', tone: 'muted' };
  const c = keyMetric(D, id, today(D));
  if (c.now) return (c.v || 0) > 0 ? { txt: `${c.v} en retard`, tone: 'warn' } : { txt: 'À jour', tone: 'good' };
  const p = keyMetric(D, id, addDays(today(D), -7));
  if (c.v === null || p.v === null || (!c.zeroOk && (c.v === 0 || p.v === 0))) return { txt: 'Pas assez de recul', tone: 'muted' };
  if (p.v === 0 && c.v === 0) return { txt: 'Stable', tone: 'muted' };
  const ch = (c.v - p.v) / Math.max(Math.abs(p.v), 1e-6);
  if (Math.abs(ch) < 0.05) return { txt: 'Stable', tone: 'muted' };
  return (ch > 0) === c.up ? { txt: 'En progrès', tone: 'good' } : { txt: 'À surveiller', tone: 'warn' };
}

export interface Series {
  kind: 'bar' | 'line';
  pts: { d: string; v: number | null }[];
  goal?: number | null;
  goalL?: string;
  unit?: string;
  title: string;
  min?: number;
  max?: number;
}

export function series(D: Data, id: string, n = 30): Series | null {
  const t = today(D);
  const g = D.settings.goals;
  const days = Array.from({ length: n }, (_, i) => addDays(t, i - n + 1));
  const perDay = (arr: Entry[], k: keyof Entry = 'value', mode: 'sum' | 'count' | 'avg' = 'sum') =>
    days.map((d) => {
      const x = onDay(arr, d);
      if (!x.length) return { d, v: null as number | null };
      return { d, v: mode === 'count' ? x.length : mode === 'avg' ? avg(x, k) : sum(x, k) };
    });

  let s: Series | null = null;
  switch (id) {
    case 'sport': s = { kind: 'bar', pts: perDay(E(D, 'sport')), unit: 'min', title: 'Minutes de sport' }; break;
    case 'tabac': s = { kind: 'bar', pts: perDay(E(D, 'tabac', 'cigarettes')), goal: num(g.cigDepart), goalL: 'départ', title: 'Cigarettes par jour' }; break;
    case 'corps': s = { kind: 'line', pts: perDay(E(D, 'corps', 'poids'), 'value', 'avg'), goal: num(g.poidsCible), goalL: 'cible', unit: 'kg', title: 'Poids' }; break;
    case 'nutrition': s = { kind: 'bar', pts: days.map((d) => ({ d, v: loggedDay(D, d) ? onDay(E(D, 'nutrition', 'grignotage'), d).length + sum(onDay(E(D, 'nutrition', 'alcool'), d)) : null })), title: 'Grignotages et verres' }; break;
    case 'sommeil': s = { kind: 'line', pts: perDay(E(D, 'sommeil', 'nuit'), 'value', 'avg'), goal: 7, goalL: '7 h', unit: 'h', title: 'Heures de sommeil' }; break;
    case 'ecran': s = { kind: 'bar', pts: perDay(E(D, 'ecran')), goal: num(g.ecranMax), goalL: 'max', unit: 'min', title: "Minutes d'écran" }; break;
    case 'finance': s = { kind: 'bar', pts: perDay(E(D, 'finance', 'depense'), 'amount'), unit: '€', title: 'Dépenses' }; break;
    case 'relations': s = { kind: 'bar', pts: perDay(E(D, 'relations', 'moment'), 'value', 'count'), title: 'Moments partagés' }; break;
    case 'mental': s = { kind: 'line', pts: perDay(E(D, 'mental', 'humeur'), 'mood', 'avg'), min: 1, max: 5, title: 'Humeur (1 à 5)' }; break;
    case 'apprentissage': s = { kind: 'bar', pts: perDay(E(D, 'apprentissage')), unit: 'min', title: "Minutes d'apprentissage" }; break;
    case 'carriere': s = { kind: 'bar', pts: perDay(E(D, 'carriere', 'avancee'), 'value', 'count'), title: 'Avancées' }; break;
    default: return null;
  }

  if (n > 60 && s) {
    const wk: { d: string; v: number | null }[] = [];
    for (let i = 0; i < s.pts.length; i += 7) {
      const chunk = s.pts.slice(i, i + 7).filter((p) => p.v !== null).map((p) => p.v as number);
      const v = chunk.length ? (s.kind === 'line' ? chunk.reduce((a, b) => a + b, 0) / chunk.length : chunk.reduce((a, b) => a + b, 0)) : null;
      wk.push({ d: s.pts[i].d, v });
    }
    s = { ...s, pts: wk, title: s.title + (s.kind === 'bar' ? ' par semaine' : '') };
  } else if (s && s.kind === 'bar') {
    s = { ...s, title: s.title + ' par jour' };
  }
  return s;
}

export interface GoalRow { l: string; v: string; s: string; p: number; w?: boolean }

export function goalRows(D: Data): GoalRow[] {
  const g = D.settings.goals;
  const t = today(D);
  const R: GoalRow[] = [];
  const lp = last(E(D, 'corps', 'poids'));
  const fp = first(E(D, 'corps', 'poids'));
  const tg = num(g.poidsCible);
  if (tg && lp && fp) {
    const tot = (num(fp.value) || 0) - tg;
    const done = (num(fp.value) || 0) - (num(lp.value) || 0);
    R.push({ l: 'Poids', v: `${fmtNum(lp.value)} kg`, s: `objectif ${fmtNum(tg)} kg`, p: tot > 0 ? clamp(done / tot, 0, 1) : 0 });
  }
  const cd = num(g.cigDepart);
  const a7 = avgPerDay(inLast(E(D, 'tabac', 'cigarettes'), 7, t));
  if (cd && a7 !== null) R.push({ l: 'Tabac', v: `${fmtNum(a7)} par jour`, s: `départ ${cd}`, p: clamp(1 - a7 / cd, 0, 1) });
  const se = num(g.seances);
  if (se) {
    const n = inLast(E(D, 'sport'), 7, t).length;
    R.push({ l: 'Sport', v: `${n} séance${n > 1 ? 's' : ''} sur 7 jours`, s: `objectif ${se}`, p: clamp(n / se, 0, 1) });
  }
  const em = num(g.ecranMax);
  const ea = avgPerDay(inLast(E(D, 'ecran'), 7, t));
  if (em && ea !== null) R.push({ l: 'Écran', v: `${fmtMin(ea)} par jour`, s: `max ${fmtMin(em)}`, p: ea > 0 ? clamp(em / ea, 0, 1) : 1, w: ea > em });
  const b = num(g.budget);
  if (b) {
    const dep = monthSpend(D);
    R.push({ l: 'Budget', v: `${fmtEur(dep)} dépensés`, s: `sur ${fmtEur(b)}`, p: clamp(dep / b, 0, 1), w: dep > b });
  }
  const ep = num(g.epargne);
  if (ep) {
    const s = sum(E(D, 'finance', 'epargne').filter((e) => monthOf(e.date) === monthOf(t)), 'amount');
    R.push({ l: 'Épargne', v: `${fmtEur(s)} ce mois`, s: `objectif ${fmtEur(ep)}`, p: clamp(s / ep, 0, 1) });
  }
  return R;
}

export function monthProjection(D: Data) {
  const t = today(D);
  const day = Number(t.slice(8));
  const dim = new Date(Number(t.slice(0, 4)), Number(t.slice(5, 7)), 0).getDate();
  const tot = monthSpend(D);
  return { tot, proj: day ? tot / day * dim : 0, dim, day };
}

export interface DefiTpl {
  t: string;
  n?: number;
  coach: string | null;
  day: (D: Data, d: string, n: number) => boolean | null;
}

export const DEFIS: Record<string, DefiTpl> = {
  tabac: { t: 'Pas plus de {n} cigarettes par jour', n: 5, coach: 'tabac', day: (D, d, n) => (loggedDay(D, d) ? sum(onDay(E(D, 'tabac', 'cigarettes'), d)) <= n : null) },
  zerotabac: { t: 'Zéro cigarette', coach: 'tabac', day: (D, d) => (loggedDay(D, d) ? sum(onDay(E(D, 'tabac', 'cigarettes'), d)) === 0 : null) },
  sport: { t: 'Au moins {n} minutes de sport par jour', n: 20, coach: 'sport', day: (D, d, n) => (loggedDay(D, d) ? sum(onDay(E(D, 'sport'), d)) >= n : null) },
  ecran: { t: "Pas plus de {n} minutes d'écran par jour", n: 150, coach: 'ecran', day: (D, d, n) => { const x = onDay(E(D, 'ecran'), d); return x.length ? sum(x) <= n : null; } },
  sommeil: { t: 'Au moins {n} heures de sommeil', n: 7, coach: 'sommeil', day: (D, d, n) => { const x = onDay(E(D, 'sommeil', 'nuit'), d); return x.length ? (avg(x) || 0) >= n : null; } },
  grignotage: { t: 'Zéro grignotage', coach: 'nutrition', day: (D, d) => (loggedDay(D, d) ? onDay(E(D, 'nutrition', 'grignotage'), d).length === 0 : null) },
  alcool: { t: 'Pas plus de {n} verre(s) par jour', n: 1, coach: 'nutrition', day: (D, d, n) => (loggedDay(D, d) ? sum(onDay(E(D, 'nutrition', 'alcool'), d)) <= n : null) },
  depenses: { t: 'Pas plus de {n} € de dépenses par jour', n: 40, coach: 'finance', day: (D, d, n) => (loggedDay(D, d) ? sum(onDay(E(D, 'finance', 'depense'), d), 'amount') <= n : null) },
  apprentissage: { t: "Au moins {n} minutes d'apprentissage par jour", n: 20, coach: 'apprentissage', day: (D, d, n) => (loggedDay(D, d) ? sum(onDay(E(D, 'apprentissage'), d)) >= n : null) },
  libre: { t: 'Défi libre : je coche chaque jour', coach: null, day: () => null }
};

export const defiTitle = (tpl: string, n: number | null | string) => (DEFIS[tpl]?.t || '').replace('{n}', String(n ?? ''));

export function defiDay(D: Data, c: Challenge, d: string): boolean | null {
  if (c.checks && c.checks[d] !== undefined) return c.checks[d];
  const t = DEFIS[c.tpl];
  return t ? t.day(D, d, c.n ?? t.n ?? 0) : null;
}

export function defiState(D: Data, c: Challenge) {
  const t = today(D);
  const end = addDays(c.start, c.days - 1);
  const elapsed = clamp(daysBetween(c.start, t) + 1, 0, c.days);
  const days = Array.from({ length: c.days }, (_, i) => addDays(c.start, i)).map((d) => ({ d, v: d <= t ? defiDay(D, c, d) : undefined }));
  const ok = days.filter((x) => x.v === true).length;
  const ko = days.filter((x) => x.v === false).length;
  let streak = 0;
  for (let i = elapsed - 1; i >= 0; i--) {
    const v = days[i].v;
    if (v === true) streak++;
    else if (v === null && i === elapsed - 1) continue;
    else break;
  }
  let koRun = 0;
  for (let i = elapsed - 1; i >= 0; i--) {
    const v = days[i].v;
    if (v === false) koRun++;
    else if (v === null && i === elapsed - 1) continue;
    else break;
  }
  return { elapsed, end, days, ok, ko, streak, koRun, finished: t > end, rate: ok + ko ? Math.round(ok / (ok + ko) * 100) : null };
}
