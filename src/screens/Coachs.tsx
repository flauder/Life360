import { COACHES } from '../../shared/coaches';
import { stats, trend } from '../../shared/stats';
import { A, Top, toneColor } from '../components/ui';
import { useData } from '../lib/store';

export default function Coachs() {
  const D = useData();
  return (
    <>
      <Top left="Ton équipe" right={<span className="lbl">12 coachs · 1 Stratège</span>} />
      <div className="col" style={{ gap: 6 }}>
        <h1>Douze regards,<br /><span className="it">une seule voix.</span></h1>
        <p className="soft">Chaque coach lit tes données sous son angle. Le Stratège tranche et te parle.</p>
      </div>
      {COACHES.map((c) => {
        const tr = trend(D, c.id);
        return (
          <A key={c.id} to={`/coach/${c.id}`} className="card" style={{ gap: 10 }}>
            <div className="row" style={{ alignItems: 'baseline' }}>
              <span className="acc num-coach">{c.n}</span>
              <h2 style={{ flex: 1 }}>{c.name}</h2>
              <span className="small" style={{ color: toneColor(tr.tone) }}>{tr.txt}</span>
            </div>
            <div className="grid2" style={{ gap: '8px 14px' }}>
              {stats(D, c.id).map((s) => (
                <div className="col" key={s.l} style={{ gap: 2, minWidth: 0 }}>
                  <span className="lbl" style={{ fontSize: 10 }}>{s.l}</span>
                  <span className="stat-v">{s.v}</span>
                </div>
              ))}
            </div>
          </A>
        );
      })}
    </>
  );
}
