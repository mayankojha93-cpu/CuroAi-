import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MOTION } from '../motion/config';

interface PreloaderProps {
  onDone: () => void;
}

const STEPS = ['DISCOVER', 'DEPLOY', 'OPTIMIZE'] as const;

export const Preloader: React.FC<PreloaderProps> = ({ onDone }) => {
  const [pct, setPct] = useState(0);
  const [visible, setVisible] = useState(() => {
    if (typeof window === 'undefined') return false;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    return !sessionStorage.getItem('curo_preloader_seen');
  });

  useEffect(() => {
    if (!visible) {
      onDone();
      return;
    }

    const start = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / MOTION.preloaderDurationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(eased * 100);
      setPct(next);

      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        sessionStorage.setItem('curo_preloader_seen', '1');
        window.setTimeout(() => {
          setVisible(false);
          onDone();
        }, 240);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [visible, onDone]);

  const padded = String(pct).padStart(3, '0');

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#161616] select-none"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.55, ease: MOTION.ease } }}
          aria-hidden="true"
        >
          <div className="flex items-baseline font-extrabold tracking-tighter leading-none text-[clamp(4.5rem,12vw,8rem)]">
            <span className="text-[#F0EEF5] tabular-nums">{padded}</span>
            <span className="text-[#8A8A8A]">%</span>
          </div>

          <div className="mt-8 flex items-center gap-6">
            {STEPS.map((label, idx) => {
              const threshold = idx === 0 ? 15 : idx === 1 ? 55 : 95;
              const lit = pct >= threshold;
              const isFinal = idx === 2 && lit;
              return (
                <div key={label} className="flex items-center gap-2">
                  <span
                    className="h-2 w-2 rounded-full transition-colors duration-300"
                    style={{
                      backgroundColor: isFinal
                        ? 'var(--accent)'
                        : lit
                        ? '#F0EEF5'
                        : 'rgba(255,255,255,0.16)',
                    }}
                  />
                  <span
                    className="text-[10px] tracking-[0.2em] uppercase transition-colors duration-300"
                    style={{ color: lit ? '#F0EEF5' : '#8A8A8A' }}
                  >
                    {label}
                  </span>
                </div>
              );
            })}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
