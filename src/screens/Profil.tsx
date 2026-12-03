import { useState } from 'react';
import type { MemoryFact, Profile } from '../../shared/types';
import { DIM_TXT, LIK, QUIZ, STAGES, STAGE_DOM, profileRules, scoreProfile } from '../../shared/profile';
import { A, Back, Bar, Btn, Private, Top, toast } from '../components/ui';
import { store, useKind, useRecord } from '../lib/store';

export default function Profil() {
  const p = useRecord<Profile>('profile');
  const [retake, setRetake] = useState(false);

  if (p?.result && !retake) {
    return (
      <Private what="Ton profil de coaching">
        <Result p={p} onRetake={() => { setRetake(true); window.scrollTo(0, 0); }} />
      </Private>
    );
  }

  return (
    <Quiz
      initial={p?.answers || {}}
      onDone={(answers) => {
        store.put<Profile>('profile', 'profile', { answers, result: scoreProfile(answers) });
        setRetake(false);
        window.scrollTo(0, 0);
        toast('Profil enregistré.');
      }}
      onCancel={p?.result ? () => setRetake(false) : undefined}
    />
  );
}

function Result({ p, onRetake }: { p: Profile; onRetake: () => void }) {
  const r = p.result!;
  const facts = useKind<MemoryFact>('memory').filter((f) => f.category === 'miroir' && f.status === 'confirmé');
  return (
    <>
      <Top left="Profil de coaching" right={<Back to="/reglages" label="Réglages" />} />
      <h1>Comment te coacher.</h1>
      <p className="soft">Ce que le Stratège a retenu de tes réponses, et ce que ça change concrètement.</p>
      <section className="card">
        {Object.entries(DIM_TXT).map(([k, [l, f]]) => (
          <div className="col" key={k} style={{ gap: 6 }}>
            <div className="top flat">
              <span className="lbl">{l}</span>
              <span className="small muted">{(r as any)[k]} / 100</span>
            </div>
            <Bar p={(r as any)[k] / 100} />
            <span>{f((r as any)[k])}</span>
          </div>
        ))}
        <div className="col">
          <span className="lbl">Rythme</span>
          <span>{r.chrono === 'matin' ? 'Du matin' : r.chrono === 'soir' ? 'Du soir' : 'Intermédiaire'}</span>
        </div>
      </section>
      <section className="card">
        <span className="lbl acc">Les règles que suit ton coach</span>
        <div className="list">
          {profileRules(r).map((x, i) => (
            <div className="li" key={i}>
              <span className="soft roman">{i + 1}</span>
              <span className="grow">{x}</span>
            </div>
          ))}
        </div>
      </section>
      {facts.length > 0 && (
        <section className="card">
          <span className="lbl">Ce que tu as reconnu dans le Miroir</span>
          <div className="list">{facts.map((m) => <div className="li" key={m.id}><span className="grow">{m.text}</span></div>)}</div>
        </section>
      )}
      <div className="btns">
        <Btn onClick={onRetake}>Refaire le questionnaire</Btn>
        <A to="/memoire" className="btn">Ma mémoire</A>
      </div>
      <p className="small muted">
        Questionnaire maison inspiré de modèles reconnus (focus régulateur, théorie de l'autodétermination, étapes du changement). Ce n'est ni un test psychologique ni un diagnostic.
      </p>
    </>
  );
}

function Quiz({ initial, onDone, onCancel }: { initial: Record<string, string>; onDone: (a: Record<string, string>) => void; onCancel?: () => void }) {
  const [a, setA] = useState<Record<string, string>>(initial);
  const total = QUIZ.length + STAGE_DOM.length;
  const set = (k: string, v: string) => setA((x) => ({ ...x, [k]: v }));
  const submit = () => {
    const missing = QUIZ.filter((q) => !a[q.k]).length;
    if (missing > 3) {
      toast(`Il reste ${missing} questions sans réponse.`);
      return;
    }
    onDone(a);
  };

  return (
    <>
      <Top
        left="Profil de coaching"
        right={onCancel ? <button className="lbl link plain" onClick={onCancel}>Annuler</button> : <A to="/" className="lbl link">Plus tard</A>}
      />
      <h1>Apprenons à te coacher.</h1>
      <p className="soft">{total} questions, cinq minutes. Réponds comme tu es, pas comme tu voudrais être.</p>
      {QUIZ.map((q, i) => (
        <fieldset className="card" key={q.k}>
          <legend className="sr">Question {i + 1}</legend>
          <span className="lbl">{i + 1} / {total}</span>
          <span>{q.q}</span>
          <div className="row wrap">
            {(q.o || LIK).map((o, j) => (
              <button
                key={o}
                type="button"
                className={`chip${a[q.k] === String(j + 1) ? ' on' : ''}`}
                aria-pressed={a[q.k] === String(j + 1)}
                onClick={() => set(q.k, String(j + 1))}
              >
                {o}
              </button>
            ))}
          </div>
        </fieldset>
      ))}
      <span className="lbl">Où en es-tu, pour chacun de ces changements ?</span>
      {STAGE_DOM.map(([k, l], i) => (
        <label className="card f" key={k}>
          <span className="lbl">{QUIZ.length + i + 1} / {total}</span>
          <span>{l}</span>
          <select value={a['st_' + k] ?? '0'} onChange={(e) => set('st_' + k, e.target.value)}>
            {STAGES.map((s, j) => <option key={s} value={j}>{s}</option>)}
          </select>
        </label>
      ))}
      <Btn kind="pri" onClick={submit}>Voir mon profil</Btn>
    </>
  );
}
