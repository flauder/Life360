/* Tests des calculs partagés : formats, indicateurs, défis, radar (y compris R-05 et R-08 corrigés), schémas IA, profil. */
import { describe, expect, it } from 'vitest';
import type { CalEvent, Data, Entry } from '../shared/types';
import { DEFAULT_SETTINGS } from '../shared/types';
import { addDays, num } from '../shared/format';
import { defiState, goalRows, monthProjection, savedCig, series, stats, trend } from '../shared/stats';
import { radar } from '../shared/radar';
import { BriefSchema, ParseResultSchema, cleanItems, extractJSON } from '../shared/schemas';
import { profileRules, scoreProfile } from '../shared/profile';

const T = '2026-12-15';
let n = 0;
const e = (p: Partial<Entry>): Entry => ({ id: 'e' + n++, ts: n, coach: 'sport', type: 'seance', date: T, ...p });
const data = (entries: Entry[], extra: Partial<Data> = {}): Data => ({
  entries,
  dictations: [],
  challenges: [],
  settings: {
    ...DEFAULT_SETTINGS,
    goals: { ...DEFAULT_SETTINGS.goals, cigDepart: '14', prixPaquet: '12', budget: '2000', poidsCible: '100', seances: '3' }
  },
  photoCount: 0,
  today: T,
  ...extra
});

describe('format', () => {
  it('lit les nombres dictés avec virgule ou espaces', () => {
    expect(num('3,5')).toBe(3.5);
    expect(num(' 1 200 ')).toBe(1200);
    expect(num('')).toBeNull();
    expect(num('abc')).toBeNull();
  });
});

describe('indicateurs', () => {
  it('tabac : économies calculées sur les jours saisis seulement', () => {
    const D = data([
      e({ coach: 'tabac', type: 'cigarettes', value: 4, date: T }),
      e({ coach: 'tabac', type: 'cigarettes', value: 2, date: T }),
      e({ coach: 'tabac', type: 'cigarettes', value: 10, date: addDays(T, -1) })
    ]);
    expect(savedCig(D)).toBeCloseTo(7.2);
    expect(stats(D, 'tabac')[0].v).toBe('6 cig.');
  });

  it('poids : évolution depuis la première pesée et progression vers la cible', () => {
    const D = data([
      e({ coach: 'corps', type: 'poids', value: 126, date: addDays(T, -30) }),
      e({ coach: 'corps', type: 'poids', value: 118.4, date: T })
    ]);
    expect(stats(D, 'corps')[1].v).toBe('-7,6 kg');
    const g = goalRows(D).find((r) => r.l === 'Poids')!;
    expect(g.p).toBeCloseTo(7.6 / 26);
  });

  it('finance : projection de fin de mois au prorata des jours écoulés', () => {
    const D = data([e({ coach: 'finance', type: 'depense', amount: 750, date: T })]);
    const p = monthProjection(D);
    expect(p.dim).toBe(31);
    expect(p.proj).toBeCloseTo((750 / 15) * 31);
  });

  it('tendance : moins de cigarettes que la semaine précédente = en progrès', () => {
    const es: Entry[] = [];
    for (let i = 0; i < 14; i++) es.push(e({ coach: 'tabac', type: 'cigarettes', value: i < 7 ? 5 : 10, date: addDays(T, -i) }));
    expect(trend(data(es), 'tabac').txt).toBe('En progrès');
  });

  it('séries longues regroupées par semaine', () => {
    const s = series(data([e({ value: 30 })]), 'sport', 365)!;
    expect(s.pts.length).toBe(53);
    expect(s.title).toContain('par semaine');
  });
});

describe('défis', () => {
  it('calcul automatique, coche manuelle prioritaire, série en cours', () => {
    const es = [0, 1, 2].map((i) => e({ coach: 'tabac', type: 'cigarettes', value: i === 1 ? 9 : 3, date: addDays(T, -i) }));
    const c = { id: 'c', tpl: 'tabac', n: 5, title: 'x', days: 30, start: addDays(T, -2), checks: { [addDays(T, -1)]: true }, created: 0 };
    const s = defiState(data(es), c);
    expect(s.ok).toBe(3);
    expect(s.ko).toBe(0);
    expect(s.streak).toBe(3);
    expect(s.elapsed).toBe(3);
  });
});

