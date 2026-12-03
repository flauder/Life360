/* Composants d'interface partagés pour LIFE 360 PWA. */
import { useEffect, useState, type ReactNode, type MouseEvent } from 'react';
import type { Settings } from '../../shared/types';
import { navigate, withBase } from '../lib/router';
import { hasPin, recentlyAuthed, verifyPin } from '../lib/lock';
import { fmtDate, fmtNum, addDays, ymd } from '../../shared/format';
import type { Series, Stat, Tone } from '../../shared/stats';

export function A({ to, children, className, style, ariaLabel }: { to: string; children: ReactNode; className?: string; style?: React.CSSProperties; ariaLabel?: string }) {
  const go = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    navigate(to);
  };
  return <a href={withBase(to)} onClick={go} className={className} style={style} aria-label={ariaLabel}>{children}</a>;
}

export const Top = ({ left, right }: { left: ReactNode; right?: ReactNode }) => (
  <div className="top"><span className="lbl acc">{left}</span>{right}</div>
);

export const Back = ({ to, label }: { to: string; label: string }) => (
  <A to={to} className="lbl link">‹ {label}</A>
);

export const Spin = () => <span className="spin" aria-hidden="true" />;
export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>;

export function Btn({
  children,
  onClick,
  kind,
  disabled,
  busy,
  small,
  type,
  ariaLabel,
  style
}: {
  children: ReactNode;
  onClick?: () => void;
  kind?: 'pri' | 'warn';
  disabled?: boolean;
  busy?: boolean;
  small?: boolean;
  type?: 'button' | 'submit';
  ariaLabel?: string;
  style?: React.CSSProperties;
}) {
  return (
    <button
      type={type || 'button'}
      className={`btn${kind === 'pri' ? ' pri' : ''}${kind === 'warn' ? ' warn' : ''}${small ? ' sm' : ''}`}
      onClick={onClick}
      disabled={disabled || busy}
      aria-label={ariaLabel}
      style={style}
    >
      {busy ? <><Spin /> Un instant</> : children}
    </button>
  );
}

export const toneColor = (t: Tone) => `var(--${t === 'good' ? 'good' : t === 'warn' ? 'warn' : 'muted'})`;

export function StatTiles({ stats, size = 24 }: { stats: Stat[]; size?: number }) {
  return (
    <section className="grid2 tiles">
      {stats.map((s) => (
        <div className="tile" key={s.l}>
          <span className="lbl">{s.l}</span>
          <span className="fig" style={{ fontSize: size, overflowWrap: 'anywhere' }}>{s.v}</span>
        </div>
      ))}
    </section>
  );
}

