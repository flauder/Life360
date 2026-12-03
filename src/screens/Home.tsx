import { useMemo, useState } from 'react';
import type { CalEvent, Entry, Mail, Report } from '../../shared/types';
import { CO, describe } from '../../shared/coaches';
import { addDays, ago, fmtEur, fmtMin, fmtNum, longDate, num, ymd } from '../../shared/format';
import { DEFIS, E, avgPerDay, defiState, first, inLast, last, monthSpend, onDay, openItems, sum } from '../../shared/stats';
import { activeMode, radar } from '../../shared/radar';
import { A, Btn, ROMAN, SPK, Top, toast } from '../components/ui';
import { store, useData, useKind, useRecord } from '../lib/store';
import { hasApiKey, makeBrief } from '../lib/ai';
import { speak } from '../lib/voice';

const MODE_LABEL = { normal: '', charge: 'Mode chargé', vacances: 'Mode vacances', malade: 'Mode malade' } as const;

export default function Home({ online = true }: { online?: boolean }) {
  const D = useData();
  const t = ymd();
  const s = D.settings;
  const brief = useRecord<Report>(`brief-${t}`);
  const evening = useRecord<Report>(`evening-${t}`);
  const mails = useKind<Mail>('mail');
  const events = useKind<CalEvent>('event');
  const [busy, setBusy] = useState(false);

  const due = openItems(D).filter((e) => e.due && e.due <= addDays(t, 1)).sort((a, b) => (a.due! < b.due! ? -1 : 1));
  const told = D.dictations.some((d) => d.date === t);
  const h = new Date().getHours();
  const manual = D.challenges.filter((c) => {
    const st = defiState(D, c);
    return !st.finished && c.start <= t && c.checks?.[t] === undefined && DEFIS[c.tpl]?.day(D, t, c.n ?? 0) === null;
  });

  // Alertes Life Radar visibles directement sur l'accueil (filtrées par actions et pauses après 3 "ignorer")
  const alerts = useMemo(() => {
    if (!s.notifications) return [];
    return radar(D, mails, events)
      .filter((a) => !store.isAlertHandled(a.key) && (a.essential || !store.isRulePaused(a.rule)))
      .slice(0, Math.max(1, s.radar.maxAlerts || 3));
  }, [D, mails, events, s.notifications, s.radar.maxAlerts]);

  const mode = activeMode(D);
  const aiReady = hasApiKey();

  const regen = async () => {
    setBusy(true);
    try {
      await makeBrief();
      toast('Briefing prêt.');
    } catch (e: any) {
      toast(e.message);
    }
    setBusy(false);
  };

  const done = (e: Entry) => {
    store.put('entry', e.id, { ...e, done: true });
    toast('Noté comme fait.');
  };

  const check = (id: string, v: boolean) => {
    const c = D.challenges.find((x) => x.id === id);
    if (c) store.put('challenge', c.id, { ...c, checks: { ...c.checks, [t]: v } });
  };

  const lp = last(E(D, 'corps', 'poids'));
  const fp = first(E(D, 'corps', 'poids'));
  const cig = E(D, 'tabac', 'cigarettes');
  const ls = last(E(D, 'ecran'));
  const b = num(s.goals.budget);
  const dep = monthSpend(D);

  const tiles = [
    {
      h: 'corps',
      l: 'Poids',
      v: lp ? fmtNum(lp.value) + ' kg' : '—',
      s:
        lp && fp && lp !== fp
          ? `${num(lp.value)! - num(fp.value)! > 0 ? '+' : ''}${fmtNum(num(lp.value)! - num(fp.value)!)} kg depuis le début`
          : s.goals.poidsCible
            ? 'Objectif ' + s.goals.poidsCible + ' kg'
            : 'Dicte ton poids'
    },
    {
      h: 'tabac',
      l: 'Cigarettes',
      v: cig.length ? sum(onDay(cig, t)) + " aujourd'hui" : '—',
      s: s.goals.cigDepart ? s.goals.cigDepart + ' par jour au départ' : 'Moyenne 7 j : ' + fmtNum(avgPerDay(inLast(cig, 7, t)))
    },
    {
      h: 'ecran',
      l: 'Écran',
      v: ls ? fmtMin(num(ls.value)) : '—',
      s: s.goals.ecranMax ? 'Objectif ' + fmtMin(num(s.goals.ecranMax)) : ls ? ago(ls.date) : "Envoie une capture d'écran"
    },
    {
      h: 'finance',
      l: 'Budget du mois',
      v: b ? Math.round((dep / b) * 100) + ' %' : fmtEur(dep),
      s: b ? `${fmtEur(dep)} sur ${fmtEur(b)}` : 'Fixe ton budget dans Réglages'
    }
  ];

  return (
    <>
      <Top left="Life 360" right={<A to="/reglages" className="lbl link">Réglages</A>} />
      <div className="col" style={{ gap: 6 }}>
        <span className="lbl">
          {longDate()}
          {!online ? ' · hors ligne' : ''}
          {mode !== 'normal' ? ` · ${MODE_LABEL[mode]}` : ''}
        </span>
        <h1>Bonjour{s.name ? ' ' + s.name : ''}.</h1>
        <p className="it" style={{ fontSize: 20 }}>{brief?.data?.titre || "Raconte ta journée, je m'occupe du reste."}</p>
      </div>

      {!aiReady && (
        <A to="/reglages#ia" className="card">
          <span className="lbl acc">Activer l'IA (facultatif)</span>
          <p className="soft">Ajoute ta clé API Anthropic dans Réglages pour la dictée vocale intelligente, le Stratège, le briefing et les bilans.</p>
          <span className="btn sm">Configurer ma clé API</span>
        </A>
      )}

      {!store.get('profile') && (
        <A to="/profil" className="card">
          <span className="lbl acc">Ton profil de coaching</span>
          <p className="soft">Cinq minutes de questions pour que le Stratège adapte son ton, ses horaires et sa façon de te relancer.</p>
          <span className="btn">Faire le questionnaire</span>
        </A>
      )}

      <section className="card hl">
        <div className="top flat">
          <span className="lbl acc">Le Stratège</span>
          {brief && (
            <button
              className="btn sm icon"
              aria-label="Écouter le briefing"
              onClick={() =>
                speak(
                  `${brief.data.titre}. ${brief.data.message} ${(brief.data.priorites || []).map((p: any) => p.texte).join('. ')}. ${brief.data.conseil || ''}`
                )
              }
            >
              {SPK}
            </button>
          )}
        </div>
        {brief ? (
          <>
            <p className="soft">{brief.data.message}</p>
            {(brief.data.priorites || []).length > 0 && (
              <div className="list">
                {brief.data.priorites.slice(0, 3).map((p: any, i: number) => (
                  <div className="li" key={i}>
                    <span className="acc roman">{ROMAN[i]}</span>
                    <div className="grow col">
                      <span className="lbl">{[p.quand, CO[p.coach]?.name].filter(Boolean).join(' · ')}</span>
                      <span>{p.texte}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {brief.data.conseil && <p className="it">{brief.data.conseil}</p>}
            <div className="btns">
              <A to="/stratege" className="btn">Lui parler</A>
              <Btn busy={busy} disabled={!aiReady || !online} onClick={regen}>Actualiser</Btn>
            </div>
          </>
        ) : D.entries.length ? (
          <>
            <p className="soft">Ton briefing n'est pas encore prêt. Je peux le préparer maintenant à partir de tes données.</p>
            <div className="btns">
              <Btn kind="pri" busy={busy} disabled={!aiReady || !online} onClick={regen}>Mon briefing du jour</Btn>
              <A to="/stratege" className="btn">Lui parler</A>
            </div>
          </>
        ) : (
          <>
            <p className="soft">
              Je n'ai encore rien à analyser. Ce soir, appuie sur le micro et raconte ta journée en une minute : sport, cigarettes, repas, dépenses, personnes, humeur.
            </p>
            <A to="/dicter" className="btn pri">Faire ma première dictée</A>
          </>
        )}
      </section>

      {alerts.length > 0 && (
        <section className="col" style={{ gap: 10 }}>
          <span className="lbl">Life Radar</span>
          {alerts.map((a) => (
            <div key={a.key} className={`card alert-card${a.essential ? ' essential' : ''}`}>
              <div className="top flat">
                <span className="lbl acc">{a.rule} · {a.title}</span>
              </div>
              <p className="soft small">{a.body}</p>
              <div className="row wrap">
                <A to={a.url} className="btn sm">Voir</A>
                <Btn small onClick={() => { store.recordRadarAction(a.key, a.rule, 'fait'); toast('Alerte traitée.'); }}>Fait</Btn>
                <Btn small onClick={() => { store.recordRadarAction(a.key, a.rule, 'ignorer'); toast('Alerte ignorée.'); }}>Ignorer</Btn>
              </div>
            </div>
          ))}
        </section>
      )}

      {(h >= 17 || manual.length > 0) && (
        <section className="card">
          <span className="lbl acc">{h >= 17 ? 'Rituel du soir' : 'Tes défis du jour'}</span>
          {h >= 17 && (
            evening ? (
              <p className="soft">{evening.data.texte}</p>
            ) : told ? (
              <p className="soft">Journée racontée. Tu peux encore compléter.</p>
            ) : (
              <p className="soft">Tu n'as pas encore raconté ta journée. Une minute suffit.</p>
            )
          )}
          {h >= 17 && <A to="/dicter" className={`btn${told ? '' : ' pri'}`}>{told ? 'Compléter ma journée' : 'Raconter ma journée'}</A>}
          {manual.map((c) => (
            <div className="li" key={c.id}>
              <span className="grow">{c.title}</span>
              <Btn small onClick={() => check(c.id, true)}>Réussi</Btn>
              <Btn small onClick={() => check(c.id, false)}>Raté</Btn>
            </div>
          ))}
        </section>
      )}

      {due.length > 0 && (
        <section className="col">
          <span className="lbl">À ne pas oublier</span>
          <div className="list">
            {due.map((e) => (
              <div className="li" key={e.id}>
                <div className="grow col">
                  <span className="lbl">
                    {CO[e.coach].types[e.type]?.name}
                    {e.due! < t ? ' · en retard' : e.due === t ? " · aujourd'hui" : ' · demain'}
                  </span>
                  <span>{describe(e)}</span>
                </div>
                <Btn small onClick={() => done(e)}>Fait</Btn>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="grid2 tiles">
        {tiles.map((x) => (
          <A key={x.h} to={`/coach/${x.h}`} className="tile">
            <span className="lbl">{x.l}</span>
            <span className="fig">{x.v}</span>
            <span className="small muted">{x.s}</span>
          </A>
        ))}
      </section>
    </>
  );
}
