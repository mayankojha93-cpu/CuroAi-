import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, Menu, X, Calendar } from 'lucide-react';
import { MegaMenu, type MenuKey } from './MegaMenu';
import { MagneticButton } from './MagneticButton';
import { MOTION } from '../motion/config';

interface FloatingNavProps {
  onNavigate: (hash: string) => void;
  onFocusAudit: () => void;
  onLogin: () => void;
}

export const FloatingNav: React.FC<FloatingNavProps> = ({
  onNavigate,
  onFocusAudit,
  onLogin,
}) => {
  const [hidden, setHidden] = useState(false);
  const [activeMenu, setActiveMenu] = useState<MenuKey>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const lastYRef = useRef(0);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      if (y > 140 && y > lastYRef.current + 6) {
        setHidden(true);
        setActiveMenu(null);
      } else if (y < lastYRef.current - 6 || y < 80) {
        setHidden(false);
      }
      lastYRef.current = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <>
      <header
        className={`fixed left-1/2 top-5 z-50 -translate-x-1/2 w-[min(860px,calc(100vw-24px))] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          hidden ? '-translate-y-24 opacity-0 pointer-events-none' : 'translate-y-0 opacity-100'
        }`}
      >
        <nav
          aria-label="Primary"
          className="rounded-full bg-[#1A191C]/85 border border-white/[0.12] backdrop-blur-xl px-6 py-2.5 flex items-center justify-between gap-4 shadow-[0_16px_40px_-14px_rgba(0,0,0,0.75)]"
        >
          {/* Left: curoAI + 5 individually hover-animated dots */}
          <button
            type="button"
            onClick={() => onNavigate('#hero')}
            className="flex flex-col items-start text-left shrink-0 cursor-pointer"
          >
            <span className="text-[13px] font-extrabold tracking-tight text-[#F0EEF5] leading-none">
              curo<span className="text-[var(--accent)]">AI</span>
            </span>
            <span className="mt-1 flex items-center gap-[2px]" aria-hidden="true">
              {[0, 1, 2, 3, 4].map((idx) => (
                <span
                  key={idx}
                  className="px-[2.5px] py-1 -my-1 inline-flex items-center justify-center group/dot"
                >
                  <span
                    className={`h-1 w-1 rounded-full transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover/dot:-translate-y-1.5 group-hover/dot:scale-[1.75] ${
                      idx === 4
                        ? 'group-hover/dot:shadow-[0_0_10px_rgba(255,106,19,0.85)]'
                        : 'group-hover/dot:shadow-[0_0_8px_rgba(240,238,245,0.7)]'
                    }`}
                    style={{
                      backgroundColor: idx === 4 ? 'var(--accent)' : '#F0EEF5',
                    }}
                  />
                </span>
              ))}
            </span>
          </button>

          {/* Center: uppercase mono links (desktop) */}
          <ul className="hidden md:flex items-center gap-3.5 text-[10.5px] uppercase tracking-[0.14em] text-[#8A8A8A]">
            <li>
              <button
                type="button"
                onMouseEnter={() => setActiveMenu('products')}
                onClick={() => setActiveMenu(activeMenu === 'products' ? null : 'products')}
                className="hover:text-[#F0EEF5] transition-colors cursor-pointer"
              >
                PRODUCTS▾
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => onNavigate('#method')}
                className="hover:text-[#F0EEF5] transition-colors cursor-pointer"
              >
                METHOD
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => onNavigate('#clients')}
                className="hover:text-[#F0EEF5] transition-colors cursor-pointer"
              >
                CLIENTS
              </button>
            </li>
            <li>
              <button
                type="button"
                onMouseEnter={() => setActiveMenu('results')}
                onClick={() => setActiveMenu(activeMenu === 'results' ? null : 'results')}
                className="hover:text-[#F0EEF5] transition-colors cursor-pointer"
              >
                RESULTS▾
              </button>
            </li>
            <li>
              <button
                type="button"
                onMouseEnter={() => setActiveMenu('more')}
                onClick={() => setActiveMenu(activeMenu === 'more' ? null : 'more')}
                className="hover:text-[#F0EEF5] transition-colors cursor-pointer"
              >
                MORE▾
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => onNavigate('#contact')}
                className="hover:text-[#F0EEF5] transition-colors cursor-pointer"
              >
                CONTACT
              </button>
            </li>
          </ul>

          {/* Right: search + book a demo + mobile burger */}
          <div className="flex items-center gap-2 shrink-0 whitespace-nowrap">
            <button
              type="button"
              onClick={onFocusAudit}
              aria-label="Search workflow audit"
              className="hidden sm:grid place-items-center h-7 w-7 rounded-full text-[#8A8A8A] hover:text-[#F0EEF5] hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
            >
              <Search className="h-3.5 w-3.5" />
            </button>

            <MagneticButton
              onClick={() => onNavigate('#contact')}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-white hover:brightness-110 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Calendar className="h-3 w-3 shrink-0" />
              <span>book a demo</span>
            </MagneticButton>

            <button
              type="button"
              onClick={onLogin}
              className="hidden sm:inline-flex text-[10px] uppercase tracking-[0.14em] text-[#8A8A8A] hover:text-[#F0EEF5] px-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              login
            </button>

            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="md:hidden grid place-items-center h-8 w-8 rounded-full we-glass text-[#F0EEF5]"
            >
              <Menu className="h-4 w-4" />
            </button>
          </div>
        </nav>
      </header>

      <MegaMenu
        activeMenu={activeMenu}
        onNavigate={onNavigate}
        onClose={() => setActiveMenu(null)}
        onLogin={onLogin}
      />

      {/* Mobile full-screen menu */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25, ease: MOTION.ease }}
            className="fixed inset-0 z-[80] bg-[#161616]/95 backdrop-blur-xl p-6 flex flex-col justify-between"
          >
            <div className="flex items-center justify-between">
              <span className="text-base font-extrabold text-[#F0EEF5]">
                curo ai<span className="text-[var(--accent)]">.</span>
              </span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close menu"
                className="grid place-items-center h-9 w-9 rounded-full we-glass text-[#F0EEF5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-col gap-5 text-2xl font-bold tracking-tight text-[#F0EEF5]">
              {[
                { label: '01 · Products', href: '#platform' },
                { label: '02 · Method', href: '#method' },
                { label: '03 · Clients', href: '#clients' },
                { label: '04 · Audit Tool', href: '#audit' },
                { label: '05 · Contact', href: '#contact' },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onNavigate(item.href);
                  }}
                  className="text-left hover:text-[var(--accent)] transition-colors"
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onNavigate('#contact');
                }}
                className="flex-1 rounded-full bg-[var(--accent)] py-3 text-xs font-bold uppercase tracking-[0.15em] text-white"
              >
                book a demo
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onLogin();
                }}
                className="rounded-full we-glass px-5 py-3 text-xs font-bold uppercase tracking-[0.15em] text-[#F0EEF5]"
              >
                Sign in
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
