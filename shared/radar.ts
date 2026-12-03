/* Life Radar : règles d'alerte déterministes, sans IA (fiables et gratuites).
   Corrigé par rapport à la V3.1 :
   - R-05 vérifie TOUS les anniversaires proches (pas seulement le premier).
   - R-08 borne les événements sur la plage 9 h–19 h et fusionne les chevauchements. */
import type { CalEvent, Data, Mail } from './types';
import { addDays, daysBetween, fmtEur, num, ymd } from './format';
import { E, avg, avgPerDay, defiState, inLast, lastContacts, monthProjection, onDay, openItems, sum, upcomingBirthdays } from './stats';

export interface Alert {
  rule: string;
  key: string;
  title: string;
  body: string;
  url: string;
  essential?: boolean;
}

export function activeMode(D: Data) {
  const s = D.settings;
  const t = D.today || ymd();
  if (s.mode !== 'normal' && s.modeUntil && s.modeUntil < t) return 'normal';
  return s.mode;
}

/** Fusionne des intervalles [debut, fin] en heures et retourne leur durée totale sans double comptage. */
function mergedHours(intervals: [number, number][]): number {
  if (!intervals.length) return 0;
  const sorted = intervals
    .map(([a, b]): [number, number] => [Math.max(9, a), Math.min(19, b)])
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);
  if (!sorted.length) return 0;
  let total = 0;
  let [curA, curB] = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    const [a, b] = sorted[i];
    if (a <= curB) curB = Math.max(curB, b);
    else {
      total += curB - curA;
      curA = a;
      curB = b;
    }
  }
  return total + (curB - curA);
}

function eventDayHours(e: CalEvent, day: string): [number, number] | null {
  if (e.allDay) return null;
  const start = new Date(e.start);
  const end = new Date(e.end);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) return null;
  const dayStart = new Date(`${day}T00:00:00`);
  const dayEnd = new Date(`${day}T23:59:59.999`);
  if (end <= dayStart || start >= dayEnd) return null;
  const a = start <= dayStart ? 0 : start.getHours() + start.getMinutes() / 60;
  const b = end >= dayEnd ? 24 : end.getHours() + end.getMinutes() / 60;
  return [a, b];
}

