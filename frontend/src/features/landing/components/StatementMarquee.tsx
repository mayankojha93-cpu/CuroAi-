import React from 'react';

const STATEMENT =
  "YOUR AI DOESN'T HAVE TO BE THE MOST SOPHISTICATED. YOUR WORKFLOWS DON'T HAVE TO BE THE MOST COMPLEX. THEY NEED TO BE LIVE. · ";

export const StatementMarquee: React.FC = () => {
  return (
    <section className="relative py-20 bg-[#161616] overflow-hidden select-none" aria-hidden="true">
      <div className="-rotate-3 scale-105">
        <div className="we-marquee-wrap overflow-hidden py-4">
          <div className="we-marquee-track text-[28px] md:text-[42px] font-extrabold uppercase tracking-[-0.02em] text-[#666666] whitespace-nowrap">
            <span>{STATEMENT}</span>
            <span>{STATEMENT}</span>
          </div>
        </div>
      </div>
    </section>
  );
};
