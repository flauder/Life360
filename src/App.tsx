import { useEffect, useRef, useState } from 'react';
import type { Settings } from '../shared/types';
import { ymd } from '../shared/format';
import { match, navigate, usePath } from './lib/router';
import { saveSettings, settingsOf, store, useStoreVersion } from './lib/store';
import { clearAuth, hasPin } from './lib/lock';
import { Nav, Toast } from './components/ui';
import { LockScreen, Onboarding } from './screens/Onboarding';
import Home from './screens/Home';
import Coachs from './screens/Coachs';
import Coach from './screens/Coach';
import Dicter from './screens/Dicter';
import Objectifs from './screens/Objectifs';
import Bilan from './screens/Bilan';
import Stratege from './screens/Stratege';
import Profil from './screens/Profil';
import Memoire from './screens/Memoire';
import Reglages from './screens/Reglages';

type Phase = 'loading' | 'onboarding' | 'locked' | 'ready' | 'error';

export default function App() {
  const [phase, setPhase] = useState<Phase>('loading');
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const path = usePath();
  useStoreVersion();
  const hiddenAt = useRef(0);
  const theme: Settings['theme'] = settingsOf().theme;

  useEffect(() => {
    document.body.dataset.theme = theme;
    const bg = getComputedStyle(document.body).getPropertyValue('--bg').trim() || '#f7f3ec';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
  }, [theme, phase]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await store.init();
      } catch {
        // IndexedDB indisponible (navigation privée stricte, stockage bloqué) : on l'explique au lieu de rester sur « Chargement… ».
        if (active) setPhase('error');
        return;
      }
      if (!active) return;
      void store.requestPersistence();
      // Fin automatique d'un mode de vie daté
      const s = settingsOf();
      if (s.mode !== 'normal' && s.modeUntil && s.modeUntil < ymd()) {
        saveSettings({ mode: 'normal', modeUntil: '' });
      }
      if (!store.onboarded) setPhase('onboarding');
      else if (hasPin()) setPhase('locked');
      else setPhase('ready');
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    const onPageHide = () => { void store.flush(); };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);

  useEffect(() => {
    if (phase !== 'ready') return;
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt.current = Date.now();
        void store.flush();
        return;
      }
      const lockMs = (settingsOf().lockMinutes || 5) * 60_000;
      if (hasPin() && hiddenAt.current && Date.now() - hiddenAt.current > lockMs) {
        clearAuth();
        setPhase('locked');
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [phase]);

  if (phase === 'loading') {
    return <main id="app"><p className="soft">Chargement…</p></main>;
  }

  if (phase === 'error') {
    return (
      <main id="app">
        <h1>Stockage local indisponible.</h1>
        <p className="soft">LIFE 360 garde tes données sur cet appareil, mais le navigateur bloque le stockage (navigation privée ou autorisations). Ouvre l'application dans une fenêtre normale puis recharge.</p>
        <div className="btns"><button type="button" className="btn pri" onClick={() => location.reload()}>Recharger</button></div>
      </main>
    );
  }

  if (phase === 'onboarding') {
    return (
      <>
        <Onboarding
          onDone={({ name, theme: t, apiKey, demo }) => {
            saveSettings({ name, theme: t });
            if (apiKey) store.setAiConfig({ apiKey });
            if (demo) store.loadDemoData();
            store.completeOnboarding();
            setPhase('ready');
            navigate(demo ? '/' : '/profil', true);
          }}
        />
        <Toast />
      </>
    );
  }

  if (phase === 'locked') {
    return (
      <>
        <LockScreen onDone={() => { hiddenAt.current = 0; setPhase('ready'); }} />
        <Toast />
      </>
    );
  }

  const p = path.split('?')[0].split('#')[0];
  let screen: JSX.Element;
  let m: Record<string, string> | null;
  if (p === '/') screen = <Home online={online} />;
  else if (p === '/coachs') screen = <Coachs />;
  else if ((m = match(p, '/coach/:id'))) screen = <Coach key={m.id} id={m.id} />;
  else if (p === '/dicter') screen = <Dicter online={online} />;
  else if (p === '/objectifs') screen = <Objectifs />;
  else if (p === '/bilan') screen = <Bilan />;
  else if (p === '/stratege') screen = <Stratege />;
  else if (p === '/profil') screen = <Profil />;
  else if (p === '/memoire') screen = <Memoire />;
  else if (p === '/reglages') screen = <Reglages />;
  else screen = <Home online={online} />;

  return (
    <>
      <main id="app">{screen}</main>
      <Nav path={path} />
      <Toast />
    </>
  );
}
