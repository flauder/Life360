/* Profil de coaching : questionnaire, score et règles de ton pour le Stratège. */
import type { ProfileResult } from './types';
import { num, ymd } from './format';

export const LIK = ['Pas du tout', 'Plutôt non', 'Moyen', 'Plutôt oui', 'Tout à fait'];
export interface QuizQ { k: string; d: string; s?: 1 | -1; o?: string[]; q: string }

export const QUIZ: QuizQ[] = [
  { k: 'p1', d: 'focus', s: 1, q: 'Je me motive surtout en pensant à ce que je vais gagner.' },
  { k: 'p2', d: 'focus', s: 1, q: "Imaginer le résultat idéal me donne de l'énergie." },
  { k: 'p3', d: 'focus', s: -1, q: 'Je me motive surtout en pensant à ce que je risque de perdre.' },
  { k: 'p4', d: 'focus', s: -1, q: "J'avance mieux quand je veux éviter un problème." },
  { k: 'a1', d: 'autonomie', s: 1, q: "Je supporte mal qu'on me dise quoi faire." },
  { k: 'a2', d: 'autonomie', s: 1, q: 'Je préfère choisir entre plusieurs options plutôt que suivre une consigne.' },
  { k: 'a3', d: 'autonomie', s: -1, q: 'Des instructions claires et précises me conviennent très bien.' },
  { k: 'a4', d: 'autonomie', s: 1, q: "Je tiens beaucoup mieux un objectif que j'ai choisi moi-même." },
  { k: 'r1', d: 'ecart', s: 1, q: "Quand je rate une journée, j'ai tendance à lâcher pour le reste de la semaine." },
  { k: 'r2', d: 'ecart', s: 1, q: 'Après un écart, je me juge durement.' },
  { k: 'r3', d: 'ecart', s: -1, q: 'Je reprends facilement après une rechute.' },
  { k: 'r4', d: 'ecart', s: 1, q: 'Un petit échec peut me démotiver complètement.' },
  { k: 's1', d: 'stress', s: 1, q: "Je m'inquiète facilement." },
  { k: 's2', d: 'stress', s: 1, q: 'Sous pression, je perds une partie de mes moyens.' },
  { k: 's3', d: 'stress', s: -1, q: 'Je reste calme dans les périodes très chargées.' },
  { k: 's4', d: 'stress', s: 1, q: 'Une critique peut me travailler longtemps.' },
  { k: 'f1', d: 'franchise', s: 1, q: "J'aime qu'on me dise les choses franchement, même quand ça pique." },
  { k: 'f2', d: 'franchise', s: -1, q: "J'ai besoin d'encouragements pour avancer." },
  { k: 'f3', d: 'franchise', s: 1, q: 'Les félicitations me motivent peu ; les faits, beaucoup.' },
  { k: 'c1', d: 'chrono', o: ['Vers 6 h', 'Vers 7 h 30', 'Vers 9 h', 'Après 10 h'], q: 'Si tu étais libre, tu te lèverais…' },
  { k: 'c2', d: 'chrono', o: ['Le matin', 'En milieu de journée', "En fin d'après-midi", 'Le soir'], q: 'Ton énergie est au maximum…' },
  { k: 'c3', d: 'chrono', o: ['Épuisé', 'Fatigué', 'En forme', 'Très en forme'], q: 'À 22 h, en général, tu es…' }
];

export const STAGES = ['Pas concerné', "Je n'y pense pas pour l'instant", "J'y pense", 'Je me prépare', "J'agis depuis peu", 'Je tiens depuis plus de 6 mois'];
export const STAGE_DOM: [string, string][] = [
  ['tabac', 'Arrêter ou réduire le tabac'],
  ['poids', 'Perdre du poids'],
  ['ecran', "Réduire l'écran"],
  ['sport', 'Faire du sport régulièrement'],
  ['finance', 'Mieux gérer mon budget']
];

