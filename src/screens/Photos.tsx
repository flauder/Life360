import { useState } from 'react';
import type { LocalPhoto } from '../../shared/types';
import { fmtDate, ymd } from '../../shared/format';
import { Btn, Empty, Private, toast } from '../components/ui';
import { imageToJpeg } from '../lib/image';
import { store, useStoreVersion } from '../lib/store';

/** Journal photo du coach Corps : stocké uniquement sur l'appareil (IndexedDB), jamais envoyé à l'IA. */
export default function Photos() {
  return (
    <Private what="Ton journal photo">
      <Inner />
    </Private>
  );
}

function Inner() {
  useStoreVersion();
  const all = store.photos;
  const [view, setView] = useState<LocalPhoto['view']>('face');
  const [sel, setSel] = useState<string | null>(null);
  const [pos, setPos] = useState(50);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const list = all.filter((p) => p.view === view);
  const after = list.find((p) => p.id === sel) || list.at(-1);
  const before = list[0];

  const add = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    try {
      const { dataUrl, size } = await imageToJpeg(f, 1200, 0.82);
      const p = store.addPhoto({ date: ymd(), view, dataUrl, size });
      setSel(p.id);
      toast('Photo ajoutée localement.');
    } catch (e: any) {
      toast(e.message || 'Impossible de lire cette photo.');
    }
    setBusy(false);
  };

  const del = () => {
    if (!after) return;
    if (!confirm) {
      setConfirm(true);
      window.setTimeout(() => setConfirm(false), 3000);
      return;
    }
    store.deletePhoto(after.id);
    setConfirm(false);
    setSel(null);
    toast('Photo supprimée.');
  };

  const cap: React.CSSProperties = {
    position: 'absolute',
    bottom: 8,
    background: 'rgba(0,0,0,.55)',
    color: '#fff',
    fontSize: 11,
    padding: '3px 8px',
    borderRadius: 6
  };

  return (
    <section className="card">
      <div className="top flat">
        <span className="lbl">Journal photo</span>
        <span className="small muted">{all.length} photo{all.length > 1 ? 's' : ''}</span>
      </div>
      <div className="row">
        {(['face', 'profil', 'dos'] as const).map((v) => (
          <button
            key={v}
            type="button"
            className={`chip${v === view ? ' on' : ''}`}
            aria-pressed={v === view}
            onClick={() => { setView(v); setSel(null); setConfirm(false); }}
          >
            {v[0].toUpperCase() + v.slice(1)}
          </button>
        ))}
      </div>

      {before && after && before.id !== after.id ? (
        <>
          <div className="cmp">
            <img src={after.dataUrl} alt={`Après, ${fmtDate(after.date)}`} />
            <img src={before.dataUrl} alt={`Avant, ${fmtDate(before.date)}`} style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }} />
            <span style={{ ...cap, left: 8 }}>Avant · {fmtDate(before.date)}</span>
            <span style={{ ...cap, right: 8 }}>Après · {fmtDate(after.date)}</span>
          </div>
          <label className="f">
            <span className="lbl">Glisse pour comparer</span>
            <input type="range" min={0} max={100} value={pos} onChange={(e) => setPos(Number(e.target.value))} className="range" />
          </label>
        </>
      ) : after ? (
        <div className="ph">
          <img src={after.dataUrl} alt={`Photo du ${fmtDate(after.date)}`} />
          <span className="cap">{fmtDate(after.date)}</span>
        </div>
      ) : (
        <Empty>Aucune photo de {view} pour l'instant. Prends-la toujours au même endroit, à la même heure, avec la même lumière.</Empty>
      )}

      {list.length > 1 && (
        <div className="thumbs">
          {list.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => { setSel(p.id); setConfirm(false); }}
              aria-label={`Photo du ${fmtDate(p.date)}`}
              style={after?.id === p.id ? { outline: '2px solid var(--accent)' } : undefined}
            >
              <img src={p.dataUrl} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}

      <div className="btns">
        <label className="btn pri" style={{ flex: 2 }}>
          {busy ? 'Enregistrement…' : 'Ajouter une photo'}
          <input type="file" accept="image/*" className="sr" disabled={busy} onChange={(e) => { void add(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        {after && <Btn onClick={del}>{confirm ? 'Confirmer' : 'Supprimer'}</Btn>}
      </div>
      <p className="small muted">Photos conservées uniquement dans cet appareil, jamais envoyées à l'IA.</p>
    </section>
  );
}
