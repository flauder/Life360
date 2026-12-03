import { useState } from 'react';
import type { Dictation, Entry, LifeMode } from '../../shared/types';
import type { ParsedItem } from '../../shared/schemas';
import { CO, describe } from '../../shared/coaches';
import { fmtDate, longDate, num, uid, ymd } from '../../shared/format';
import { A, Btn, MIC, Private, Top, toast } from '../components/ui';
import { evening, hasApiKey, parseDictation } from '../lib/ai';
import { canDictate, useDictation } from '../lib/voice';
import { saveSettings, store, useKind } from '../lib/store';
import { navigate } from '../lib/router';

type Item = ParsedItem & { key: string };
const MODES: Record<LifeMode, string> = { normal: 'Normal', charge: 'Chargé', vacances: 'Vacances', malade: 'Malade' };

export default function Dicter({ online = true }: { online?: boolean }) {
  const dict = useDictation();
  const dictations = useKind<Dictation>('dictation');
  const [items, setItems] = useState<Item[] | null>(null);
  const [clarif, setClarif] = useState('');
  const [mode, setMode] = useState<{ mode: LifeMode; until?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reopen, setReopen] = useState<Dictation | null>(null);
  const text = dict.text;
  const aiReady = hasApiKey();

  const analyse = async () => {
    dict.stop();
    if (!text.trim()) return;
    if (!aiReady) {
      toast('Ajoute ta clé API Anthropic dans Réglages pour analyser ta dictée.');
      return;
    }
    setBusy(true);
    try {
      const r = await parseDictation(text);
      if (r.intent === 'question') {
        navigate(`/stratege?q=${encodeURIComponent(r.question || text)}`);
        return;
      }
      if (r.intent === 'mode' && r.mode) {
        setMode(r.mode);
        setBusy(false);
        return;
      }
      if (!r.items.length) toast("Je n'ai rien trouvé à enregistrer. Précise un peu ?");
      else {
        setItems(r.items.map((it) => ({ ...it, key: uid() })));
        setClarif(r.clarification || '');
      }
    } catch (e: any) {
      toast(e.message);
    }
    setBusy(false);
  };

  /** Sauvegarde simple du récit dans le journal sans analyse IA (utile hors ligne ou sans clé). */
  const saveRawNote = () => {
    dict.stop();
    if (!text.trim()) return;
    const t = ymd();
    const ts = Date.now();
    const dId = reopen?.id || uid();
    store.put<Dictation>('dictation', dId, {
      id: dId,
      ts: reopen?.ts || ts,
      date: reopen?.date || t,
      text: text.trim(),
      itemIds: reopen?.itemIds || []
    });
    setReopen(null);
    dict.setText('');
    toast('Récit enregistré dans ton journal. Tu pourras le réanalyser plus tard.');
  };

  const validate = () => {
    if (!items) return;
    const t = ymd();
    const ts = Date.now();
    const dId = reopen?.id || uid();
    if (reopen) for (const id of reopen.itemIds) store.del(id);
    const ids: string[] = [];
    items.forEach((it, i) => {
      const { key, uncertain, question, ...rest } = it;
      void key; void uncertain; void question;
      const e: Entry = { ...(rest as any), id: uid(), ts: ts + i, src: 'dictée', dictationId: dId };
      Object.keys(e).forEach((k) => ((e as any)[k] === undefined || (e as any)[k] === null ? delete (e as any)[k] : null));
      store.put('entry', e.id, e);
      ids.push(e.id);
    });
    store.put<Dictation>('dictation', dId, {
      id: dId,
      ts: reopen?.ts || ts,
      date: reopen?.date || t,
      text,
      itemIds: ids,
      ...(reopen ? { reanalysedAt: ts } : {})
    });
    const n = items.length;
    setItems(null);
    setReopen(null);
    dict.setText('');
    toast(`${n} élément${n > 1 ? 's' : ''} enregistré${n > 1 ? 's' : ''}.`);
    // Ne déclenche le retour du soir qu'après 17 h (évite un appel IA inutile le matin)
    if (new Date().getHours() >= 17 && hasApiKey() && online) {
      evening().catch(() => {});
    }
    navigate('/');
  };

  const fix = (key: string, field: 'value' | 'amount', v: string) =>
    setItems((xs) => xs!.map((x) => (x.key === key ? { ...x, [field]: num(v), uncertain: false } : x)));

  const open = (d: Dictation) => {
    setReopen(d);
    dict.setText(d.text);
    setItems(null);
    window.scrollTo(0, 0);
  };

  if (mode) {
    return (
      <>
        <Top left="Dictée" right={<span className="lbl">{longDate()}</span>} />
        <section className="card hl">
          <span className="lbl acc">Changement de rythme</span>
          <p className="soft">
            Passer en mode {MODES[mode.mode]}
            {mode.until ? ` jusqu'au ${fmtDate(mode.until)}` : ''} ?{' '}
            {mode.mode === 'vacances' || mode.mode === 'malade'
              ? 'Les défis sont suspendus ; seules les échéances restent actives.'
              : mode.mode === 'charge'
                ? 'Le Stratège allège les objectifs et limite les relances.'
                : ''}
          </p>
          <div className="btns">
            <Btn
              kind="pri"
              onClick={() => {
                saveSettings({ mode: mode.mode, modeUntil: mode.until || '' });
                setMode(null);
                dict.setText('');
                toast('Mode ' + MODES[mode.mode] + ' activé.');
                navigate('/');
              }}
            >
              Confirmer
            </Btn>
            <Btn onClick={() => setMode(null)}>Annuler</Btn>
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      <Top left="Dictée" right={<span className="lbl">{longDate()}</span>} />
      <div className="col" style={{ gap: 6 }}>
        <h1>{reopen ? 'Corriger une dictée.' : 'Raconte ta journée.'}</h1>
        <p className="it" style={{ fontSize: 19 }}>
          {reopen ? `Dictée du ${fmtDate(reopen.date)} : modifie le texte puis réanalyse.` : 'Parle naturellement, je range tout chez les bons coachs.'}
        </p>
      </div>

      {items ? (
        <section className="card">
          <span className="lbl acc">Voilà ce que j'ai compris</span>
          {clarif && <p className="clarif">{clarif}</p>}
          <p className="it" style={{ fontSize: 16 }}>« {text} »</p>
          {reopen && <p className="small muted">Ces éléments remplaceront les {reopen.itemIds.length} saisies de cette dictée.</p>}
          <div className="list">
            {items.map((e) => (
              <div key={e.key} className={`item${e.uncertain ? ' q' : ''}`}>
                <span className="lbl coach">{CO[e.coach].name}</span>
                <div className="col" style={{ flex: 1, minWidth: 0 }}>
                  <span>{describe(e as unknown as Entry)}</span>
                  {e.uncertain && <span className="small acc">{e.question}</span>}
                  {(e.uncertain || e.value !== undefined || e.amount !== undefined) &&
                    ['value', 'amount']
                      .filter((f) => (e as any)[f] !== undefined || (e.uncertain && f === 'value'))
                      .slice(0, 1)
                      .map((f) => (
                        <input
                          key={f}
                          inputMode="decimal"
                          defaultValue={(e as any)[f] ?? ''}
                          aria-label="Corriger la valeur"
                          onChange={(ev) => fix(e.key, f as 'value' | 'amount', ev.target.value)}
                          style={{ marginTop: 6 }}
                        />
                      ))}
                </div>
                <Btn small ariaLabel="Retirer" onClick={() => setItems((xs) => xs!.filter((x) => x.key !== e.key))}>×</Btn>
              </div>
            ))}
          </div>
          <div className="btns">
            <Btn kind="pri" onClick={validate} disabled={!items.length}>Tout valider</Btn>
            <Btn onClick={() => setItems(null)}>Corriger le texte</Btn>
          </div>
          <p className="small muted">Rien n'est enregistré avant ta validation.</p>
        </section>
      ) : (
        <>
          {canDictate && (
            <button
              className={`mic${dict.listening ? ' on' : ''}`}
              onClick={() => (dict.listening ? dict.stop() : dict.start(text))}
              aria-label={dict.listening ? 'Arrêter la dictée' : 'Commencer la dictée'}
            >
              {MIC}
            </button>
          )}
          {canDictate && <p className="lbl center">{dict.listening ? "J'écoute… appuie pour arrêter" : 'Appuie pour parler'}</p>}
          <label className="f">
            <span className="lbl">Ton récit (tu peux corriger)</span>
            <textarea
              value={text}
              onChange={(e) => dict.setText(e.target.value)}
              placeholder="Ce midi j'ai nagé 40 minutes, j'ai fumé trois cigarettes, dont une avec le café. Burger le soir, 18 euros. J'ai appelé ma mère…"
            />
          </label>
          {dict.interim && <p className="small muted">{dict.interim}</p>}

          <div className="btns">
            <Btn kind="pri" busy={busy} disabled={!text.trim() || !aiReady || !online} onClick={analyse}>
              {reopen ? 'Réanalyser' : 'Analyser avec l’IA'}
            </Btn>
            {(!aiReady || !online) && (
              <Btn disabled={!text.trim()} onClick={saveRawNote}>Garder en note</Btn>
            )}
            <Btn onClick={() => { dict.stop(); dict.setText(''); setReopen(null); }}>Effacer</Btn>
          </div>

          {!aiReady && (
            <p className="small muted">
              Sans clé API, tu peux enregistrer ton récit en note et l'analyser plus tard, ou <A to="/reglages#ia">ajouter ta clé Anthropic dans Réglages</A>.
            </p>
          )}

          <p className="small muted">
            Tu peux aussi donner une commande (« ajoute le dentiste jeudi à 10 h »), poser une question (« combien j'ai dépensé ce mois-ci ? ») ou annoncer un rythme (« je suis en vacances jusqu'au 4 janvier »).
          </p>

          {dictations.length > 0 && (
            <Private what="Tes dictées récentes">
              <section className="col">
                <span className="lbl">Dictées récentes</span>
                <div className="list">
                  {dictations.slice().sort((a, b) => b.ts - a.ts).slice(0, 12).map((d) => (
                    <div className="li" key={d.id}>
                      <div className="grow col">
                        <span className="lbl">
                          {fmtDate(d.date)} · {d.itemIds.length} élément{d.itemIds.length > 1 ? 's' : ''}
                          {d.reanalysedAt ? ' · corrigée' : ''}
                        </span>
                        <span className="clamp2">{d.text}</span>
                      </div>
                      <Btn small onClick={() => open(d)}>Rouvrir</Btn>
                    </div>
                  ))}
                </div>
              </section>
            </Private>
          )}
        </>
      )}
    </>
  );
}
