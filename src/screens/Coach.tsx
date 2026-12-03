import { useEffect, useRef, useState } from 'react';
import type { Dictation, Entry } from '../../shared/types';
import { CO, F, OPENABLE, describe, type FieldKey } from '../../shared/coaches';
import { ago, daysBetween, fmtDate, fmtEur, num, uid, ymd } from '../../shared/format';
import { E, byDate, lastContacts, monthOf, monthProjection, series, stats } from '../../shared/stats';
import { A, Back, Bar, Btn, Chart, Empty, PeriodPicker, Private, StatTiles, Top, toast } from '../components/ui';
import { store, useData } from '../lib/store';
import { hasApiKey, mealFromPhoto, screenFromCapture } from '../lib/ai';
import { imageToJpeg } from '../lib/image';
import { navigate } from '../lib/router';
import Photos from './Photos';

export default function Coach({ id }: { id: string }) {
  const D = useData();
  const c = CO[id];
  const [period, setPeriod] = useState(30);
  const [type, setType] = useState(Object.keys(c?.types || {})[0]);
  const [editing, setEditing] = useState<Entry | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!c) navigate('/coachs', true);
  }, [c]);
  if (!c) return null;

  const ty = c.types[editing?.type || type];
  const hist = E(D, id).sort(byDate).reverse().slice(0, 60);

  const submit = (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const fd = new FormData(ev.currentTarget);
    const e: Entry = {
      ...(editing || {}),
      id: editing?.id || uid(),
      ts: editing?.ts || Date.now(),
      coach: id,
      type: editing?.type || type,
      date: String(fd.get('date') || ymd()),
      src: editing?.src || 'manuel'
    } as Entry;

    for (const k of ty.f) {
      const d = F[k];
      delete (e as any)[k];
      if (d.t === 'checkbox') (e as any)[k] = fd.get(k) === 'on';
      else if (d.t === 'number') {
        const n = num(fd.get(k));
        if (n !== null) (e as any)[k] = n;
      } else {
        const v = String(fd.get(k) || '').trim();
        if (v) (e as any)[k] = v;
      }
    }

    const needs = ty.f.filter((k) => !['checkbox', 'select'].includes(F[k].t) && !['time', 'pages', 'social', 'due'].includes(k));
    if (needs.length && needs.every((k) => (e as any)[k] === undefined)) {
      toast('Remplis au moins un champ.');
      return;
    }

    store.put('entry', e.id, e);
    toast(editing ? 'Modifié.' : 'Ajouté.');
    setEditing(null);
    ev.currentTarget.reset();
  };

  const del = (e: Entry) => {
    if (confirmDel !== e.id) {
      setConfirmDel(e.id);
      window.setTimeout(() => setConfirmDel((cur) => (cur === e.id ? null : cur)), 3000);
      return;
    }
    store.del(e.id);
    if (e.dictationId) {
      const d = store.get<Dictation>(e.dictationId);
      if (d) store.put('dictation', d.id, { ...d, itemIds: d.itemIds.filter((x) => x !== e.id) });
    }
    setConfirmDel(null);
    toast('Supprimé.');
  };

  const edit = (e: Entry) => {
    setEditing(e);
    window.setTimeout(() => formRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
  };

  return (
    <>
      <Top left={`${c.n} · ${c.name}`} right={<Back to="/coachs" label="Coachs" />} />
      <h1>{c.name}</h1>
      <StatTiles stats={stats(D, id)} />
      {id !== 'secretaire' && (
        <section className="card">
          <PeriodPicker value={period} onChange={setPeriod} />
          <Chart s={series(D, id, period)} />
        </section>
      )}
      <Extra id={id} />
      <form className="card" ref={formRef} onSubmit={submit} key={editing?.id || type}>
        <span className="lbl">{editing ? 'Modifier la saisie' : 'Ajouter à la main'}</span>
        {!editing && Object.keys(c.types).length > 1 && (
          <div className="row wrap">
            {Object.entries(c.types).map(([k, x]) => (
              <button key={k} type="button" className={`chip${k === type ? ' on' : ''}`} aria-pressed={k === type} onClick={() => setType(k)}>
                {x.name}
              </button>
            ))}
          </div>
        )}
        {ty.f.map((k) => <Field key={k} k={k} ty={ty} value={editing ? (editing as any)[k] : undefined} />)}
        <label className="f">
          <span className="lbl">Date</span>
          <input name="date" type="date" defaultValue={editing?.date || ymd()} />
        </label>
        <div className="btns">
          <Btn kind="pri" type="submit">{editing ? 'Enregistrer' : 'Ajouter'}</Btn>
          {editing && <Btn onClick={() => setEditing(null)}>Annuler</Btn>}
        </div>
      </form>
      <section className="col">
        <span className="lbl">Historique</span>
        {hist.length ? (
          <div className="list">
            {hist.map((e) => (
              <div className="li" key={e.id}>
                <button type="button" className="grow col plain" onClick={() => edit(e)} aria-label={`Modifier : ${describe(e)}`}>
                  <span className="lbl">
                    {fmtDate(e.date)} · {c.types[e.type]?.name}
                    {e.done ? ' · fait' : ''}
                    {e.src && e.src !== 'manuel' ? ' · ' + e.src : ''}
                  </span>
                  <span style={e.done ? { textDecoration: 'line-through', color: 'var(--muted)' } : undefined}>{describe(e)}</span>
                </button>
                {OPENABLE.includes(e.type) && (
                  <Btn small onClick={() => store.put('entry', e.id, { ...e, done: !e.done })}>{e.done ? 'Rouvrir' : 'Fait'}</Btn>
                )}
                <Btn small ariaLabel="Supprimer" onClick={() => del(e)}>{confirmDel === e.id ? 'Sûr ?' : '×'}</Btn>
              </div>
            ))}
          </div>
        ) : (
          <Empty>Rien pour l'instant. Dicte ta journée ou ajoute une entrée ci-dessus.</Empty>
        )}
      </section>
    </>
  );
}