export function Bar({ p, warn }: { p: number; warn?: boolean }) {
  const pct = Math.round(Math.max(0, Math.min(1, p)) * 100);
  return (
    <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <i className={warn ? 'w' : ''} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Graphique en barres ou en courbe ; un point touché affiche sa valeur et sa date. */
export function Chart({ s }: { s: Series | null }) {
  const [sel, setSel] = useState<number | null>(null);
  if (!s) return null;
  const vals = s.pts.filter((p) => p.v !== null) as { d: string; v: number }[];
  if (vals.length < 2) return <p className="small muted">Le graphique apparaîtra après quelques jours de données.</p>;

  const W = 320;
  const H = 120;
  const P = 6;
  const mx = s.max ?? (Math.max(...vals.map((p) => p.v), s.goal || 0) * 1.12 || 1);
  const mn = s.min ?? (s.kind === 'line' ? Math.min(...vals.map((p) => p.v), s.goal ?? Infinity) * 0.97 : 0);
  const y = (v: number) => H - P - ((v - mn) / ((mx - mn) || 1)) * (H - 2 * P);
  const n = s.pts.length;
  const step = (W - 2 * P) / Math.max(1, n - (s.kind === 'bar' ? 0 : 1));
  const x = (i: number) => (s.kind === 'bar' ? P + i * step + step / 2 : P + i * step);
  const pts = s.pts.map((p, i) => (p.v === null ? null : [x(i), y(p.v)] as [number, number])).filter(Boolean) as [number, number][];
  let lastIdx = -1;
  for (let i = s.pts.length - 1; i >= 0; i--) {
    if (s.pts[i].v !== null) { lastIdx = i; break; }
  }
  const cur = sel !== null ? s.pts[sel] : lastIdx >= 0 ? s.pts[lastIdx] : null;
  const label = `${s.title} : ${vals.length} valeurs, dernière ${fmtNum(vals.at(-1)!.v)}${s.unit ? ' ' + s.unit : ''}`;

  return (
    <div className="col" style={{ gap: 6 }}>
      <div className="top flat">
        <span className="lbl">{s.title}</span>
        <span className="small">{cur ? `${fmtDate(cur.d)} : ${fmtNum(cur.v)}${s.unit ? ' ' + s.unit : ''}` : ''}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={label} onMouseLeave={() => setSel(null)}>
        <line x1={P} x2={W - P} y1={H - P} y2={H - P} style={{ stroke: 'var(--line)' }} strokeWidth={1} />
        {s.goal && s.goal <= mx && s.goal >= mn ? (
          <g>
            <line x1={P} x2={W - P} y1={y(s.goal)} y2={y(s.goal)} style={{ stroke: 'var(--muted)' }} strokeDasharray="4 4" strokeWidth={1} />
            <text x={W - P} y={y(s.goal) - 4} textAnchor="end" style={{ fill: 'var(--muted)', font: '500 10px Inter, sans-serif' }}>
              {s.goalL} {fmtNum(s.goal)}
            </text>
          </g>
        ) : null}
        {s.kind === 'bar' ? (
          s.pts.map((p, i) =>
            p.v === null ? null : (
              <rect
                key={i}
                x={x(i) - Math.max(1, step * 0.31)}
                y={y(p.v)}
                width={Math.max(2, step * 0.62)}
                height={Math.max(1, H - P - y(p.v))}
                rx={1.5}
                style={{ fill: sel === i ? 'var(--ink)' : 'var(--accent)' }}
              />
            )
          )
        ) : (
          <>
            <polyline
              points={pts.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')}
              fill="none"
              style={{ stroke: 'var(--accent)' }}
              strokeWidth={2}
              strokeLinejoin="round"
            />
            {pts.map((p, i) => (
              <circle key={i} cx={p[0]} cy={p[1]} r={2.5} style={{ fill: 'var(--accent)' }} />
            ))}
          </>
        )}
        {s.pts.map((_p, i) => (
          <rect
            key={'h' + i}
            x={x(i) - step / 2}
            y={0}
            width={step}
            height={H}
            fill="transparent"
            onMouseEnter={() => setSel(i)}
            onClick={() => setSel(i)}
          />
        ))}
      </svg>
      <div className="top flat">
        <span className="small muted">{fmtDate(s.pts[0].d)}</span>
        <span className="small muted">{fmtDate(s.pts[s.pts.length - 1].d)}</span>
      </div>
    </div>
  );
}

export function PeriodPicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div className="row" role="group" aria-label="Période">
      {[7, 30, 90, 365].map((n) => (
        <button key={n} type="button" className={`chip${n === value ? ' on' : ''}`} aria-pressed={n === value} onClick={() => onChange(n)}>
          {n === 365 ? '1 an' : `${n} j`}
        </button>
      ))}
    </div>
  );
}

/** Espace privé : exige le code PIN local si configuré et si la dernière saisie date de plus de 5 min. */
export function Private({ children, what }: { children: ReactNode; what: string }) {
  const [ok, setOk] = useState(() => recentlyAuthed());
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  if (!hasPin() || ok) return <>{children}</>;

  const unlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    const valid = await verifyPin(pin);
    setBusy(false);
    if (valid) {
      setOk(true);
      setPin('');
    } else {
      setErr('Code incorrect.');
    }
  };

  return (
    <form className="card" onSubmit={unlock}>
      <span className="lbl acc">Espace privé</span>
      <p className="soft">{what} est protégé par ton code local.</p>
      <label className="f">
        <span className="lbl">Code PIN</span>
        <input
          type="password"
          inputMode="numeric"
          autoComplete="off"
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          placeholder="4 à 8 chiffres"
        />
      </label>
      {err && <p className="small" style={{ color: 'var(--warn)' }}>{err}</p>}
      <Btn kind="pri" type="submit" busy={busy} disabled={pin.trim().length < 4}>Déverrouiller</Btn>
    </form>
  );
}

