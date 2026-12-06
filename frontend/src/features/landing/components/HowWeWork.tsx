import React, { useState } from 'react';
import { PRODUCTS } from '../data/curoContent';

export const HowWeWork: React.FC = () => {
  const [activeId, setActiveId] = useState(PRODUCTS[0].id);
  const current = PRODUCTS.find((p) => p.id === activeId) ?? PRODUCTS[0];

  return (
    <section id="services" className="relative py-28 px-6 text-[#f1eff7]">
      <div className="mx-auto max-w-[1300px]">
        <span className="we-eyebrow">[ Services ]</span>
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
            <a
              href="#contact"
              className="mt-7 inline-flex items-center gap-2 min-h-[50px] px-7 rounded-full bg-[var(--accent)] text-[#17161f] font-bold text-[14px] tracking-[0.04em] hover:bg-white transition-colors"
            >
              Talk about {current.title.replace('.', '')} &rarr;
            </a>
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
