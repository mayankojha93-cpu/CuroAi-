import React from 'react';
import { CLIENT_LOGOS } from '../data/curoContent';
import { StatsPill } from './StatsPill';

export const LogoMarquee: React.FC = () => {
  const repeated = [...CLIENT_LOGOS, ...CLIENT_LOGOS];

  return (
    <section id="clients" className="relative py-20 bg-[#161616] border-t border-white/[0.06]">
      <div className="mx-auto max-w-6xl px-6 mb-8 text-center">
        <span className="we-eyebrow">[ OUR CLIENTS · BFSI &amp; ENTERPRISE ]</span>
      </div>

      {/* Edge-faded infinite marquee */}
      <div
        className="we-marquee-wrap overflow-hidden py-6"
        style={{
          WebkitMaskImage: 'linear-gradient(90deg, transparent, #000 12%, #000 88%, transparent)',
          maskImage: 'linear-gradient(90deg, transparent, #000 12%, #000 88%, transparent)',
        }}
      >
        <div className="we-marquee-track items-center gap-14">
          {repeated.map((logo, idx) => (
            <div
              key={`${logo.slug}-${idx}`}
              data-logo-slug={logo.slug}
              className="shrink-0 text-[18px] md:text-[22px] font-extrabold tracking-[-0.03em] text-[#8A8A8A]/70 hover:text-[#F0EEF5] transition-colors duration-300 select-none"
              title={`${logo.name} (${logo.category})`}
            >
              {logo.name}
            </div>
          ))}
        </div>
      </div>

      <StatsPill />
    </section>
  );
};
