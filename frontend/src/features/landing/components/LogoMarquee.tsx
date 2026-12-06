import React from 'react';
import { CLIENT_LOGOS } from '../data/curoContent';

export const LogoMarquee: React.FC = () => {
  const repeated = [...CLIENT_LOGOS, ...CLIENT_LOGOS];

  return (
    <section id="clients" className="relative py-6 border-y border-white/[0.13]">
      <div className="we-marquee-wrap overflow-hidden py-3">
        <div className="we-marquee-track items-center gap-[60px]">
          {repeated.map((logo, idx) => (
            <span
              key={`${logo.slug}-${idx}`}
              className="shrink-0 text-[18px] font-bold text-[#8f8da3] hover:text-[#f1eff7] transition-colors select-none"
            >
              {logo.name}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
};
