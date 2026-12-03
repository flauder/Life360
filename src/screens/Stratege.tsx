import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Message } from '../../shared/types';
import { A, Back, Btn, MIC, Private, SPK, Spin, Top, toast } from '../components/ui';
import { chat, decisionFrom, hasApiKey } from '../lib/ai';
import { settingsOf, useKind } from '../lib/store';
import { canDictate, speak, stopSpeaking, useDictation } from '../lib/voice';
import { navigate, query } from '../lib/router';

interface DecisionProposal {
  texte: string;
  raison?: string;
  attendu?: string;
  revue?: string;
}

export default function Stratege() {
  return (
    <Private what="Tes conversations avec le Stratège">
      <StrategeInner />
    </Private>
  );
}

function StrategeInner() {
  const all = useKind<Message>('message');
  const msgs = useMemo(() => all.slice().sort((a, b) => a.ts - b.ts).slice(-40), [all]);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [decision, setDecision] = useState<DecisionProposal | null>(null);
  const [handsFree, setHandsFree] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const hf = useRef(false);
  hf.current = handsFree;
  const aiReady = hasApiKey();

  const dictRef = useRef<ReturnType<typeof useDictation> | null>(null);
  const pendingRef = useRef(false);

  const send = useCallback(async (text: string) => {
    const q = text.trim();
    if (!q || pendingRef.current) return;
    if (!hasApiKey()) {
      toast('Ajoute ta clé API Anthropic dans Réglages pour parler au Stratège.');
      return;
    }
    pendingRef.current = true;
    setDraft('');
    setPending(q);
    setDecision(null);
    try {
      const r = await chat(q);
      if (r.decision) setDecision(r.decision);
      if (settingsOf().voice || hf.current) {
        // Relance fiable de l'écoute uniquement une fois la synthèse vocale terminée (corrige le bug 1,5 s)
        speak(r.reply.text, () => {
          if (hf.current) {
            window.setTimeout(() => {
              if (hf.current) dictRef.current?.start('');
            }, 400);
          }
        });
      } else if (hf.current) {
        window.setTimeout(() => {
          if (hf.current) dictRef.current?.start('');
        }, 400);
      }
    } catch (e: any) {
      toast(e.message);
      setDraft(q);
    } finally {
      pendingRef.current = false;
      setPending(null);
    }
  }, []);

  const dict = useDictation({
    autoStopMs: handsFree ? 2000 : undefined,
    onFinal: (t) => {
      if (hf.current) void send(t);
      else setDraft(t);
    }
  });
  dictRef.current = dict;

  useEffect(() => {
    if (dict.listening || dict.text) setDraft(dict.text);
  }, [dict.text, dict.listening]);

  useEffect(() => {
    const q = query('q');
    if (q) {
      navigate('/stratege', true);
      void send(q);
    }
  }, [send]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [msgs.length, pending]);

  useEffect(() => () => stopSpeaking(), []);

  const toggleHandsFree = () => {
    const next = !handsFree;
    setHandsFree(next);
    if (next) {
      dict.start('');
    } else {
      dict.stop();
      stopSpeaking();
    }
  };

  const saveDecision = () => {
    if (!decision) return;
    decisionFrom(decision);
    toast('Décision enregistrée, revue prévue.');
    setDecision(null);
  };

  return (
    <>
      <Top left="Le Stratège" right={<Back to="/" label="Accueil" />} />
      <h1>Parle-moi.</h1>
      <p className="soft">Je connais tes chiffres, tes défis, tes engagements et ton profil. Pose une question, demande un conseil, ou raconte ce qui te travaille.</p>

      {!aiReady && (
        <A to="/reglages#ia" className="card">
          <span className="lbl acc">Clé API requise</span>
          <p className="soft">Renseigne ta clé Anthropic dans Réglages pour discuter avec le Stratège.</p>
        </A>
      )}

      <section className="col" style={{ gap: 12 }}>
        {!msgs.length && !pending && (
          <div className="col" style={{ gap: 8 }}>
            {[
              "Qu'est-ce que je devrais changer cette semaine ?",
              'Est-ce que ma vie est équilibrée en ce moment ?',
              'Où est-ce que je perds mon temps et mon argent ?',
              "Si tu étais à ma place, qu'est-ce que tu changerais ?"
            ].map((q) => (
              <button key={q} className="chip left" disabled={!aiReady} onClick={() => void send(q)}>
                {q}
              </button>
            ))}
          </div>
        )}
        {msgs.map((m) =>
          m.role === 'user' ? (
            <div key={m.id} className="bubble me">{m.text}</div>
          ) : (
            <div key={m.id} className="card bubble">
              <p className="pre">{m.text}</p>
              <button className="btn sm icon right" aria-label="Écouter" onClick={() => speak(m.text)}>{SPK}</button>
            </div>
          )
        )}
        {pending && (
          <>
            <div className="bubble me">{pending}</div>
            <div className="card bubble"><Spin /></div>
          </>
        )}
        {decision && (
          <section className="card hl">
            <span className="lbl acc">Décision repérée</span>
            <p>{decision.texte}</p>
            {decision.attendu && <p className="small muted">Attendu : {decision.attendu}</p>}
            <div className="btns">
              <Btn kind="pri" onClick={saveDecision}>L'enregistrer</Btn>
              <Btn onClick={() => setDecision(null)}>Non merci</Btn>
            </div>
          </section>
        )}
        <div ref={endRef} />
      </section>

      <section className="card composer">
        <textarea
          rows={2}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={handsFree ? "Parle, j'envoie après deux secondes de silence…" : 'Écris ou dicte…'}
        />
        <div className="btns">
          {canDictate && (
            <button
              className={`btn icon${dict.listening ? ' live' : ''}`}
              aria-label={dict.listening ? 'Arrêter la dictée' : 'Dicter'}
              onClick={() => (dict.listening ? dict.stop() : dict.start(draft))}
            >
              {MIC}
            </button>
          )}
          <Btn kind="pri" busy={!!pending} disabled={!draft.trim() || !aiReady} onClick={() => void send(draft)}>Envoyer</Btn>
          {canDictate && (
            <Btn small onClick={toggleHandsFree} disabled={!aiReady}>
              {handsFree ? 'Mains libres : oui' : 'Mains libres'}
            </Btn>
          )}
        </div>
      </section>
    </>
  );
}