export const THEMES: Record<Settings['theme'], { name: string; bg: string; surf: string; ink: string; acc: string; font: string; r: string }> = {
  ivoire: { name: 'Ivoire et champagne', bg: '#f7f3ec', surf: '#fffdf9', ink: '#1f1c18', acc: '#7d6238', font: '"Instrument Serif", Georgia, serif', r: '0' },
  sauge: { name: 'Lin et sauge', bg: '#f3efe6', surf: '#fffcf6', ink: '#26302a', acc: '#4f6a55', font: 'Fraunces, Georgia, serif', r: '10px' },
  clair: { name: 'Blanc et bleu', bg: '#ffffff', surf: '#f4f6f9', ink: '#14213a', acc: '#2f5f9e', font: 'Inter, system-ui, sans-serif', r: '8px' }
};

export function ThemePicker({ value, onChange }: { value: Settings['theme']; onChange: (t: Settings['theme']) => void }) {
  return (
    <div className="themes">
      {(Object.keys(THEMES) as Settings['theme'][]).map((k) => {
        const t = THEMES[k];
        return (
          <button key={k} type="button" className={k === value ? 'on' : ''} aria-pressed={k === value} onClick={() => onChange(k)}>
            <div className="sw" style={{ background: t.bg, color: t.ink }}>
              <span style={{ fontFamily: t.font, fontSize: 22, lineHeight: 1 }}>Aa</span>
              <span style={{ display: 'flex', gap: 4 }}>
                <i style={{ width: 18, height: 18, borderRadius: t.r, background: t.acc }} />
                <i style={{ width: 18, height: 18, borderRadius: t.r, background: t.surf, border: '1px solid rgba(0,0,0,.08)' }} />
              </span>
            </div>
            <div className="nm" style={{ background: t.surf }}>{t.name}</div>
          </button>
        );
      })}
    </div>
  );
}

export function toast(msg: string) {
  window.dispatchEvent(new CustomEvent('toast', { detail: msg }));
}

export function Toast() {
  const [msg, setMsg] = useState('');
  const [show, setShow] = useState(false);
  useEffect(() => {
    let t: number;
    const f = (e: Event) => {
      setMsg((e as CustomEvent).detail);
      setShow(true);
      clearTimeout(t);
      t = window.setTimeout(() => setShow(false), 3200);
    };
    window.addEventListener('toast', f);
    return () => {
      clearTimeout(t);
      window.removeEventListener('toast', f);
    };
  }, []);
  return <div id="toast" className={show ? 'show' : ''} role="status">{msg}</div>;
}

export const MIC = (
  <svg width="20" height="26" viewBox="0 0 12 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
    <rect x="3" y="1" width="6" height="9" rx="3" />
    <path d="M1 8a5 5 0 0 0 10 0M6 13v2" />
  </svg>
);

export const SPK = (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
    <path d="M2 6h3l4-3v10l-4-3H2z" />
    <path d="M11.5 5.5a3.5 3.5 0 0 1 0 5M13 3.5a6 6 0 0 1 0 9" />
  </svg>
);

export const ROMAN = ['I.', 'II.', 'III.', 'IV.', 'V.'];

export function Nav({ path }: { path: string }) {
  const cur = path.split('?')[0].split('#')[0];
  const is = (p: string) => (p === '/' ? cur === '/' : cur.startsWith(p));
  const L: [string, string][] = [
    ['/', 'Accueil'],
    ['/coachs', 'Coachs'],
    ['/dicter', ''],
    ['/objectifs', 'Objectifs'],
    ['/bilan', 'Bilan']
  ];
  return (
    <nav id="nav" aria-label="Navigation principale">
      <div className="in">
        {L.map(([h, l]) =>
          h === '/dicter' ? (
            <A key={h} to={h} className={`mic-tab${is(h) ? ' on' : ''}`} ariaLabel="Dicter ma journée">
              {MIC}
            </A>
          ) : (
            <A key={h} to={h} className={is(h) || (h === '/coachs' && cur.startsWith('/coach/')) ? 'on' : ''}>
              {l}
            </A>
          )
        )}
      </div>
    </nav>
  );
}

export const todayPlus = (n: number) => addDays(ymd(), n);
