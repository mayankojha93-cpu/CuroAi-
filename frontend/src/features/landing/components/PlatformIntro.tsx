import React, { useEffect, useRef, useState } from 'react';

const PRODUCT_NAMES = ['VOICE', 'FLOW', 'DEALER', 'VISION', 'GUIDE', 'PROPENSITY', 'OPEN STACK'];

export const PlatformIntro: React.FC = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [lit, setLit] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) setLit(true);
      },
      { threshold: 0.25 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <section
      id="platform"
      ref={ref}
      className="relative py-28 px-6 bg-[#FAFAFA] text-[#111111]"
    >
      <div className="mx-auto max-w-4xl text-center">
        <span className="we-eyebrow !text-[#666]">[ THE PLATFORM ]</span>

        <h2
          className={`mt-6 font-extrabold tracking-[-0.03em] leading-[1.0] text-[clamp(2.4rem,5.5vw,4.8rem)] transition-colors duration-700 ${
            lit ? 'text-[#111111]' : 'text-[#8A8A8A]'
          }`}
        >
          One platform. Seven products<span className="we-accent-dot">.</span>
        </h2>

        <p className="mx-auto mt-6 max-w-2xl text-[13px] md:text-[14px] leading-[1.7] text-[#555]">
          Enterprises don’t lack AI. They lack deployment. Pilots stall between a promising demo and a live operating workflow.
        </p>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-[11px] font-bold uppercase tracking-[0.18em] text-[#111111]">
          {PRODUCT_NAMES.map((name, idx) => (
            <React.Fragment key={name}>
              {idx > 0 && <span className="text-[#999]">&middot;</span>}
              <span className={idx === PRODUCT_NAMES.length - 1 ? 'text-[var(--accent)]' : ''}>
                {name}
              </span>
            </React.Fragment>
          ))}
        </div>

        {/* 5/7 dots indicator */}
        <div className="mt-10 flex items-center justify-center gap-2" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5, 6].map((dot) => (
            <span
              key={dot}
              className="h-1.5 w-1.5 rounded-full"
              style={{
                backgroundColor: dot < 5 ? 'var(--accent)' : 'rgba(17,17,17,0.18)',
              }}
            />
          ))}
        </div>
      </div>
    </section>
  );
};
