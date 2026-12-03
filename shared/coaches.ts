/* Les douze coachs : types de saisie, champs, description lisible. */
import type { Entry } from './types';
import { fmtDate, fmtEur, fmtMin, fmtNum, num } from './format';

export type FieldKey =
  | 'label' | 'value' | 'amount' | 'category' | 'person' | 'trigger'
  | 'intensity' | 'mood' | 'time' | 'due' | 'pages' | 'social' | 'resisted';

export interface FieldDef {
  l: string;
  t: 'text' | 'number' | 'select' | 'time' | 'date' | 'checkbox';
  o?: string[];
}

export const CATEGORIES = ['Courses', 'Loisirs', 'Restaurants', 'Transport', 'Maison', 'Santé', 'Abonnements', 'Enfants', 'Autre'];
export const TRIGGERS = ['café', 'repas', 'stress', 'ennui', 'alcool', 'social', 'voiture', 'autre'];

export const F: Record<FieldKey, FieldDef> = {
  label: { l: 'Libellé', t: 'text' },
  value: { l: 'Valeur', t: 'number' },
  amount: { l: 'Montant (€)', t: 'number' },
  category: { l: 'Catégorie', t: 'select', o: CATEGORIES },
  person: { l: 'Personne', t: 'text' },
  trigger: { l: 'Déclencheur', t: 'select', o: ['', ...TRIGGERS] },
  intensity: { l: 'Intensité (1 à 5)', t: 'number' },
  mood: { l: 'Humeur (1 à 5)', t: 'number' },
  time: { l: 'Heure', t: 'time' },
  due: { l: 'Échéance', t: 'date' },
  pages: { l: 'Pages', t: 'number' },
  social: { l: 'Dont réseaux sociaux (min)', t: 'number' },
  resisted: { l: 'Envie tenue', t: 'checkbox' }
};

export interface TypeDef {
  name: string;
  f: FieldKey[];
  vl?: string;
  tl?: string;
  il?: string;
}

export interface CoachDef {
  id: string;
  n: string;
  name: string;
  types: Record<string, TypeDef>;
}

export const COACHES: CoachDef[] = [
  { id: 'sport', n: '01', name: 'Sport', types: { seance: { name: 'Séance', f: ['label', 'value'], vl: 'Durée (min)' } } },
  { id: 'tabac', n: '02', name: 'Tabac', types: { cigarettes: { name: 'Cigarettes', f: ['value', 'trigger'], vl: 'Nombre' }, envie: { name: 'Envie', f: ['intensity', 'trigger', 'resisted'] } } },
  { id: 'corps', n: '03', name: 'Corps', types: { poids: { name: 'Poids', f: ['value'], vl: 'Poids (kg)' }, taille: { name: 'Tour de taille', f: ['value'], vl: 'Tour de taille (cm)' }, grasse: { name: 'Masse grasse', f: ['value'], vl: 'Masse grasse (%)' }, muscle: { name: 'Masse musculaire', f: ['value'], vl: 'Masse musculaire (kg)' } } },
  { id: 'nutrition', n: '04', name: 'Nutrition', types: { repas: { name: 'Repas', f: ['label', 'time', 'value'], vl: 'Calories estimées' }, grignotage: { name: 'Grignotage', f: ['label'] }, alcool: { name: 'Alcool', f: ['value', 'label'], vl: 'Verres' } } },
  { id: 'sommeil', n: '05', name: 'Sommeil et énergie', types: { nuit: { name: 'Nuit', f: ['value', 'time', 'intensity'], vl: 'Durée (heures)', tl: 'Heure de coucher', il: 'Fatigue ressentie (1 à 5)' } } },
  { id: 'ecran', n: '06', name: 'Écran', types: { ecran: { name: "Temps d'écran", f: ['value', 'social'], vl: 'Total (min)' } } },
  { id: 'finance', n: '07', name: 'Finance', types: { depense: { name: 'Dépense', f: ['amount', 'category', 'label'] }, epargne: { name: 'Épargne', f: ['amount', 'label'] }, revenu: { name: 'Revenu', f: ['amount', 'label'] } } },
  { id: 'secretaire', n: '08', name: 'Secrétaire', types: { rdv: { name: 'Rendez-vous', f: ['label', 'due', 'time'] }, promesse: { name: 'Promesse', f: ['label', 'person', 'due'] }, tache: { name: 'Tâche', f: ['label', 'due'] } } },
  { id: 'relations', n: '09', name: 'Relations', types: { moment: { name: 'Moment partagé', f: ['person', 'label'] }, anniversaire: { name: 'Anniversaire', f: ['person', 'due'] } } },
  { id: 'mental', n: '10', name: 'Mental', types: { humeur: { name: 'Humeur', f: ['mood', 'label'] }, bien: { name: "M'a fait du bien", f: ['label'] }, pesant: { name: "M'a pesé", f: ['label'] }, stress: { name: 'Stress', f: ['intensity'], il: 'Stress (1 à 5)' } } },
  { id: 'apprentissage', n: '11', name: 'Apprentissage', types: { session: { name: 'Session', f: ['label', 'value', 'pages'], vl: 'Durée (min)' } } },
  { id: 'carriere', n: '12', name: 'Carrière et projets', types: { avancee: { name: 'Avancée', f: ['label'] }, opportunite: { name: 'Opportunité', f: ['label'] }, decision: { name: 'Décision à prendre', f: ['label'] }, etape: { name: 'Étape de projet', f: ['label', 'due'] } } }
];