export function radar(D: Data, mails: Mail[] = [], events: CalEvent[] = []): Alert[] {
  const t = D.today || ymd();
  const R = D.settings.radar;
  const A: Alert[] = [];
  const mode = activeMode(D);
  const pause = mode === 'vacances' || mode === 'malade';

  // R-01 Sport en sommeil
  const sp = E(D, 'sport');
  const lastSport = sp.map((e) => e.date).sort().at(-1);
  if (!pause && mode !== 'charge' && sp.length && lastSport && daysBetween(lastSport, t) >= R.sportDays) {
    A.push({
      rule: 'R-01',
      key: `R-01:${lastSport}`,
      title: 'On reprend en douceur ?',
      body: `Aucune séance depuis ${daysBetween(lastSport, t)} jours. Vingt minutes de marche rapide suffisent pour relancer la machine.`,
      url: '/coach/sport'
    });
  }

  // R-02 Budget sous tension
  const b = num(D.settings.goals.budget);
  const day = Number(t.slice(8));
  if (b && day < R.budgetBeforeDay) {
    const { tot, proj } = monthProjection(D);
    if (tot / b * 100 >= R.budgetPct) {
      A.push({
        rule: 'R-02',
        key: `R-02:${t.slice(0, 7)}`,
        title: 'Budget sous tension',
        body: `${Math.round(tot / b * 100)} % du budget consommé le ${day}. Projection : ${fmtEur(proj)} en fin de mois.`,
        url: '/coach/finance'
      });
    }
  }

  // R-03 Promesse à échéance demain
  openItems(D)
    .filter((e) => e.type === 'promesse' && e.due === addDays(t, 1))
    .forEach((e) => {
      A.push({
        rule: 'R-03',
        key: `R-03:${e.id}`,
        title: 'Promesse pour demain',
        body: `« ${e.label} »${e.person ? ' à ' + e.person : ''}. Pense à bloquer 30 minutes.`,
        url: '/coach/secretaire',
        essential: true
      });
    });

  // R-04 Mail important sans réponse (si des mails existent dans l'historique importé)
  mails
    .filter((m) => (m.category === 'urgent' || m.category === 'repondre') && m.status === 'a-traiter' && daysBetween(m.date.slice(0, 10), t) >= R.mailDays)
    .slice(0, 2)
    .forEach((m) => {
      A.push({
        rule: 'R-04',
        key: `R-04:${m.id}`,
        title: 'Mail en attente',
        body: `${m.from} attend une réponse depuis ${daysBetween(m.date.slice(0, 10), t)} jours : « ${m.subject} ».`,
        url: '/coach/secretaire'
      });
    });

  // R-05 Anniversaires à J-3 et le jour J (tous les anniversaires concernés)
  for (const nb of upcomingBirthdays(D)) {
    const n = daysBetween(t, nb.d);
    if (n === 3 || n === 0) {
      A.push({
        rule: 'R-05',
        key: `R-05:${nb.name}:${nb.d}:${n}`,
        title: n === 0 ? `Anniversaire de ${nb.name}` : `Anniversaire de ${nb.name} dans 3 jours`,
        body: n === 0 ? "C'est aujourd'hui. Un appel fera plaisir." : 'Une idée de cadeau ou un message à préparer ?',
        url: '/coach/relations',
        essential: true
      });
    }
  }

  // R-06 Lien qui s'éloigne (cercle proche)
  if (!pause) {
    const lc = lastContacts(D);
    D.settings.circle.forEach((p) => {
      const c = lc.find((x) => x.name.toLowerCase() === p.name.toLowerCase());
      const lim = p.days || R.contactDays;
      if (c && daysBetween(c.date, t) >= lim) {
        A.push({
          rule: 'R-06',
          key: `R-06:${p.name}:${c.date}`,
          title: `Des nouvelles de ${p.name} ?`,
          body: `Dernier échange il y a ${daysBetween(c.date, t)} jours.`,
          url: '/coach/relations'
        });
      }
    });
  }

  // R-07 Sommeil insuffisant : trois dernières nuits sous le seuil
  const nights = inLast(E(D, 'sommeil', 'nuit'), 3, t);
  if (nights.length >= 3 && nights.every((e) => (num(e.value) ?? 24) < R.sleepHours)) {
    A.push({
      rule: 'R-07',
      key: `R-07:${t}`,
      title: 'Trois nuits courtes',
      body: `Moyenne de ${Math.round((avg(nights) || 0) * 10) / 10} h. On allège demain : marche plutôt que séance intense.`,
      url: '/coach/sommeil'
    });
  }

  // R-08 Semaine surchargée : > 80 % des créneaux 9 h–19 h occupés sur les 5 prochains jours ouvrés
  if (events.length) {
    let busy = 0;
    let slots = 0;
    for (let i = 0; i < 9 && slots < 50; i++) {
      const d = addDays(t, i);
      const wd = new Date(d + 'T12:00:00').getDay();
      if (wd === 0 || wd === 6) continue;
      slots += 10;
      const ivs = events.map((e) => eventDayHours(e, d)).filter((x): x is [number, number] => x !== null);
      busy += mergedHours(ivs);
    }
    if (slots && busy / slots >= 0.8) {
      A.push({
        rule: 'R-08',
        key: `R-08:${t}`,
        title: 'Semaine très chargée',
        body: `${Math.round(busy / slots * 100)} % de tes créneaux 9 h–19 h sont pris. Je te propose d'alléger les objectifs.`,
        url: '/'
      });
    }
  }

  // R-09 Rechute tabac : 50 % au-dessus de la moyenne des 7 jours précédents
  const cig = E(D, 'tabac', 'cigarettes');
  const todayCig = sum(onDay(cig, t));
  const ref = avgPerDay(inLast(cig, 7, addDays(t, -1)));
  if (ref !== null && ref > 0 && todayCig >= ref * 1.5 && todayCig >= 3) {
    A.push({
      rule: 'R-09',
      key: `R-09:${t}`,
      title: 'Journée difficile côté tabac',
      body: `${todayCig} cigarettes aujourd'hui contre ${Math.round(ref * 10) / 10} en moyenne. Demain est un autre jour : un seul petit pas suffit.`,
      url: '/coach/tabac'
    });
  }

  // R-10 Défi en danger / R-11 Réussite
  D.challenges.forEach((c) => {
    const s = defiState(D, c);
    if (!s.finished && !pause && s.koRun >= 2) {
      A.push({
        rule: 'R-10',
        key: `R-10:${c.id}:${t}`,
        title: 'Défi en danger',
        body: `« ${c.title} » : deux jours ratés d'affilée. On ajuste la difficulté ?`,
        url: '/objectifs'
      });
    }
    if (s.streak === 30) {
      A.push({
        rule: 'R-11',
        key: `R-11:${c.id}:30`,
        title: '30 jours tenus',
        body: `« ${c.title} » : trente jours d'affilée. Bravo. On fixe l'objectif suivant ?`,
        url: '/objectifs'
      });
    }
  });

  return A;
}