export function scoreProfile(a: Record<string, string>): ProfileResult {
  const dims: Record<string, number[]> = {};
  QUIZ.filter((q) => q.s).forEach((q) => {
    const v = num(a[q.k]);
    if (v === null) return;
    (dims[q.d] = dims[q.d] || []).push(q.s! > 0 ? v : 6 - v);
  });
  const pct = (d: string) => (dims[d]?.length ? Math.round((dims[d].reduce((x, y) => x + y, 0) / dims[d].length - 1) / 4 * 100) : 50);
  const ch = ['c1', 'c2', 'c3'].map((k) => num(a[k])).filter((x): x is number => x !== null);
  const chrono = ch.length ? ch.reduce((x, y) => x + y, 0) / ch.length : 2.5;
  const stages: Record<string, number> = {};
  STAGE_DOM.forEach(([k]) => { stages[k] = num(a['st_' + k]) ?? 0; });
  return {
    focus: pct('focus'),
    autonomie: pct('autonomie'),
    ecart: pct('ecart'),
    stress: pct('stress'),
    franchise: pct('franchise'),
    chrono: chrono <= 1.75 ? 'matin' : chrono >= 3.25 ? 'soir' : 'intermediaire',
    stages,
    date: ymd()
  };
}

export function profileRules(r: ProfileResult | null | undefined): string[] {
  if (!r) return [];
  const R: string[] = [];
  R.push(r.focus >= 60 ? "Formule tes messages en gains : ce qu'il obtient, ce qu'il construit." : r.focus <= 40 ? "Formule tes messages en risques évités : ce qu'il protège, ce qu'il ne perd pas." : 'Alterne gains à obtenir et risques à éviter.');
  R.push(r.autonomie >= 60 ? "Ne donne jamais d'ordre : propose deux options et laisse-le choisir." : r.autonomie <= 40 ? 'Donne des consignes claires, précises et datées.' : 'Propose une recommandation claire, avec une alternative.');
  R.push(r.ecart >= 60 ? "Après un écart, dédramatise immédiatement et propose un tout petit pas pour le lendemain ; aucun reproche." : 'Après un écart, fais un constat factuel et relance sans détour.');
  R.push(r.stress >= 60 ? "Quand la charge monte, allège les objectifs et rassure ; n'ajoute pas de pression." : r.stress <= 40 ? 'Tu peux le challenger même dans les périodes chargées.' : 'Surveille les semaines chargées et allège si besoin.');
  R.push(r.franchise >= 60 ? 'Sois direct, factuel, sans enrobage ni félicitations creuses.' : r.franchise <= 40 ? 'Commence par ce qui va bien, puis amène le point à travailler.' : 'Reste direct mais reconnais les progrès réels.');
  R.push(r.chrono === 'matin' ? 'Place le sport et les décisions importantes le matin.' : r.chrono === 'soir' ? "Place le sport et les tâches exigeantes en fin de journée ; pas d'effort intense tôt le matin." : "Place les efforts exigeants en fin de matinée ou en début d'après-midi.");
  const ST: Record<number, string> = {
    1: 'ne pousse aucune action, informe et pose des questions',
    2: 'aide-le à peser le pour et le contre',
    3: 'construis un plan concret avec une date de départ',
    4: 'soutien rapproché et prévention des rechutes',
    5: 'consolide et valorise la durée'
  };
  STAGE_DOM.forEach(([k, l]) => {
    const s = r.stages[k];
    if (s) R.push(`${l} : ${ST[s]}.`);
  });
  return R;
}

export const DIM_TXT: Record<string, [string, (v: number) => string]> = {
  focus: ['Ce qui te motive', (v) => (v >= 60 ? 'Les gains à obtenir' : v <= 40 ? 'Les risques à éviter' : 'Les deux, selon les moments')],
  autonomie: ["Besoin d'autonomie", (v) => (v >= 60 ? 'Élevé : le coach te propose des options' : v <= 40 ? 'Faible : le coach te donne des consignes claires' : 'Moyen : une recommandation et une alternative')],
  ecart: ['Réaction après un écart', (v) => (v >= 60 ? 'Sensible : le coach intervient vite, sans reproche' : 'Solide : constat factuel et reprise')],
  stress: ['Sensibilité au stress', (v) => (v >= 60 ? 'Élevée : le coach allège quand ça chauffe' : v <= 40 ? 'Faible : le coach peut te challenger' : 'Moyenne')],
  franchise: ['Style de retour', (v) => (v >= 60 ? 'Franc et factuel' : v <= 40 ? "Encourageant d'abord" : 'Direct mais bienveillant')]
};
