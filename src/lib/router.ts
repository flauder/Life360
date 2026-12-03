/* Routeur minimaliste : gère la racine (/), un sous-dossier GitHub Pages (/mon-repo/), et le mode file:// (hash). */
import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());

const useHash = () => location.protocol === 'file:';
const BASE = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');

export function withBase(to: string): string {
  const target = to.startsWith('/') ? to : '/' + to;
  if (useHash()) return '#' + target;
  return BASE ? `${BASE}${target}` : target;
}

function readPath(): string {
  if (useHash()) {
    const h = location.hash.slice(1);
    return h.startsWith('/') ? h : '/';
  }
  let p = location.pathname || '/';
  if (BASE && (p === BASE || p.startsWith(BASE + '/'))) {
    p = p.slice(BASE.length) || '/';
  }
  return p + location.search;
}

window.addEventListener('popstate', emit);
window.addEventListener('hashchange', emit);

export function navigate(to: string, replace = false) {
  const target = to.startsWith('/') ? to : '/' + to;
  if (target === readPath()) return;
  if (useHash()) {
    if (replace) location.replace('#' + target);
    else location.hash = target;
  } else {
    const full = withBase(target);
    if (replace) history.replaceState(null, '', full);
    else history.pushState(null, '', full);
  }
  window.scrollTo(0, 0);
  emit();
}

export function usePath() {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    readPath
  );
}

export function match(path: string, pattern: string): Record<string, string> | null {
  const clean = path.split('?')[0].split('#')[0];
  const p = clean.split('/').filter(Boolean);
  const q = pattern.split('/').filter(Boolean);
  if (p.length !== q.length) return null;
  const out: Record<string, string> = {};
  for (let i = 0; i < q.length; i++) {
    if (q[i].startsWith(':')) out[q[i].slice(1)] = decodeURIComponent(p[i]);
    else if (q[i] !== p[i]) return null;
  }
  return out;
}

export const query = (k: string) => {
  const raw = readPath();
  const idx = raw.indexOf('?');
  if (idx < 0) return null;
  return new URLSearchParams(raw.slice(idx + 1).split('#')[0]).get(k);
};

export const currentHashAnchor = () => {
  if (useHash()) return '';
  return location.hash ? location.hash.slice(1) : '';
};
