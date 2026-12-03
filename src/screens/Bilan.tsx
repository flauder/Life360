import { useState } from 'react';
import type { MemoryFact, Report } from '../../shared/types';
import { COACHES } from '../../shared/coaches';
import { fmtDate, uid, weekId, weekKey, ymd } from '../../shared/format';
import { trend } from '../../shared/stats';
import { A, Btn, Private, ROMAN, SPK, Top, toast, toneColor } from '../components/ui';
import { store, useData, useKind, useRecord } from '../lib/store';
import { bilan, hasApiKey, miroir } from '../lib/ai';
import { speak } from '../lib/voice';

export default function Bilan() {
  const D = useData();
  const wk = weekKey();
  const b = useRecord<Report>(`bilan-${weekId()}`);
  const reports = useKind<Report>('report');
  const prev = reports.filter((r) => r.type === 'bilan' && r.key !== weekId()).sort((a, c) => (a.key < c.key ? 1 : -1))[0];
  const [busy, setBusy] = useState(false);
  const aiReady = hasApiKey();

  const gen = async () => {
    setBusy(true);
    try {
      await bilan();
      toast('Bilan généré.');
    } catch (e: any) {
      toast(e.message);
    }
    setBusy(false);
  };

  const shown = b || prev;

  return (
    <>
      <Top left={`Bilan · semaine ${wk.w}`} right={<A to="/reglages" className="lbl link">Réglages</A>} />
      <h1>{shown ? shown.data.titre : <>Ta semaine<br /><span className="it">en un coup d'œil.</span></>}</h1>

      <section className="card hl">
        <div className="top flat">
          <span className="lbl acc">Le Stratège{shown && !b ? ' · semaine précédente' : ''}</span>
          {shown && (
            <button
              className="btn sm icon"
              aria-label="Écouter le bilan"
              onClick={() =>
                speak(
                  `${shown.data.titre}. ${shown.data.constats.join('. ')}. Pour la semaine : ${shown.data.actions.join('. ')}. ${shown.data.a_ta_place || ''}`
                )
              }
            >
              {SPK}
            </button>
          )}
        </div>
        {shown ? (
          <>
            <div className="list">
              {shown.data.constats.map((c: string, i: number) => (
                <div className="li" key={i}>
                  <span className="acc roman">{ROMAN[i]}</span>
                  <span className="grow">{c}</span>
                </div>
              ))}
            </div>
            <span className="lbl">Trois actions pour la semaine</span>
            <div className="list">
              {shown.data.actions.map((a: string, i: number) => (
                <div className="li" key={i}>
                  <span className="soft roman">{i + 1}</span>
                  <span className="grow">{a}</span>
                </div>
              ))}
            </div>
            {shown.data.a_ta_place && (
              <>
                <span className="lbl">Si j'étais à ta place</span>
                <p className="it" style={{ fontSize: 19 }}>{shown.data.a_ta_place}</p>
              </>
            )}
            {shown.data.decisions_a_revoir?.length > 0 && (
              <>
                <span className="lbl">Décisions à revoir</span>
                <p className="soft">{shown.data.decisions_a_revoir.join(' · ')}</p>
                <A to="/objectifs" className="btn sm">Voir mes décisions</A>
              </>
            )}
            <Btn small busy={busy} disabled={!aiReady} onClick={gen}>{b ? 'Régénérer' : 'Faire le bilan de cette semaine'}</Btn>
          </>
        ) : (
          <>
            <p className="soft">Lance ton bilan hebdomadaire dès que tu as quelques saisies : constats chiffrés, trois actions et contradictions repérées.</p>
            <Btn kind="pri" busy={busy} disabled={!D.entries.length || !aiReady} onClick={gen}>Générer mon bilan</Btn>
            {!aiReady && <p className="small muted">Ajoute ta clé Anthropic dans Réglages pour générer le bilan.</p>}
          </>
        )}
      </section>

      <Miroir />

      <section className="col">
        <span className="lbl">Tendances sur 7 jours</span>
        <div className="grid2 tiles">
          {COACHES.map((c) => {
            const t = trend(D, c.id);
            return (
              <A key={c.id} to={`/coach/${c.id}`} className="tile">
                <span className="lbl">{c.name}</span>
                <span className="small" style={{ fontWeight: 600, color: toneColor(t.tone) }}>{t.txt}</span>
              </A>
            );
          })}
        </div>
      </section>
    </>
  );
}

function Miroir() {
  const D = useData();
  const reports = useKind<Report>('report');
  const facts = useKind<MemoryFact>('memory');
  const mi = reports.filter((r) => r.type === 'miroir').sort((a, b) => (a.key < b.key ? 1 : -1))[0];
  const [busy, setBusy] = useState(false);
  const aiReady = hasApiKey();

  const vote = (texte: string, ok: boolean) => {
    const f: MemoryFact = { id: uid(), text: texte, category: 'miroir', status: ok ? 'confirmé' : 'rejeté', source: `Miroir ${mi.key}`, date: ymd() };
    store.put('memory', f.id, f);
    toast(ok ? 'Retenu : le Stratège en tiendra compte.' : 'Écarté.');
  };

  const voted = (texte: string) => facts.find((f) => f.category === 'miroir' && f.text === texte);

  const gen = async () => {
    setBusy(true);
    try {
      await miroir();
      toast('Analyse du Miroir prête.');
    } catch (e: any) {
      toast(e.message);
    }
    setBusy(false);
  };

  return (
    <Private what="Le Miroir">
      <section className="card">
        <span className="lbl acc">Le Miroir</span>
        <p className="soft">Ce que je remarque dans tes récits, mois après mois. Ce sont des hypothèses : toi seul peux dire si elles sont justes.</p>
        {mi && (
          <>
            <div className="list">
              {mi.data.items.map((o: { texte: string; preuve: string }, i: number) => {
                const v = voted(o.texte);
                return (
                  <div className="li" key={i}>
                    <div className="grow col" style={{ gap: 4 }}>
                      <span>{o.texte}</span>
                      <span className="small muted">{o.preuve}</span>
                      {v ? (
                        <span className="small" style={{ color: v.status === 'confirmé' ? 'var(--good)' : 'var(--muted)' }}>
                          {v.status === 'confirmé' ? 'Tu as dit : juste' : 'Tu as dit : pas juste'}
                        </span>
                      ) : (
                        <div className="row">
                          <Btn small onClick={() => vote(o.texte, true)}>C'est juste</Btn>
                          <Btn small onClick={() => vote(o.texte, false)}>Pas juste</Btn>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <span className="small muted">Analyse de {mi.key} · {fmtDate(new Date(mi.created).toISOString().slice(0, 10))}</span>
          </>
        )}
        {D.dictations.length >= 5 ? (
          <Btn busy={busy} disabled={!aiReady} onClick={gen}>{mi ? 'Nouvelle analyse' : 'Ce que je remarque'}</Btn>
        ) : (
          <p className="small muted">Le Miroir s'active après cinq dictées ({D.dictations.length} pour l'instant).</p>
        )}
      </section>
    </Private>
  );
}
