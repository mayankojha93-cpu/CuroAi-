import React, { useState } from 'react';
import { PROOF_CARDS } from '../data/curoContent';

interface ProofMarquee3DProps {
  onSelectProduct: (targetId: string) => void;
}

export const ProofMarquee3D: React.FC<ProofMarquee3DProps> = ({ onSelectProduct }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const repeated = [...PROOF_CARDS, ...PROOF_CARDS];

  const handleCardMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const card = e.currentTarget;
    const r = card.getBoundingClientRect();
    const rx = ((e.clientY - r.top) / r.height - 0.5) * -8;
    const ry = ((e.clientX - r.left) / r.width - 0.5) * 10;
    card.style.transform = `perspective(900px) rotateX(${rx}deg) rotateY(${ry}deg) translateZ(14px)`;
  };

  const handleCardLeave = (e: React.MouseEvent<HTMLDivElement>) => {
    e.currentTarget.style.transform = '';
  };

  return (
    <section id="proof" className="relative py-24 bg-[#161616] overflow-hidden">
      <div className="mx-auto max-w-6xl px-6 mb-10 flex items-center justify-between">
        <span className="we-eyebrow">[ VERIFIED TRACK RECORD ]</span>
        <span className="text-[11px] text-[#8A8A8A] hidden sm:inline">
          HOVER TO PAUSE &middot; CLICK TO INSPECT MODULE
        </span>
      </div>

      <div
        className="we-marquee-wrap overflow-hidden py-8"
        style={{ perspective: '1200px' }}
      >
        <div className="we-marquee-track items-center gap-6 px-4">
          {repeated.map((item, idx) => {
            const isCenterish = idx % 3 === 1;
            const isDim = hoveredIdx !== null && hoveredIdx !== idx;
            return (
              <div
                key={`${item.id}-${idx}`}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={(e) => {
                  setHoveredIdx(null);
                  handleCardLeave(e);
                }}
                onMouseMove={handleCardMove}
                onClick={() => onSelectProduct(item.targetId)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectProduct(item.targetId);
                  }
                }}
                className={`we-group w-[320px] md:w-[360px] shrink-0 rounded-2xl we-glass p-6 cursor-pointer transition-all duration-300 ${
                  isCenterish ? '-translate-y-2 border-white/15' : 'translate-y-1'
                } ${isDim ? 'opacity-60' : 'opacity-100'}`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-[0.2em] text-[#8A8A8A] flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                    TRACK RECORD
                  </span>
                  <span className="text-[10px] font-bold text-[var(--accent)] tracking-widest">
                    {item.metric}
                  </span>
                </div>

                <p className="mt-4 text-[13px] italic leading-[1.65] text-[#F0EEF5] line-clamp-3 min-h-[64px]">
                  “{item.statement}”
                </p>

                <div className="mt-4 text-[10.5px] font-bold uppercase tracking-[0.16em] text-[var(--accent)]">
                  READ MORE <span className="we-arrow-nudge">&rarr;</span>
                </div>

                <div className="mt-5 pt-4 border-t border-white/[0.08] flex items-center gap-2.5 text-[11px] text-[#8A8A8A]">
                  <span className="h-6 w-6 rounded-full bg-white/[0.07] grid place-items-center text-[10px] font-bold text-[#F0EEF5]">
                    {item.product.slice(0, 1)}
                  </span>
                  <span>{item.product} &middot; {item.metric}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