export const COACH_IDS = COACHES.map((c) => c.id) as [string, ...string[]];
export const CO: Record<string, CoachDef> = Object.fromEntries(COACHES.map((c) => [c.id, c]));
export const OPENABLE = ['rdv', 'promesse', 'tache', 'opportunite', 'decision', 'etape'];
export const isValidType = (coach: string, type: string) => !!CO[coach] && !!CO[coach].types[type];

/** Phrase lisible pour une saisie. */
export function describe(e: Entry): string {
  const v = num(e.value);
  const tr = e.trigger ? ` · ${e.trigger}` : '';
  const est = e.estimate ? ' (estimation)' : '';
  switch (e.type) {
    case 'seance': return `${e.label || 'Séance'}${v !== null ? ' · ' + fmtMin(v) : ''}`;
    case 'cigarettes': return `${v ?? '?'} cigarette${(v ?? 0) > 1 ? 's' : ''}${tr}`;
    case 'envie': return `Envie${e.intensity ? ' ' + e.intensity + '/5' : ''} · ${e.resisted ? 'tenue' : 'cédé'}${tr}`;
    case 'poids': return `${fmtNum(v)} kg`;
    case 'taille': return `Tour de taille ${fmtNum(v, 0)} cm`;
    case 'grasse': return `Masse grasse ${fmtNum(v)} %`;
    case 'muscle': return `Masse musculaire ${fmtNum(v)} kg`;
    case 'repas': return `${e.label || 'Repas'}${e.time ? ' · ' + e.time : ''}${v !== null ? ' · ' + fmtNum(v, 0) + ' kcal' + est : ''}`;
    case 'grignotage': return `Grignotage${e.label ? ' · ' + e.label : ''}`;
    case 'alcool': return `${v ?? '?'} verre${(v ?? 0) > 1 ? 's' : ''}${e.label ? ' · ' + e.label : ''}`;
    case 'nuit': return `${v !== null ? fmtMin(v * 60) : 'Nuit'}${e.time ? ' · coucher ' + e.time : ''}${e.intensity ? ' · fatigue ' + e.intensity + '/5' : ''}`;
    case 'ecran': return `${fmtMin(v)} d'écran${num(e.social) !== null ? ' · réseaux ' + fmtMin(num(e.social)) : ''}`;
    case 'depense': return `${fmtEur(num(e.amount))}${e.category ? ' · ' + e.category : ''}${e.label ? ' · ' + e.label : ''}`;
    case 'epargne': return `Épargne ${fmtEur(num(e.amount))}${e.label ? ' · ' + e.label : ''}`;
    case 'revenu': return `Revenu ${fmtEur(num(e.amount))}${e.label ? ' · ' + e.label : ''}`;
    case 'rdv': return `${e.label || 'Rendez-vous'}${e.due ? ' · ' + fmtDate(e.due) : ''}${e.time ? ' ' + e.time : ''}`;
    case 'promesse': return `« ${e.label || ''} »${e.person ? ' · ' + e.person : ''}${e.due ? ' · avant le ' + fmtDate(e.due) : ''}`;
    case 'tache': case 'etape': return `${e.label || 'Tâche'}${e.due ? ' · ' + fmtDate(e.due) : ''}`;
    case 'moment': return `${e.person || 'Moment'}${e.label ? ' · ' + e.label : ''}`;
    case 'anniversaire': return `Anniversaire de ${e.person || '?'}${e.due ? ' · ' + fmtDate(e.due) : ''}`;
    case 'humeur': return `Humeur ${e.mood ?? '?'}/5${e.label ? ' · ' + e.label : ''}`;
    case 'bien': return `Bien : ${e.label || ''}`;
    case 'pesant': return `Pesant : ${e.label || ''}`;
    case 'stress': return `Stress ${e.intensity ?? '?'}/5`;
    case 'session': return `${e.label || 'Session'}${v !== null ? ' · ' + fmtMin(v) : ''}${num(e.pages) ? ' · ' + e.pages + ' p.' : ''}`;
    default: return e.label || e.type;
  }
}
