import React, { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { PRODUCTS } from '../data/curoContent';

interface HowWeWorkProps {
  initialProductId?: string;
  onBackHome?: () => void;
  onTalkAbout?: () => void;
}

export const HowWeWork: React.FC<HowWeWorkProps> = ({
  initialProductId,
  onBackHome,
  onTalkAbout,
}) => {
  const [activeId, setActiveId] = useState(initialProductId || PRODUCTS[0].id);

  useEffect(() => {
    if (initialProductId && PRODUCTS.some((p) => p.id === initialProductId)) {
      setActiveId(initialProductId);
    }
  }, [initialProductId]);

  const current = PRODUCTS.find((p) => p.id === activeId) ?? PRODUCTS[0];

  return (
    <section id="services" className="relative min-h-[calc(100vh-140px)] pt-32 pb-24 px-6 text-[#f1eff7]">
      <div className="mx-auto max-w-[1300px]">
        {onBackHome && (
          <button
            type="button"
            onClick={onBackHome}
            className="mb-8 inline-flex items-center gap-2 rounded-full border border-white/[0.14] bg-white/[0.03] px-4 py-2 text-[11px] uppercase tracking-[0.14em] text-[#a9a7bb] hover:text-[#f1eff7] hover:border-white/30 transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Home</span>
          </button>
        )}

        <div>
          <span className="we-eyebrow">[ Services ]</span>
        </div>
        <h2 className="mt-5 font-extrabold tracking-[-0.06em] leading-none text-[clamp(2.5rem,7vw,6.8rem)]">
          One platform.<br />Seven products<span className="text-[var(--accent)]">.</span>
        </h2>
        <p className="mt-6 max-w-[56ch] text-[14px] leading-[1.7] text-[#a9a7bb]">
          Start with the product that fixes your costliest workflow. Each connects to your ERP, CRM, WhatsApp and telephony.
        </p>

        {/* Pill tabs */}
        <div
          role="tablist"
          aria-label="Curo products"
          className="mt-10 flex flex-wrap gap-2 pb-5 border-b border-white/[0.13]"
        >
          {PRODUCTS.map((p) => {
            const selected = p.id === activeId;
            return (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveId(p.id)}
                className={`px-4 py-2.5 rounded-full border text-[13px] font-bold transition-colors cursor-pointer ${
                  selected
                    ? 'bg-[var(--accent)] border-[var(--accent)] text-[#17161f]'
                    : 'border-white/[0.13] text-[#a9a7bb] hover:text-white hover:border-white/40'
                }`}
              >
                {p.title.replace('.', '')}
              </button>
            );
          })}
        </div>

        {/* Active product two-column panel */}
        <div
          id={`product-${current.id}`}
          key={current.id}
          className="mt-12 grid grid-cols-1 lg:grid-cols-[1.1fr_0.9fr] gap-12 items-start"
        >
          <div>
            <h3 className="font-extrabold tracking-[-0.05em] leading-none text-[clamp(2rem,5vw,4.4rem)] text-[#f1eff7]">
              {current.title.replace('.', '')}
              <span className="text-[var(--accent)]">.</span>
            </h3>
            <p className="mt-4 font-bold text-[15px] text-[var(--accent)]">{current.tagline}</p>
            <p className="mt-4 text-[14px] leading-[1.7] text-[#a9a7bb] max-w-[52ch]">
              {current.bullets[0]}. {current.bullets[1]}.
            </p>
            <button
              type="button"
              onClick={() => {
                if (onTalkAbout) {
                  onTalkAbout();
                } else {
                  window.location.hash = '#contact';
                }
              }}
              className="mt-7 inline-flex items-center gap-2 min-h-[50px] px-7 rounded-full bg-[var(--accent)] text-[#17161f] font-bold text-[14px] tracking-[0.04em] hover:bg-white transition-colors cursor-pointer"
            >
              Talk about {current.title.replace('.', '')} &rarr;
            </button>
          </div>

          <ul className="grid gap-3">
            {current.bullets.map((b) => (
              <li
                key={b}
                className="rounded-[14px] border border-white/[0.13] bg-white/[0.03] px-5 py-4 text-[14px] text-[#f1eff7]"
              >
                {b}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
};
