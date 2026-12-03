import { useState } from 'react';
import type { Settings } from '../../shared/types';
import { Btn, ThemePicker, Top } from '../components/ui';
import { pinLockRemainingMs, verifyPin } from '../lib/lock';

/** Première visite : prénom, thème, clé Anthropic (optionnelle) ou mode démo immédiat. */
export function Onboarding({
  onDone
}: {
  onDone: (opts: { name: string; theme: Settings['theme']; apiKey: string; demo: boolean }) => void;
}) {
  const [name, setName] = useState('');
  const [theme, setTheme] = useState<Settings['theme']>('ivoire');
  const [apiKey, setApiKey] = useState('');

  return (
    <main id="app">
      <Top left="Life 360" right={<span className="lbl">PWA locale</span>} />
      <div className="col" style={{ gap: 8 }}>
        <h1>Un seul cerveau.<br /><span className="it">Toute ta vie.</span></h1>
        <p className="soft">
          Raconte ta journée à voix haute. LIFE 360 range tout chez douze coachs, et le Stratège t'aide à garder le cap — 100 % sur ton téléphone, sans serveur.
        </p>
      </div>

      <section className="card">
        <label className="f">
          <span className="lbl">Ton prénom</span>
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" placeholder="Ex. : Xavier" />
        </label>

        <div className="col" style={{ gap: 8 }}>
          <span className="lbl">Choisis ton style</span>
          <ThemePicker
            value={theme}
            onChange={(t) => {
              setTheme(t);
              document.body.dataset.theme = t;
            }}
          />
        </div>

        <label className="f">
          <span className="lbl">Clé API Anthropic (facultatif pour commencer)</span>
          <input
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            placeholder="sk-ant-..."
          />
        </label>
        <p className="small muted">
          Ta clé reste stockée uniquement dans cet appareil et n'est envoyée qu'à Anthropic. Tu peux aussi l'ajouter plus tard dans Réglages.
        </p>

        <div className="btns">
          <Btn
            kind="pri"
            onClick={() => onDone({ name: name.trim(), theme, apiKey: apiKey.trim(), demo: false })}
          >
            Commencer
          </Btn>
          <Btn
            onClick={() => onDone({ name: name.trim() || 'Xavier', theme, apiKey: apiKey.trim(), demo: true })}
          >
            Tester avec des données d'exemple
          </Btn>
        </div>
      </section>

      <p className="small muted">
        Toutes tes données vivent dans ton navigateur (IndexedDB) et peuvent être exportées à tout moment au format JSON compatible avec le serveur LIFE 360 V3.
      </p>
    </main>
  );
}

/** Verrouillage local par code PIN (fonctionne 100 % hors ligne). */
export function LockScreen({ onDone }: { onDone: () => void }) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    const ok = await verifyPin(pin);
    setBusy(false);
    if (ok) {
      setPin('');
      onDone();
    } else {
      const wait = pinLockRemainingMs();
      setErr(wait > 0 ? `Trop d'essais. Réessaie dans ${wait >= 60_000 ? Math.ceil(wait / 60_000) + ' min' : Math.ceil(wait / 1000) + ' s'}.` : 'Code incorrect.');
      setPin('');
    }
  };

  return (
    <main id="app">
      <Top left="Life 360" right={<span className="lbl">Verrouillé</span>} />
      <h1>Application verrouillée.</h1>
      <p className="soft">Saisis ton code local pour reprendre (fonctionne même hors ligne).</p>
      <form className="card" onSubmit={submit}>
        <label className="f">
          <span className="lbl">Code PIN</span>
          <input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="4 à 8 chiffres"
          />
        </label>
        {err && <p className="small" role="alert" style={{ color: 'var(--warn)' }}>{err}</p>}
        <Btn kind="pri" type="submit" busy={busy} disabled={pin.trim().length < 4}>Déverrouiller</Btn>
      </form>
    </main>
  );
}
