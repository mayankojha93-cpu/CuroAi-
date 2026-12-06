import { useEffect, useState, useCallback } from 'react';
import { MOTION } from './config';

const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#@%&*';

export function useScrambleText(target: string, trigger = true) {
  const [display, setDisplay] = useState(target);

  const runScramble = useCallback(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDisplay(target);
      return () => {};
    }

    let step = 0;
    const totalSteps = Math.max(target.length, MOTION.scrambleIterations);
    const id = window.setInterval(() => {
      step += 1;
      const revealedCount = Math.floor((step / totalSteps) * target.length);
      const next = target
        .split('')
        .map((ch, idx) => {
          if (ch === ' ' || ch === '·' || ch === '[' || ch === ']' || ch === '●') return ch;
          if (idx < revealedCount) return target[idx];
          return CHARS[Math.floor(Math.random() * CHARS.length)];
        })
        .join('');
      setDisplay(next);
      if (step >= totalSteps) {
        window.clearInterval(id);
        setDisplay(target);
      }
    }, MOTION.scrambleIntervalMs);

    return () => window.clearInterval(id);
  }, [target]);

  useEffect(() => {
    if (!trigger) return;
    return runScramble();
  }, [trigger, runScramble]);

  return { display, triggerScramble: runScramble };
}
