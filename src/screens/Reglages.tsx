import { useEffect, useState } from 'react';
import type { Goals, Kind, LifeMode, RadarSettings } from '../../shared/types';
import { fmtNum, ymd } from '../../shared/format';
import { A, Btn, ThemePicker, Top, toast } from '../components/ui';
import { saveSettings, store, useData } from '../lib/store';
import { budgetState, monthCost, testConnection, usageByFn } from '../lib/ai';
import { disablePin, hasPin, setPin } from '../lib/lock';
import { currentHashAnchor } from '../lib/router';

export default function Reglages() {
  const D = useData();
  const s = D.settings;
  const ai = store.aiConfig;

  const [newName, setNewName] = useState('');
  const [newDays, setNewDays] = useState('30');
  const [apiKey, setApiKey] = useState(ai.apiKey);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [wipe, setWipe] = useState('');
  const [wipeAll, setWipeAll] = useState(false);

  useEffect(() => {
    setApiKey(ai.apiKey);
  }, [ai.apiKey]);

  useEffect(() => {
    const anchor = currentHashAnchor();
    if (anchor) window.setTimeout(() => document.getElementById(anchor)?.scrollIntoView(), 80);
  }, []);

  const goal = (k: keyof Goals, l: string, ph: string) => (
    <label className="f">
      <span className="lbl">{l}</span>
      <input
        key={`g-${k}-${s.goals[k]}`}
        inputMode="decimal"
        defaultValue={s.goals[k]}
        placeholder={ph}
        onBlur={(e) => {
          if (e.target.value.trim() !== s.goals[k]) {
            saveSettings({ goals: { ...s.goals, [k]: e.target.value.trim() } });
            toast('Enregistré.');
          }
        }}
      />
    </label>
  );

  const radarField = (k: keyof RadarSettings, l: string) => (
    <label className="f">
      <span className="lbl">{l}</span>
      <input
        key={`r-${k}-${s.radar[k]}`}
        inputMode="numeric"
        defaultValue={String(s.radar[k])}
        onBlur={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n) && n !== s.radar[k]) {
            saveSettings({ radar: { ...s.radar, [k]: n } });
            toast('Enregistré.');
          }
        }}
      />
    </label>
  );

  const saveApiKey = () => {
    store.setAiConfig({ apiKey: apiKey.trim() });
    setTestMsg('');
    toast(apiKey.trim() ? 'Clé API enregistrée sur cet appareil.' : 'Clé API retirée.');
  };

  const runTest = async () => {
    store.setAiConfig({ apiKey: apiKey.trim() });
    setTesting(true);
    setTestMsg('');
    const res = await testConnection();
    setTesting(false);
    if (!res.ok) {
      setTestMsg(`Échec : ${res.error}`);
      toast('Clé refusée ou réseau indisponible.');
      return;
    }
    if (res.missing.length) {
      setTestMsg(`Clé valide (${res.models.length} modèles disponibles), mais introuvable(s) : ${res.missing.join(', ')}.`);
    } else {
      setTestMsg(`Connexion Anthropic réussie · les 3 modèles configurés sont disponibles.`);
      toast('Connexion IA OK.');
    }
  };

  const savePin = async () => {
    try {
      await setPin(pinInput);
      setPinInput('');
      toast('Verrouillage local par code PIN activé.');
    } catch (e: any) {
      toast(e.message);
    }
  };

  const exportJson = () => {
    const data = store.exportBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `life360-${ymd()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast(`Exporté (${data.records.length} enregistrements, ${data.photos.length} photos).`);
  };

  const importJson = async (f?: File) => {
    if (!f) return;
    try {
      const parsed = JSON.parse(await f.text());
      const n = store.importBackup(parsed);
      toast(`${n} élément${n > 1 ? 's' : ''} importé${n > 1 ? 's' : ''}.`);
    } catch (e: any) {
      toast(e.message || 'Fichier JSON invalide.');
    }
  };

  const purgeKind = (kind: Kind, label: string) => {
    if (wipe !== kind) {
      setWipe(kind);
      window.setTimeout(() => setWipe((cur) => (cur === kind ? '' : cur)), 4000);
      return;
    }
    const n = store.purgeKind(kind);
    toast(`${label} : ${n} élément${n > 1 ? 's' : ''} supprimé${n > 1 ? 's' : ''} définitivement.`);
    setWipe('');
  };

  const cost = monthCost();
  const st = budgetState();
  const byFn = usageByFn();
  const paused = store.pausedRules();

  return (
    <>
      <Top left="Réglages" right={<A to="/" className="lbl link">‹ Accueil</A>} />
      <h1>Réglages</h1>

      <section className="card">
        <span className="lbl">Profil</span>
        <label className="f">
          <span className="lbl">Prénom</span>
          <input key={`name-${s.name}`} defaultValue={s.name} autoComplete="given-name" onBlur={(e) => saveSettings({ name: e.target.value.trim() })} />
        </label>
        <div className="btns">
          <A to="/profil" className="btn">{store.get('profile') ? 'Mon profil de coaching' : 'Faire le questionnaire'}</A>
          <A to="/memoire" className="btn">Ma mémoire</A>
        </div>
      </section>

      <section className="card">
        <span className="lbl">Style</span>
        <ThemePicker value={s.theme} onChange={(theme) => saveSettings({ theme })} />
      </section>

      <section className="card" id="ia">
        <span className="lbl acc">Intelligence artificielle (Anthropic en direct)</span>
        <p className="small muted">Ta clé reste uniquement sur ce téléphone et n'est envoyée qu'à api.anthropic.com.</p>
        <label className="f">
          <span className="lbl">Clé API Anthropic</span>
          <div className="row">
            <input
              type={showKey ? 'text' : 'password'}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="sk-ant-..."
              autoComplete="off"
              spellCheck={false}
            />
            <Btn small onClick={() => setShowKey((v) => !v)}>{showKey ? 'Masquer' : 'Voir'}</Btn>
          </div>
        </label>
        <div className="btns">
          <Btn kind="pri" onClick={saveApiKey}>Enregistrer la clé</Btn>
          <Btn busy={testing} disabled={!apiKey.trim()} onClick={() => void runTest()}>Tester la clé</Btn>
        </div>
        {testMsg && <p className="small" style={{ color: testMsg.startsWith('Échec') ? 'var(--warn)' : 'var(--good)' }}>{testMsg}</p>}

        <div className="top flat">
          <span>Consommation ce mois-ci</span>
          <span className="fig" style={{ fontSize: 20 }}>{fmtNum(cost, 2)} $ / {ai.monthlyCapUsd} $</span>
        </div>
        <div className="bar">
          <i className={st !== 'ok' ? 'w' : ''} style={{ width: `${Math.min(100, ai.monthlyCapUsd > 0 ? (cost / ai.monthlyCapUsd) * 100 : 0)}%` }} />
        </div>
        {st === 'eco' && <p className="small" style={{ color: 'var(--warn)' }}>Plus de 80 % du plafond : modèle rapide partout jusqu'au mois prochain.</p>}
        {st === 'stop' && <p className="small" style={{ color: 'var(--warn)' }}>Plafond atteint : seule la dictée reste active.</p>}
        {byFn.length > 0 && (
          <div className="list">
            {byFn.map((u) => (
              <div className="li" key={u.fn}>
                <span className="grow">{u.fn}</span>
                <span className="small muted">{u.calls} appel{u.calls > 1 ? 's' : ''}</span>
                <span className="small">{fmtNum(u.cost, 3)} $</span>
              </div>
            ))}
          </div>
        )}

        <details>
          <summary className="lbl">Modèles et plafond mensuel</summary>
          <div className="col" style={{ gap: 10, marginTop: 10 }}>
            <label className="f">
              <span className="lbl">Plafond mensuel ($)</span>
              <input
                inputMode="decimal"
                defaultValue={String(ai.monthlyCapUsd)}
                onBlur={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isFinite(n) && n >= 0) {
                    store.setAiConfig({ monthlyCapUsd: n });
                    toast('Plafond enregistré.');
                  }
                }}
              />
            </label>
            <label className="f">
              <span className="lbl">Modèle rapide (dictée, résumés, captures)</span>
              <input
                defaultValue={ai.models.fast}
                onBlur={(e) => { if (e.target.value.trim()) store.setAiConfig({ models: { ...ai.models, fast: e.target.value.trim() } }); }}
              />
            </label>
            <label className="f">
              <span className="lbl">Modèle équilibré (Stratège, briefing, bilan)</span>
              <input
                defaultValue={ai.models.balanced}
                onBlur={(e) => { if (e.target.value.trim()) store.setAiConfig({ models: { ...ai.models, balanced: e.target.value.trim() } }); }}
              />
            </label>
            <label className="f">
              <span className="lbl">Modèle profond (Miroir mensuel)</span>
              <input
                defaultValue={ai.models.deep}
                onBlur={(e) => { if (e.target.value.trim()) store.setAiConfig({ models: { ...ai.models, deep: e.target.value.trim() } }); }}
              />
            </label>
          </div>
        </details>
      </section>

      <section className="card">
        <span className="lbl">Rythme de vie</span>
        <div className="row wrap">
          {(['normal', 'charge', 'vacances', 'malade'] as LifeMode[]).map((m) => (
            <button
              key={m}
              type="button"
              className={`chip${s.mode === m ? ' on' : ''}`}
              aria-pressed={s.mode === m}
              onClick={() => saveSettings({ mode: m, modeUntil: m === 'normal' ? '' : s.modeUntil })}
            >
              {{ normal: 'Normal', charge: 'Chargé', vacances: 'Vacances', malade: 'Malade' }[m]}
            </button>
          ))}
        </div>
        {s.mode !== 'normal' && (
          <label className="f">
            <span className="lbl">Jusqu'au</span>
            <input type="date" defaultValue={s.modeUntil} onChange={(e) => saveSettings({ modeUntil: e.target.value })} />
          </label>
        )}
        <p className="small muted">Tu peux aussi le dire dans une dictée : « je suis en vacances jusqu'au 4 janvier ».</p>
      </section>

      <section className="card" id="objectifs">
        <span className="lbl">Tes objectifs</span>
        <div className="grid2">
          {goal('poidsCible', 'Poids cible (kg)', '100')}
          {goal('cigDepart', 'Cigarettes par jour au départ', '14')}
          {goal('prixPaquet', 'Prix du paquet de 20 (€)', '12')}
          {goal('budget', 'Budget mensuel (€)', '2100')}
          {goal('epargne', 'Épargne visée par mois (€)', '600')}
          {goal('seances', 'Séances de sport par semaine', '3')}
          {goal('ecranMax', 'Écran max par jour (min)', '150')}
        </div>
      </section>

      <section className="card" id="cercle">
        <span className="lbl">Cercle proche</span>
        <p className="small muted">Les personnes dont tu ne veux pas t'éloigner. Le radar te prévient quand le délai est dépassé.</p>
        {s.circle.length > 0 && (
          <div className="list">
            {s.circle.map((c) => (
              <div className="li" key={c.name}>
                <span className="grow">{c.name}</span>
                <span className="small muted">tous les {c.days} j</span>
                <Btn small ariaLabel={`Retirer ${c.name}`} onClick={() => saveSettings({ circle: s.circle.filter((x) => x.name !== c.name) })}>×</Btn>
              </div>
            ))}
          </div>
        )}
        <div className="row">
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Prénom" />
          <input value={newDays} onChange={(e) => setNewDays(e.target.value)} inputMode="numeric" style={{ maxWidth: 80 }} aria-label="Jours" />
          <Btn
            small
            onClick={() => {
              const n = newName.trim();
              if (!n) return;
              saveSettings({ circle: [...s.circle.filter((x) => x.name.toLowerCase() !== n.toLowerCase()), { name: n, days: Number(newDays) || 30 }] });
              setNewName('');
            }}
          >
            Ajouter
          </Btn>
        </div>
      </section>

      <section className="card">
        <span className="lbl">Rituels, voix et Life Radar</span>
        <div className="grid2">
          <label className="f">
            <span className="lbl">Briefing du matin</span>
            <input type="time" defaultValue={s.morning} onChange={(e) => saveSettings({ morning: e.target.value })} />
          </label>
          <label className="f">
            <span className="lbl">Dictée du soir</span>
            <input type="time" defaultValue={s.evening} onChange={(e) => saveSettings({ evening: e.target.value })} />
          </label>
        </div>
        <label className="row check">
          <input type="checkbox" checked={s.notifications} onChange={(e) => saveSettings({ notifications: e.target.checked })} />
          <span>Afficher les alertes du Life Radar à l'accueil</span>
        </label>
        <label className="row check">
          <input type="checkbox" checked={s.voice} onChange={(e) => saveSettings({ voice: e.target.checked })} />
          <span>Le Stratège me répond à voix haute</span>
        </label>
        {paused.length > 0 && (
          <div className="col" style={{ gap: 6 }}>
            <span className="lbl">Règles mises en pause (ignorées 3 fois)</span>
            <div className="row wrap">
              {paused.map((r) => (
                <Btn key={r} small onClick={() => { store.unpauseRule(r); toast(`Règle ${r} réactivée.`); }}>Réactiver {r}</Btn>
              ))}
            </div>
          </div>
        )}
        <details>
          <summary className="lbl">Seuils du radar</summary>
          <div className="grid2" style={{ marginTop: 10 }}>
            {radarField('sportDays', 'Jours sans sport')}
            {radarField('budgetPct', 'Budget consommé (%)')}
            {radarField('budgetBeforeDay', 'Avant le (jour du mois)')}
            {radarField('contactDays', 'Jours sans contact')}
            {radarField('sleepHours', 'Nuit courte (h)')}
            {radarField('maxAlerts', 'Alertes à afficher')}
          </div>
        </details>
      </section>

      <section className="card">
        <span className="lbl">Confidentialité et verrouillage local</span>
        <p className="small muted">
          {hasPin()
            ? 'Un code PIN local protège le déverrouillage après inactivité et tes espaces privés (Stratège, journal, mémoire, photos), y compris hors ligne.'
            : 'Ajoute un code PIN (4 à 8 chiffres) si tu veux verrouiller automatiquement l’application et protéger tes espaces privés, même sans réseau.'}
        </p>
        <div className="row">
          <input
            type="password"
            inputMode="numeric"
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            placeholder={hasPin() ? 'Nouveau PIN (4-8 chiffres)' : 'Choisir un PIN (4-8 chiffres)'}
          />
          <Btn small onClick={() => void savePin()} disabled={pinInput.trim().length < 4}>
            {hasPin() ? 'Changer' : 'Activer'}
          </Btn>
        </div>
        {hasPin() && (
          <>
            <label className="f">
              <span className="lbl">Verrouillage après (minutes en arrière-plan)</span>
              <input
                inputMode="numeric"
                defaultValue={String(s.lockMinutes)}
                onBlur={(e) => saveSettings({ lockMinutes: Math.max(1, Number(e.target.value) || 5) })}
              />
            </label>
            <Btn small kind="warn" onClick={() => { disablePin(); toast('Code PIN désactivé.'); }}>Désactiver le code PIN</Btn>
          </>
        )}
      </section>

      <section className="card">
        <span className="lbl">Tes données (stockées sur cet appareil)</span>
        <p className="small muted">
          {D.entries.length} saisies · {D.dictations.length} dictées · {D.challenges.length} défis · {D.photoCount} photos · stockage 100 % local
        </p>
        <div className="btns">
          <Btn onClick={exportJson}>Exporter JSON (V3)</Btn>
          <label className="btn">
            Importer (V3 ou V2)
            <input type="file" accept="application/json,.json" className="sr" onChange={(e) => { void importJson(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
        </div>
        <p className="small muted">Pense à exporter régulièrement un fichier JSON : tu pourras aussi le réimporter si tu installes le serveur V3 plus tard.</p>

        <div className="row wrap">
          <Btn small onClick={() => { store.loadDemoData(); toast("Données d'exemple chargées."); }}>Charger des données d'exemple</Btn>
          <Btn
            small
            kind="warn"
            onClick={async () => {
              if (!wipeAll) {
                setWipeAll(true);
                window.setTimeout(() => setWipeAll(false), 4000);
                return;
              }
              await store.clearAllData(true);
              setWipeAll(false);
              toast('Toutes les données ont été effacées (ta clé IA est conservée).');
            }}
          >
            {wipeAll ? 'Confirmer : tout effacer' : 'Effacer toutes les données'}
          </Btn>
        </div>

        <span className="lbl">Suppression définitive par catégorie</span>
        <div className="row wrap">
          {([
            ['dictation', 'Dictées'],
            ['message', 'Conversations'],
            ['memory', 'Mémoire']
          ] as [Kind, string][]).map(([k, l]) => (
            <Btn key={k} small kind="warn" onClick={() => purgeKind(k, l)}>
              {wipe === k ? `Confirmer : ${l.toLowerCase()}` : l}
            </Btn>
          ))}
        </div>
      </section>
    </>
  );
}
