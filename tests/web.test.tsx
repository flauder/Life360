/* Tests de rendu et d'interaction de tous les écrans de la PWA autonome. */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { store } from '../src/lib/store';
import { clearAuth, disablePin, setPin } from '../src/lib/lock';
import { COACHES } from '../shared/coaches';
import Home from '../src/screens/Home';
import Coachs from '../src/screens/Coachs';
import Coach from '../src/screens/Coach';
import Dicter from '../src/screens/Dicter';
import Objectifs from '../src/screens/Objectifs';
import Bilan from '../src/screens/Bilan';
import Stratege from '../src/screens/Stratege';
import Profil from '../src/screens/Profil';
import Memoire from '../src/screens/Memoire';
import Reglages from '../src/screens/Reglages';
import { LockScreen, Onboarding } from '../src/screens/Onboarding';

beforeEach(async () => {
  (window as any).scrollTo = () => {};
  (Element.prototype as any).scrollIntoView = () => {};
  await store.clearAllData(false);
  disablePin();
  store.loadDemoData();
});

afterEach(() => {
  cleanup();
});

describe('écrans PWA', () => {
  it('Onboarding et LockScreen se rendent proprement', () => {
    render(<Onboarding onDone={() => {}} />);
    expect(screen.getByText(/Toute ta vie/)).toBeTruthy();
    cleanup();
    render(<LockScreen onDone={() => {}} />);
    expect(screen.getByText(/Application verrouillée/)).toBeTruthy();
  });

  it('Accueil : briefing, alertes Life Radar interactives, échéances et tuiles', () => {
    render(<Home online={true} />);
    expect(screen.getByText(/Journée à alléger/)).toBeTruthy();
    expect(screen.getByText(/Life Radar/)).toBeTruthy();
    expect(screen.getAllByText(/Envoyer le devis final/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/R-03 · Promesse pour demain/)).toBeTruthy();

    // Ignorer la première alerte radar (R-03) la retire immédiatement
    const ignoreBtns = screen.getAllByText('Ignorer');
    fireEvent.click(ignoreBtns[0]);
    expect(screen.queryByText(/R-03 · Promesse pour demain/)).toBeNull();
  });

  it('Coachs et les 12 pages de coach', () => {
    render(<Coachs />);
    expect(screen.getAllByRole('link').length).toBeGreaterThanOrEqual(12);
    cleanup();
    for (const c of COACHES) {
      render(<Coach id={c.id} />);
      expect(screen.getAllByText(c.name).length).toBeGreaterThan(0);
      cleanup();
    }
  });

  it('Dictée, Objectifs, Bilan, Stratège, Profil, Mémoire, Réglages', () => {
    for (const C of [Dicter, Objectifs, Bilan, Stratege, Profil, Memoire, Reglages]) {
      render(<C />);
      cleanup();
    }
  });

  it('ajout manuel depuis une page de coach', () => {
    render(<Coach id="sport" />);
    fireEvent.change(screen.getByLabelText('Libellé'), { target: { value: 'Vélo' } });
    fireEvent.change(screen.getByLabelText('Durée (min)'), { target: { value: '45' } });
    fireEvent.submit(screen.getByText('Ajouter').closest('form')!);
    expect(store.list<any>('entry').some((e) => e.label === 'Vélo' && e.value === 45)).toBe(true);
  });

  it('décision arrivée à date de revue proposée à la clôture', () => {
    render(<Objectifs />);
    expect(screen.getByText(/à revoir/)).toBeTruthy();
  });

  it('protège Stratège et les dictées récentes par le code PIN local lorsqu’il est actif', async () => {
    await setPin('1234');
    clearAuth();
    render(<Stratege />);
    expect(screen.getByText(/Espace privé/)).toBeTruthy();
    expect(screen.queryByText(/Parle-moi/)).toBeNull();
    cleanup();

    render(<Dicter online={true} />);
    expect(screen.getByText(/Tes dictées récentes est protégé/)).toBeTruthy();
  });
});