describe('radar', () => {
  it('sport en sommeil après 8 jours, suspendu en mode vacances', () => {
    const D = data([e({ date: addDays(T, -9) })]);
    expect(radar(D).map((a) => a.rule)).toContain('R-01');
    const V = { ...D, settings: { ...D.settings, mode: 'vacances' as const, modeUntil: addDays(T, 5) } };
    expect(radar(V).map((a) => a.rule)).not.toContain('R-01');
  });

  it('promesse pour demain toujours signalée, même en vacances', () => {
    const D = data([e({ coach: 'secretaire', type: 'promesse', label: 'devis', due: addDays(T, 1) })]);
    const V = { ...D, settings: { ...D.settings, mode: 'vacances' as const, modeUntil: '' } };
    expect(radar(V).find((a) => a.rule === 'R-03')?.essential).toBe(true);
  });

  it('R-05 : détecte TOUS les anniversaires à J0 et J+3, pas seulement le premier', () => {
    const D = data([
      e({ coach: 'relations', type: 'anniversaire', person: 'Alice', due: '1990-12-15' }),
      e({ coach: 'relations', type: 'anniversaire', person: 'Bob', due: '1988-12-18' })
    ]);
    const r05 = radar(D).filter((a) => a.rule === 'R-05');
    expect(r05.length).toBe(2);
    expect(r05.map((a) => a.title).join(' ')).toContain('Alice');
    expect(r05.map((a) => a.title).join(' ')).toContain('Bob');
  });

  it('R-08 : borne les événements à 9h-19h et fusionne les chevauchements sans double comptage', () => {
    // 5 jours ouvrés à partir de T (mardi 15 -> mer 16, jeu 17, ven 18, lun 21)
    const workdays = ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-21'];
    // Deux réunions chevauchantes de 2h (10h-12h) + dîner hors plage (20h-23h) -> seulement 2h/10h par jour = 20%
    const evs: CalEvent[] = workdays.flatMap((d, i) => [
      { id: `a${i}`, title: 'Réu 1', start: `${d}T10:00:00`, end: `${d}T12:00:00`, allDay: false },
      { id: `b${i}`, title: 'Réu 2', start: `${d}T10:00:00`, end: `${d}T12:00:00`, allDay: false },
      { id: `c${i}`, title: 'Dîner', start: `${d}T20:00:00`, end: `${d}T23:00:00`, allDay: false }
    ]);
    expect(radar(data([]), [], evs).map((a) => a.rule)).not.toContain('R-08');

    // Journées vraiment pleines 09:00-18:00 (9h/10h = 90%) -> R-08 déclenchée
    const busyEvs: CalEvent[] = workdays.map((d, i) => ({
      id: `full${i}`, title: 'Sprint', start: `${d}T09:00:00`, end: `${d}T18:00:00`, allDay: false
    }));
    expect(radar(data([]), [], busyEvs).map((a) => a.rule)).toContain('R-08');
  });

  it('trois nuits courtes déclenchent R-07', () => {
    const D = data([0, 1, 2].map((i) => e({ coach: 'sommeil', type: 'nuit', value: 5.5, date: addDays(T, -i) })));
    expect(radar(D).map((a) => a.rule)).toContain('R-07');
  });
});

describe('validation des réponses IA', () => {
  it("extrait le JSON d'un bloc de code et tolère le texte autour", () => {
    expect(extractJSON('Voici :\n```json\n{"a":1}\n```\nBonne journée')).toEqual({ a: 1 });
    expect(() => extractJSON('pas de json')).toThrow();
  });

  it('écarte un élément invalide sans perdre les autres, convertit les nombres', () => {
    const items = cleanItems([
      { coach: 'sport', type: 'seance', value: '40', label: 'Natation', date: T },
      { coach: 'sport', type: 'inexistant' },
      { coach: 'finance', type: 'depense', amount: '18,5', category: 'Restaurants', person: '' },
      { coach: 'tabac', type: 'cigarettes', value: 3, trigger: 'n importe quoi', intensity: 9 }
    ]);
    expect(items.length).toBe(3);
    expect(items[0].value).toBe(40);
    expect(items[1].amount).toBe(18.5);
    expect(items[1].person).toBeUndefined();
    expect(items[2].trigger).toBeUndefined();
  });

  it('briefing : coach inconnu ramené à secretaire, trop de priorités refusées', () => {
    const ok = BriefSchema.safeParse({ titre: 'x', message: 'y', priorites: [{ coach: 'inconnu', texte: 'z' }] });
    expect(ok.success && ok.data.priorites[0].coach).toBe('secretaire');
    expect(BriefSchema.safeParse({ titre: 'x', message: 'y', priorites: [1, 2, 3, 4].map(() => ({ coach: 'sport', texte: 'z' })) }).success).toBe(false);
  });

  it('intention par défaut : récit', () => {
    expect(ParseResultSchema.parse({ items: [] }).intent).toBe('recit');
  });
});

describe('profil', () => {
  it('score et règles de ton', () => {
    const r = scoreProfile({ a1: '5', a2: '5', a3: '1', a4: '5', r1: '5', r2: '5', r3: '1', r4: '5', c1: '4', c2: '4', c3: '4', st_tabac: '4' });
    expect(r.autonomie).toBe(100);
    expect(r.chrono).toBe('soir');
    const rules = profileRules(r).join(' ');
    expect(rules).toContain('propose deux options');
    expect(rules).toContain('aucun reproche');
    expect(rules).toContain('prévention des rechutes');
  });
});
