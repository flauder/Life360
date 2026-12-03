import { useState } from 'react';
import type { Challenge, Decision } from '../../shared/types';
import { CO, describe } from '../../shared/coaches';
import { fmtDate, num, uid, ymd } from '../../shared/format';
import { DEFIS, defiState, defiTitle, goalRows, openItems } from '../../shared/stats';
import { A, Bar, Btn, Empty, Top, toast } from '../components/ui';
import { store, useData, useKind } from '../lib/store';

export default function Objectifs() {
  const D = useData();
  const t = ymd();
  const decisions = useKind<Decision>('decision');
  const [form, setForm] = useState(false);
  const rows = goalRows(D);
  const active = D.challenges.filter((c) => !defiState(D, c).finished);
  const done = D.challenges.filter((c) => defiState(D, c).finished);
  const engagements = openItems(D).filter((e) => e.due).sort((a, b) => (a.due! < b.due! ? -1 : 1));

  return (
    <>
      <Top left="Objectifs" right={<A to="/reglages" className="lbl link">Réglages</A>} />
      <div className="col" style={{ gap: 6 }}>
        <h1>Ce que tu construis.</h1>
        <p className="soft">Objectifs de fond, défis du moment, engagements et décisions.</p>
      </div>

      <section className="card">
        <span className="lbl">Tes objectifs</span>
        {rows.length ? (
          rows.map((r) => (
            <div className="col" key={r.l} style={{ gap: 6 }}>
              <div className="top flat"><span>{r.l}</span><span className="small muted">{r.s}</span></div>
              <div className="fig" style={{ fontSize: 20 }}>{r.v}</div>
              <Bar p={r.p} warn={r.w} />
            </div>
          ))
        ) : (
          <p className="small muted">Renseigne tes objectifs dans Réglages (poids cible, cigarettes au départ, séances, écran, budget, épargne).</p>
        )}
        <A to="/reglages#objectifs" className="btn sm">Modifier mes objectifs</A>
      </section>

      <div className="top flat">
        <span className="lbl">Défis en cours</span>
        <Btn small onClick={() => setForm(!form)}>{form ? 'Fermer' : 'Nouveau défi'}</Btn>
      </div>
      {form && <NewDefi onDone={() => setForm(false)} />}
      {active.length ? active.map((c) => <DefiCard key={c.id} c={c} />) : (
        <Empty>Aucun défi en cours. Un défi de 30 jours sur une seule habitude est souvent le meilleur point de départ.</Empty>
      )}

      <section className="card">
        <span className="lbl acc">Engagements datés</span>
        {engagements.length ? (
          <div className="list">
            {engagements.slice(0, 20).map((e) => (
              <div className="li" key={e.id}>
                <div className="grow col">
                  <span className="lbl" style={{ color: e.due! < t ? 'var(--warn)' : undefined }}>
                    {fmtDate(e.due)} · {CO[e.coach]?.types[e.type]?.name}
                  </span>
                  <span>{describe(e)}</span>
                </div>
                <Btn small onClick={() => { store.put('entry', e.id, { ...e, done: true }); toast('Noté comme fait.'); }}>Fait</Btn>
              </div>
            ))}
          </div>
        ) : (
          <p className="small muted">Aucun engagement daté en cours.</p>
        )}
      </section>

      <section className="card">
        <span className="lbl acc">Décisions suivies</span>
        {decisions.length ? (
          <div className="list">
            {decisions.slice().sort((a, b) => (a.review < b.review ? -1 : 1)).map((d) => <DecisionRow key={d.id} d={d} />)}
          </div>
        ) : (
          <p className="small muted">Quand tu prends une décision en parlant au Stratège, il te propose de l'enregistrer avec une date de revue.</p>
        )}
      </section>

      {done.length > 0 && (
        <>
          <span className="lbl">Défis terminés</span>
          {done.map((c) => <DefiCard key={c.id} c={c} />)}
        </>
      )}
    </>
  );
}

