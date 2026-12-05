import React, { useState } from 'react';
import { HOW_WE_WORK, DEPARTMENTS } from '../data/curoContent';

export const HowWeWork: React.FC = () => {
  const [activeIdx, setActiveIdx] = useState(0);

  return (
    <section id="method" className="relative py-28 px-6 bg-[#161616] text-[#F0EEF5]">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <span className="we-eyebrow">[ HOW WE WORK ]</span>
            <h2 className="mt-4 font-extrabold tracking-[-0.03em] leading-[1.0] text-[clamp(2rem,4.5vw,3.8rem)]">
              From first workflow to live in weeks<span className="we-accent-dot">.</span>
            </h2>
          </div>

          {/* D - D - O progress indicator */}
          <div className="flex items-center gap-3">
            {HOW_WE_WORK.map((step, idx) => (
              <React.Fragment key={step.num}>
                {idx > 0 && <span className="h-[1px] w-6 bg-white/15" />}
                <button
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  className="flex flex-col items-center gap-1 cursor-pointer"
                >
                  <span className="h-4 flex items-center justify-center text-[11px] font-bold">
                    {idx === activeIdx ? (
                      <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
                    ) : idx < activeIdx ? (
                      <span>{step.letter}</span>
                    ) : (
                      <span className="h-1.5 w-1.5 rounded-full bg-white/25" />
                    )}
                  </span>
                  <span className="text-[8px] uppercase tracking-[0.14em] text-[#8A8A8A]">
                    {step.title}
                  </span>
                </button>
              </React.Fragment>
            ))}
          </div>
        </div>

        {/* 3 ghost-numeral panels */}
        <div className="mt-14 grid grid-cols-1 md:grid-cols-3 gap-6">
          {HOW_WE_WORK.map((step, idx) => (
            <div
              key={step.num}
              onMouseEnter={() => setActiveIdx(idx)}
              className={`relative overflow-hidden rounded-2xl we-glass p-7 transition-colors duration-300 ${
                activeIdx === idx ? 'border-[var(--accent)]/60' : ''
              }`}
            >
              <span
                className="pointer-events-none select-none absolute -right-3 -bottom-6 font-extrabold text-[8rem] leading-none text-white/[0.04]"
                aria-hidden="true"
              >
                {step.num}
              </span>
              <span className="text-[11px] font-bold text-[var(--accent)]">{step.num}</span>
              <h3 className="mt-3 text-xl font-bold text-[#F0EEF5]">{step.title}</h3>
              <p className="mt-3 text-[13px] leading-[1.7] text-[#8A8A8A]">{step.desc}</p>
            </div>
          ))}
        </div>

        {/* Six department glass cards */}
        <div className="mt-16">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <h3 className="text-lg font-bold text-[#F0EEF5]">One platform, every department</h3>
            <span className="text-[11px] uppercase tracking-[0.16em] text-[#8A8A8A]">
              Start with one workflow, one team, one month.
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {DEPARTMENTS.map((dept) => (
              <div
                key={dept.name}
                className="rounded-xl we-glass p-4 hover:border-white/25 transition-colors"
              >
                <div className="text-[13px] font-bold text-[#F0EEF5]">{dept.name}</div>
                <div className="mt-1 text-[11px] font-bold text-[var(--accent)]">{dept.action}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
