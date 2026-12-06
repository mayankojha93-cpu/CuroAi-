import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

export const CookieBar: React.FC = () => {
  const [choice, setChoice] = useState<string | null>(() => {
    if (typeof window === 'undefined') return 'accepted';
    return localStorage.getItem('curo_cookie_consent');
  });

  const handleSet = (val: 'accepted' | 'rejected') => {
    localStorage.setItem('curo_cookie_consent', val);
    setChoice(val);
  };

  return (
    <AnimatePresence>
      {!choice && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 20 }}
          className="fixed bottom-4 left-1/2 z-40 -translate-x-1/2 w-[min(560px,calc(100vw-24px))] we-glass-dark rounded-full px-4 py-2.5 flex items-center justify-between gap-3 shadow-2xl"
        >
          <p className="text-[11px] text-[#8A8A8A] leading-snug">
            We use essential cookies to improve experience.{' '}
            <a href="#footer" className="underline text-[#F0EEF5] hover:text-[var(--accent)]">
              Privacy policy
            </a>
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleSet('rejected')}
              className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#8A8A8A] hover:text-[#F0EEF5] cursor-pointer"
            >
              REJECT
            </button>
            <button
              type="button"
              onClick={() => handleSet('accepted')}
              className="rounded-full bg-[var(--accent)] px-3.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-white hover:brightness-110 cursor-pointer"
            >
              ACCEPT
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
