import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { PRODUCTS } from '../data/curoContent';
import { MOTION } from '../motion/config';

export type MenuKey = 'products' | 'results' | 'more' | null;

interface MegaMenuProps {
  activeMenu: MenuKey;
  onNavigate: (hash: string) => void;
  onClose: () => void;
  onLogin: () => void;
}

export const MegaMenu: React.FC<MegaMenuProps> = ({ activeMenu, onNavigate, onClose, onLogin }) => {
  const groupA = PRODUCTS.slice(0, 4);
  const groupB = PRODUCTS.slice(4);

  return (
    <AnimatePresence>
      {activeMenu && (
        <motion.div
          key={activeMenu}
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.25, ease: MOTION.ease }}
          className="fixed left-1/2 top-[76px] z-40 w-[min(780px,calc(100vw-32px))] -translate-x-1/2 rounded-2xl we-glass-dark p-6 shadow-2xl"
          onMouseLeave={onClose}
        >
          {activeMenu === 'products' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <div className="we-eyebrow mb-3">[ CORE EXECUTION ]</div>
                <div className="space-y-2">
                  {groupA.map((p, idx) => (
                    <motion.button
                      key={p.id}
                      type="button"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.04, duration: 0.25 }}
                      onClick={() => {
                        onNavigate(`#product-${p.id}`);
                        onClose();
                      }}
                      className="we-group w-full text-left rounded-xl p-2.5 hover:bg-white/[0.04] transition-colors flex items-start justify-between gap-3"
                    >
                      <div>
                        <div className="text-[12px] font-bold text-[#F0EEF5] flex items-center gap-2">
                          <span className="text-[10px] text-[var(--accent)]">{p.num}</span>
                          {p.title.replace('.', '')}
                        </div>
                        <p className="text-[11px] text-[#8A8A8A] mt-0.5 leading-snug">{p.tagline}</p>
                      </div>
                      <span className="we-arrow-nudge text-[var(--accent)] text-xs">&rarr;</span>
                    </motion.button>
                  ))}
                </div>
              </div>

              <div>
                <div className="we-eyebrow mb-3">[ INTELLIGENCE &amp; INFRA ]</div>
                <div className="space-y-2">
                  {groupB.map((p, idx) => (
                    <motion.button
                      key={p.id}
                      type="button"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: (idx + 4) * 0.04, duration: 0.25 }}
                      onClick={() => {
                        onNavigate(`#product-${p.id}`);
                        onClose();
                      }}
                      className="we-group w-full text-left rounded-xl p-2.5 hover:bg-white/[0.04] transition-colors flex items-start justify-between gap-3"
                    >
                      <div>
                        <div className="text-[12px] font-bold text-[#F0EEF5] flex items-center gap-2">
                          <span className="text-[10px] text-[var(--accent)]">{p.num}</span>
                          {p.title.replace('.', '')}
                        </div>
                        <p className="text-[11px] text-[#8A8A8A] mt-0.5 leading-snug">{p.tagline}</p>
                      </div>
                      <span className="we-arrow-nudge text-[var(--accent)] text-xs">&rarr;</span>
                    </motion.button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeMenu === 'results' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                { title: '650K Calls in 4 Weeks', sub: 'Hindi, Gujarati & Marathi campaigns', href: '#proof' },
                { title: '<3 Min Document Bundle', sub: '17 mixed docs sorted & checked', href: '#proof' },
                { title: 'BFSI & Enterprise Clients', sub: 'SBI, ICICI, HSBC, Airtel & more', href: '#clients' },
              ].map((item, idx) => (
                <motion.button
                  key={item.title}
                  type="button"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.05 }}
                  onClick={() => {
                    onNavigate(item.href);
                    onClose();
                  }}
                  className="we-group text-left rounded-xl p-4 we-glass hover:border-white/20 transition-colors"
                >
                  <div className="text-[12px] font-bold text-[#F0EEF5]">{item.title}</div>
                  <div className="text-[11px] text-[#8A8A8A] mt-1">{item.sub}</div>
                  <div className="text-[10px] text-[var(--accent)] mt-3 uppercase tracking-widest">
                    View <span className="we-arrow-nudge">&rarr;</span>
                  </div>
                </motion.button>
              ))}
            </div>
          )}

          {activeMenu === 'more' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                { title: 'How We Work', sub: 'Discover · Deploy · Optimize in weeks', action: () => onNavigate('#method') },
                { title: 'Interactive Audit', sub: "Name what's stuck in pilot", action: () => onNavigate('#audit') },
                { title: 'Client Console', sub: 'Sign in to Curo operations', action: onLogin },
              ].map((item, idx) => (
                <motion.button
                  key={item.title}
                  type="button"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.05 }}
                  onClick={() => {
                    item.action();
                    onClose();
                  }}
                  className="we-group text-left rounded-xl p-4 we-glass hover:border-white/20 transition-colors"
                >
                  <div className="text-[12px] font-bold text-[#F0EEF5]">{item.title}</div>
                  <div className="text-[11px] text-[#8A8A8A] mt-1">{item.sub}</div>
                  <div className="text-[10px] text-[var(--accent)] mt-3 uppercase tracking-widest">
                    Open <span className="we-arrow-nudge">&rarr;</span>
                  </div>
                </motion.button>
              ))}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};