function DefiCard({ c }: { c: Challenge }) {
  const D = useData();
  const s = defiState(D, c);
  const t = ymd();
  const [confirm, setConfirm] = useState(false);
  const today = c.start <= t && !s.finished;
  const check = (v: boolean) => {
    store.put('challenge', c.id, { ...c, checks: { ...c.checks, [t]: v } });
    toast(v ? 'Bravo, journée réussie.' : 'Noté. Demain est un autre jour.');
  };

  return (
    <section className="card">
      <div className="top flat">
        <span className="lbl acc">{s.finished ? 'Terminé' : `Jour ${s.elapsed} sur ${c.days}`}</span>
        <span className="small muted">{s.rate === null ? '' : `${s.rate} % réussis`}</span>
      </div>
      <h2>{c.title}</h2>
      <div
        className="dots"
        style={{ gridTemplateColumns: `repeat(${Math.min(c.days, 15)}, minmax(0, 1fr))` }}
        role="img"
        aria-label={`${s.ok} jours réussis, ${s.ko} ratés`}
      >
        {s.days.map((x) => <i key={x.d} className={x.v === true ? 'ok' : x.v === false ? 'ko' : x.v === null ? 'na' : ''} />)}
      </div>
      <div className="row" style={{ gap: 16 }}>
        <span className="small"><b>{s.ok}</b> réussis</span>
        <span className="small"><b>{s.ko}</b> ratés</span>
        <span className="small"><b>{s.streak}</b> de suite</span>
      </div>
      {today && (
        <div className="btns">
          <Btn small onClick={() => check(true)}>Aujourd'hui : réussi</Btn>
          <Btn small onClick={() => check(false)}>Raté</Btn>
        </div>
      )}
      {today && DEFIS[c.tpl]?.coach && <p className="small muted">Calculé automatiquement à partir de tes dictées ; tu peux corriger.</p>}
      <Btn small onClick={() => { if (!confirm) { setConfirm(true); return; } store.del(c.id); }}>
        {confirm ? 'Confirmer la suppression' : 'Supprimer'}
      </Btn>
    </section>
  );
}

function NewDefi({ onDone }: { onDone: () => void }) {
  const [tpl, setTpl] = useState('tabac');
  const [n, setN] = useState(String(DEFIS.tabac.n));
  const [title, setTitle] = useState(defiTitle('tabac', DEFIS.tabac.n!));
  const [days, setDays] = useState(30);
  const [start, setStart] = useState(ymd());
  const hasN = DEFIS[tpl].t.includes('{n}');

  const pick = (k: string) => {
    setTpl(k);
    const nn = DEFIS[k].n ?? '';
    setN(String(nn));
    setTitle(defiTitle(k, nn));
  };

  const submit = () => {
    const nn = num(n);
    if (hasN && nn === null) {
      toast('Indique la valeur de N.');
      return;
    }
    const c: Challenge = { id: uid(), tpl, n: hasN ? nn : null, title: title.trim() || defiTitle(tpl, nn), days, start, checks: {}, created: Date.now() };
    store.put('challenge', c.id, c);
    toast('Défi lancé.');
    onDone();
  };

  return (
    <section className="card">
      <label className="f">
        <span className="lbl">Modèle</span>
        <select value={tpl} onChange={(e) => pick(e.target.value)}>
          {Object.entries(DEFIS).map(([k, d]) => <option key={k} value={k}>{d.t.replace('{n}', 'N')}</option>)}
        </select>
      </label>
      {hasN && (
        <label className="f">
          <span className="lbl">Valeur de N</span>
          <input inputMode="decimal" value={n} onChange={(e) => { setN(e.target.value); setTitle(defiTitle(tpl, e.target.value)); }} />
        </label>
      )}
      <label className="f">
        <span className="lbl">Titre</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <div className="col">
        <span className="lbl">Durée</span>
        <div className="row">
          {[7, 30, 90].map((d) => (
            <button key={d} type="button" className={`chip${d === days ? ' on' : ''}`} aria-pressed={d === days} onClick={() => setDays(d)}>
              {d} jours
            </button>
          ))}
        </div>
      </div>
      <label className="f">
        <span className="lbl">Début</span>
        <input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
      </label>
      <Btn kind="pri" onClick={submit}>Lancer le défi</Btn>
    </section>
  );
}

function DecisionRow({ d }: { d: Decision }) {
  const [outcome, setOutcome] = useState(d.outcome || '');
  const t = ymd();
  const due = d.status === 'ouverte' && d.review <= t;
  return (
    <div className="li">
      <div className="grow col" style={{ gap: 4 }}>
        <span className="lbl" style={{ color: due ? 'var(--warn)' : undefined }}>
          {fmtDate(d.date)} · revue {fmtDate(d.review)}
          {d.status === 'revue' ? ' · revue faite' : due ? ' · à revoir' : ''}
        </span>
        <span>{d.text}</span>
        {d.expected && <span className="small muted">Attendu : {d.expected}</span>}
        {due && (
          <div className="row">
            <input value={outcome} onChange={(e) => setOutcome(e.target.value)} placeholder="Ce qui s'est passé" />
            <Btn small onClick={() => { store.put('decision', d.id, { ...d, outcome, status: 'revue' }); toast('Décision close.'); }}>Clore</Btn>
          </div>
        )}
        {d.status === 'revue' && d.outcome && <span className="small">Résultat : {d.outcome}</span>}
      </div>
    </div>
  );
}