function Field({ k, ty, value }: { k: FieldKey; ty: { vl?: string; il?: string; tl?: string }; value?: any }) {
  const d = F[k];
  const lab = (k === 'value' && ty.vl) || (k === 'intensity' && ty.il) || (k === 'time' && ty.tl) || d.l;
  if (d.t === 'select') {
    return (
      <label className="f">
        <span className="lbl">{lab}</span>
        <select name={k} defaultValue={value ?? ''}>
          {d.o!.map((o) => <option key={o} value={o}>{o || '—'}</option>)}
        </select>
      </label>
    );
  }
  if (d.t === 'checkbox') {
    return (
      <label className="row check">
        <input type="checkbox" name={k} defaultChecked={!!value} />
        <span>{lab}</span>
      </label>
    );
  }
  return (
    <label className="f">
      <span className="lbl">{lab}</span>
      <input name={k} type={d.t === 'number' ? 'text' : d.t} inputMode={d.t === 'number' ? 'decimal' : undefined} defaultValue={value ?? ''} autoComplete="off" />
    </label>
  );
}

function Extra({ id }: { id: string }) {
  const D = useData();
  const t = D.today!;
  const [busy, setBusy] = useState(false);

  const capture = async (kind: 'ecran' | 'repas', file?: File) => {
    if (!file) return;
    if (!hasApiKey()) {
      toast('Ajoute ta clé API Anthropic dans Réglages pour analyser une photo.');
      return;
    }
    setBusy(true);
    try {
      const { base64 } = await imageToJpeg(file, kind === 'ecran' ? 1800 : 1200);
      const p =
        kind === 'ecran'
          ? await screenFromCapture({ data: base64, mediaType: 'image/jpeg' })
          : await mealFromPhoto({ data: base64, mediaType: 'image/jpeg' });
      const e = { ...p, id: uid(), ts: Date.now() } as Entry;
      store.put('entry', e.id, e);
      toast(kind === 'ecran' ? `Temps d'écran lu : ${describe(e)}` : `Repas ajouté : ${describe(e)}`);
    } catch (e: any) {
      toast(e.message);
    }
    setBusy(false);
  };

  if (id === 'corps') return <Photos />;

  if (id === 'ecran') {
    return (
      <section className="card">
        <span className="lbl acc">Capture de Bien-être numérique</span>
        <p className="small muted">Une capture par jour suffit : l'IA lit le temps total, les réseaux sociaux et les applications principales.</p>
        <label className="btn pri">
          {busy ? 'Lecture en cours…' : "Envoyer une capture d'écran"}
          <input type="file" accept="image/*" className="sr" disabled={busy} onChange={(e) => { void capture('ecran', e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      </section>
    );
  }

  if (id === 'nutrition') {
    return (
      <section className="card">
        <span className="lbl acc">Photo du repas</span>
        <p className="small muted">Les calories sont une estimation, toujours marquée comme telle.</p>
        <label className="btn">
          {busy ? 'Analyse…' : 'Prendre mon repas en photo'}
          <input type="file" accept="image/*" capture="environment" className="sr" disabled={busy} onChange={(e) => { void capture('repas', e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      </section>
    );
  }

  if (id === 'finance') {
    const m = monthOf(t);
    const dep = E(D, 'finance', 'depense').filter((e) => monthOf(e.date) === m);
    const cats: Record<string, number> = {};
    dep.forEach((e) => {
      const k = e.category || 'Autre';
      cats[k] = (cats[k] || 0) + (num(e.amount) || 0);
    });
    const b = num(D.settings.goals.budget);
    const { tot, proj, dim } = monthProjection(D);
    return (
      <section className="card">
        <span className="lbl">Ce mois-ci</span>
        {b ? (
          <>
            <Bar p={tot / b} warn={tot > b} />
            <p className="it">Au rythme actuel : {fmtEur(proj)} le {dim}, soit {fmtEur(Math.abs(b - proj))} {proj > b ? 'au-dessus' : 'sous'} le budget.</p>
          </>
        ) : (
          <p className="small muted">Fixe ton budget mensuel dans Réglages pour voir ta projection.</p>
        )}
        {Object.entries(cats).sort((a, c) => c[1] - a[1]).map(([k, v]) => (
          <div className="col" key={k} style={{ gap: 4 }}>
            <div className="top flat"><span>{k}</span><span className="fig" style={{ fontSize: 16 }}>{fmtEur(v)}</span></div>
            <Bar p={tot ? v / tot : 0} />
          </div>
        ))}
        {!dep.length && <p className="small muted">Aucune dépense ce mois-ci.</p>}
      </section>
    );
  }

  if (id === 'relations') {
    const lc = lastContacts(D);
    const circle = D.settings.circle;
    return (
      <section className="card">
        <span className="lbl">Dernières nouvelles</span>
        {lc.length ? (
          <div className="list">
            {lc.map((p) => {
              const n = daysBetween(p.date, t);
              const lim = circle.find((c) => c.name.toLowerCase() === p.name.toLowerCase())?.days;
              return (
                <div className="li" key={p.name}>
                  <span className="grow">
                    {p.name}
                    {lim ? <span className="small muted"> · cercle proche, tous les {lim} j</span> : null}
                  </span>
                  <span className="small" style={{ color: lim && n >= lim ? 'var(--warn)' : 'var(--muted)' }}>{ago(p.date, t)}</span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="small muted">Les personnes que tu cites dans tes dictées apparaîtront ici.</p>
        )}
        <A to="/reglages#cercle" className="btn sm">Gérer mon cercle proche</A>
      </section>
    );
  }

  if (id === 'mental') {
    const j = D.dictations.slice().sort((a, b) => b.ts - a.ts).slice(0, 10);
    return j.length ? (
      <Private what="Ton journal">
        <section className="card">
          <span className="lbl">Ton journal</span>
          <div className="list">
            {j.map((x) => (
              <div className="li" key={x.id}>
                <div className="grow col">
                  <span className="lbl">{fmtDate(x.date)}</span>
                  <span className="it" style={{ fontSize: 16 }}>« {x.text} »</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </Private>
    ) : null;
  }

  if (id === 'secretaire') {
    return (
      <section className="card">
        <span className="lbl acc">Rendez-vous, promesses et tâches</span>
        <p className="small muted">En mode PWA autonome, tes rendez-vous, promesses et tâches sont stockés localement. La synchronisation Gmail et Google Agenda s'activera si tu passes sur la version serveur.</p>
      </section>
    );
  }

  if (id === 'carriere') {
    return (
      <A to="/objectifs" className="card">
        <span className="lbl acc">Projets et décisions</span>
        <p className="soft">Étapes, engagements et décisions suivies sont regroupés dans Objectifs.</p>
      </A>
    );
  }

  return null;
}
