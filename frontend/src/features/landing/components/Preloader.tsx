import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MOTION } from '../motion/config';

interface PreloaderProps {
  onDone: () => void;
}

const STEPS = ['DISCOVER', 'DIAGNOSE', 'DESIGN', 'DELIVER', 'EVOLVE'] as const;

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
        }, 220);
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
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-12 bg-[#111018] select-none"
          initial={{ y: 0 }}
          exit={{ y: '-101%', transition: { duration: 0.9, ease: [0.77, 0, 0.18, 1] } }}
          aria-hidden="true"
        >
          <div className="flex items-baseline font-extrabold tracking-[-0.05em] leading-none text-[clamp(80px,19vw,210px)]">
            <span className="text-[#f1eff7] tabular-nums">{padded}</span>
            <span className="text-[#6b697a]">%</span>
          </div>

          <div className="flex flex-wrap justify-center gap-6 md:gap-12 px-4">
            {STEPS.map((label, idx) => {
              const lit = pct >= ((idx + 1) / 5 - 0.04) * 100;
              const isFinal = idx === STEPS.length - 1 && lit;
              return (
                <div key={label} className="grid justify-items-center gap-3">
                  <span
                    className="h-2.5 w-2.5 rounded-full transition-colors duration-300"
                    style={{
                      backgroundColor: isFinal
                        ? 'var(--accent)'
                        : lit
                        ? '#ffffff'
                        : '#444255',
                    }}
                  />
                  <span
                    className="text-[11px] tracking-[0.2em] uppercase transition-colors duration-300"
                    style={{ color: isFinal ? 'var(--accent)' : lit ? '#ffffff' : '#6b697a' }}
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
