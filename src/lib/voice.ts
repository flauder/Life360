/* Dictée vocale (Web Speech API) et lecture à voix haute avec vrai callback onEnd (mode mains libres fiable). */
import { useCallback, useEffect, useRef, useState } from 'react';

const SR: any = typeof window !== 'undefined' ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null;
export const canDictate = !!SR;

export function useDictation(opts: { onFinal?: (text: string) => void; autoStopMs?: number } = {}) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [text, setText] = useState('');
  const rec = useRef<any>(null);
  const base = useRef('');
  const finalText = useRef('');
  const silence = useRef<number | undefined>();
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const stop = useCallback(() => {
    clearTimeout(silence.current);
    try {
      rec.current?.stop();
    } catch {
      /* déjà arrêtée */
    }
  }, []);

  const start = useCallback((initial = '') => {
    if (!SR) return false;
    alerted = false;
    if (rec.current) {
      stop();
      return true;
    }
    const r = new SR();
    rec.current = r;
    r.lang = 'fr-FR';
    r.continuous = true;
    r.interimResults = true;
    base.current = initial.trim();
    finalText.current = '';

    r.onresult = (ev: any) => {
      let fin = '';
      let inter = '';
      for (let i = 0; i < ev.results.length; i++) {
        const x = ev.results[i];
        if (x.isFinal) fin += x[0].transcript + ' ';
        else inter += x[0].transcript;
      }
      finalText.current = fin;
      const t = `${base.current} ${fin}`.replace(/\s+/g, ' ').trim();
      setText(t);
      setInterim(inter);
      if (optsRef.current.autoStopMs) {
        clearTimeout(silence.current);
        silence.current = window.setTimeout(stop, optsRef.current.autoStopMs);
      }
    };

    r.onerror = (ev: any) => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        alertOnce('Micro refusé : autorise-le dans les réglages de ton navigateur.');
      }
    };

    r.onend = () => {
      rec.current = null;
      setListening(false);
      setInterim('');
      clearTimeout(silence.current);
      const t = `${base.current} ${finalText.current}`.replace(/\s+/g, ' ').trim();
      if (optsRef.current.onFinal && finalText.current.trim()) optsRef.current.onFinal(t);
    };

    try {
      r.start();
      setListening(true);
      return true;
    } catch {
      rec.current = null;
      return false;
    }
  }, [stop]);

  useEffect(() => () => stop(), [stop]);
  return { listening, interim, text, setText, start, stop };
}

let alerted = false;
function alertOnce(msg: string) {
  if (!alerted) {
    alerted = true;
    window.dispatchEvent(new CustomEvent('toast', { detail: msg }));
  }
}

export function speak(text: string, onEnd?: () => void) {
  if (!('speechSynthesis' in window) || !text) {
    onEnd?.();
    return;
  }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'fr-FR';
  const v = speechSynthesis.getVoices().find((x) => /^fr/i.test(x.lang));
  if (v) u.voice = v;
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    onEnd?.();
  };
  u.onend = finish;
  u.onerror = finish;
  speechSynthesis.speak(u);
}

export const stopSpeaking = () => {
  if ('speechSynthesis' in window) speechSynthesis.cancel();
};
