import { Component, type ReactNode } from 'react';
import { store } from '../lib/store';

/** Filet de sécurité global : évite l'écran blanc et laisse l'utilisateur sauvegarder ses données avant de recharger. */
export function downloadBackup() {
  const blob = new Blob([JSON.stringify(store.exportBackup())], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `life360-secours-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    // Les données sont déjà en IndexedDB ; on force quand même une écriture avant tout rechargement.
    void store.flush();
    console.error('LIFE 360 — erreur inattendue :', error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main id="app">
        <h1>Oups, un souci est survenu.</h1>
        <p className="soft">Tes données restent enregistrées sur cet appareil. Recharge l'application ; si le problème revient, exporte d'abord une sauvegarde.</p>
        <p className="small soft">{this.state.error.message}</p>
        <div className="btns">
          <button type="button" className="btn pri" onClick={() => location.reload()}>Recharger</button>
          <button type="button" className="btn" onClick={downloadBackup}>Exporter une sauvegarde</button>
        </div>
      </main>
    );
  }
}
