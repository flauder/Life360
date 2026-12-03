import { useState } from 'react';
import type { MemoryFact, Report } from '../../shared/types';
import { addDays, fmtDate, uid, ymd } from '../../shared/format';
import { Back, Btn, Empty, Private, Top, toast } from '../components/ui';
import { store, useKind } from '../lib/store';
import { hasApiKey, summarizeDay, summarizeWeek } from '../lib/ai';

const CAT: Record<MemoryFact['category'], string> = {
  profil: 'Profil',
  preference: 'Préférence',
  contrainte: 'Contrainte',
  fait: 'Fait marquant',
  miroir: 'Miroir'
};

/** La mémoire du Stratège : visible, corrigeable, supprimable, avec résumés déclenchables à la demande. */
export default function Memoire() {
  const facts = useKind<MemoryFact>('memory');
  const reports = useKind<Report>('report');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<'day' | 'week' | null>(null);

  const proposed = facts.filter((f) => f.status === 'proposé');
  const kept = facts.filter((f) => f.status === 'confirmé').sort((a, b) => (a.date < b.date ? 1 : -1));
  const days = reports.filter((r) => r.type === 'day' || r.type === 'week').sort((a, b) => (a.key < b.key ? 1 : -1)).slice(0, 12);
  const aiReady = hasApiKey();

  const add = () => {
    const v = text.trim();
    if (!v) return;
    const f: MemoryFact = { id: uid(), text: v, category: 'fait', status: 'confirmé', source: 'ajout manuel', date: ymd() };
    store.put('memory', f.id, f);
    setText('');
    toast('Ajouté à la mémoire.');
  };

  const forget = (f: MemoryFact) => {
    store.purgeIds([f.id]);
    toast('Oublié définitivement.');
  };

  const runDaySummary = async (date: string) => {
    setBusy('day');
    try {
      const r = await summarizeDay(date);
      toast(r ? `Résumé du ${fmtDate(date)} créé.` : `Aucune donnée enregistrée le ${fmtDate(date)}.`);
    } catch (e: any) {
      toast(e.message);
    }
    setBusy(null);
  };

  const runWeekSummary = async () => {
    setBusy('week');
    try {
      const r = await summarizeWeek();
      toast(r ? 'Résumé de la semaine créé.' : 'Aucun résumé quotidien à condenser.');
    } catch (e: any) {
      toast(e.message);
    }
    setBusy(null);
  };

  return (
    <Private what="La mémoire du Stratège">
      <>
        <Top left="Mémoire" right={<Back to="/reglages" label="Réglages" />} />
        <h1>Ce que le Stratège sait de toi.</h1>
        <p className="soft">Il n'utilise que ce que tu as confirmé. Tu peux tout corriger ou oublier définitivement.</p>

        {proposed.length > 0 && (
          <section className="card hl">
            <span className="lbl acc">À confirmer</span>
            <div className="list">
              {proposed.map((f) => (
                <div className="li" key={f.id}>
                  <div className="grow col">
                    <span className="lbl">{CAT[f.category]} · {f.source}</span>
                    <span>{f.text}</span>
                  </div>
                  <Btn small onClick={() => store.put('memory', f.id, { ...f, status: 'confirmé' })}>Juste</Btn>
                  <Btn small onClick={() => store.put('memory', f.id, { ...f, status: 'rejeté' })}>×</Btn>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="card">
          <span className="lbl">Retenu</span>
          {kept.length ? (
            <div className="list">
              {kept.map((f) => (
                <div className="li" key={f.id}>
                  <div className="grow col">
                    <span className="lbl">{CAT[f.category]} · {fmtDate(f.date)}</span>
                    <span>{f.text}</span>
                  </div>
                  <Btn small onClick={() => forget(f)}>Oublier</Btn>
                </div>
              ))}
            </div>
          ) : (
            <Empty>Rien encore. Les faits proposés après tes résumés apparaîtront ici.</Empty>
          )}
          <div className="row">
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Ajouter un fait (ex. : je travaille de chez moi le vendredi)" />
            <Btn small onClick={add}>Ajouter</Btn>
          </div>
        </section>

        <section className="card">
          <span className="lbl acc">Résumés de mémoire</span>
          <p className="small muted">En mode PWA autonome, tu peux résumer une journée ou la semaine quand tu le souhaites pour alimenter la mémoire du Stratège.</p>
          <div className="row wrap">
            <Btn small busy={busy === 'day'} disabled={!aiReady || busy !== null} onClick={() => void runDaySummary(ymd())}>Résumer aujourd'hui</Btn>
            <Btn small busy={busy === 'day'} disabled={!aiReady || busy !== null} onClick={() => void runDaySummary(addDays(ymd(), -1))}>Résumer hier</Btn>
            <Btn small busy={busy === 'week'} disabled={!aiReady || busy !== null} onClick={() => void runWeekSummary()}>Résumer la semaine</Btn>
          </div>
          {days.length > 0 && (
            <div className="list">
              {days.map((r) => (
                <div className="li" key={r.id}>
                  <div className="grow col">
                    <span className="lbl">{r.type === 'week' ? 'Semaine ' + r.key : fmtDate(r.key)}</span>
                    <span className="small">{r.data?.resume}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </>
    </Private>
  );
}
