import React, { useEffect, useState } from 'react';
import { GlobeCanvas } from './GlobeCanvas';
import { SplitText } from '../motion/splitText';
import { useScrambleText } from '../motion/scramble';

interface HeroProps {
  ready: boolean;
  scrollY: number;
  onScrollDown: () => void;
  onNavigate?: (hash: string) => void;
}

const HERO_CITIES = [
  { city: 'DELHI', tz: 'Asia/Kolkata', pos: 'lg:left-[8%] lg:top-[30%]', delay: '' },
  { city: 'LONDON', tz: 'Europe/London', pos: 'lg:right-[9%] lg:top-[28%]', delay: '[animation-delay:1.2s]' },
  { city: 'NEW YORK', tz: 'America/New_York', pos: 'lg:left-[5%] lg:top-[58%]', delay: '[animation-delay:2.4s]' },
  { city: 'SINGAPORE', tz: 'Asia/Singapore', pos: 'lg:right-[6%] lg:top-[56%]', delay: '[animation-delay:0.8s]' },
  { city: 'TOKYO', tz: 'Asia/Tokyo', pos: 'lg:left-[14%] lg:bottom-[14%]', delay: '[animation-delay:1.9s]' },
  { city: 'SYDNEY', tz: 'Australia/Sydney', pos: 'lg:right-[13%] lg:bottom-[15%]', delay: '[animation-delay:2.9s]' },
];

export const Hero: React.FC<HeroProps> = ({ ready, scrollY, onScrollDown, onNavigate }) => {
  const statusTag = useScrambleText('DELHI · INDIA', ready);
  const titleOffset = Math.min(scrollY * 0.1, 50);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const fmtTime = (tz: string) =>
    new Intl.DateTimeFormat('en-IN', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(now);

  return (
    <>
      {/* 1. Global Sphere Hero Canvas */}
      <section
        id="hero"
        className="relative h-[92svh] min-h-[540px] w-full flex flex-col justify-between overflow-hidden px-6 pb-10 pt-28"
      >
        <GlobeCanvas />

        <div className="relative z-10 mx-auto mt-4 flex flex-col items-center gap-3">
          <div className="we-glass rounded-full px-3.5 py-1.5 inline-flex items-center gap-2 text-[11px] tracking-[0.14em] uppercase text-[#f1eff7]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)] animate-pulse" />
            <span>{statusTag.display}</span>
          </div>
        </div>

        {/* Floating live city timestamps spread across the Hero */}
        <div className="relative z-10 mt-4 flex flex-wrap items-center justify-center gap-2 lg:mt-0 lg:pointer-events-none lg:absolute lg:inset-0">
          {HERO_CITIES.map((c) => (
            <div
              key={c.city}
              className={`we-glass we-float-slow rounded-full px-3 py-1.5 inline-flex items-center gap-1.5 text-[10px] tracking-[0.14em] uppercase text-[#f1eff7] lg:absolute ${c.pos} ${c.delay}`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
              <span>{c.city}</span>
              <span className="text-[#8f8da3] tabular-nums">{fmtTime(c.tz)}</span>
            </div>
          ))}
        </div>

        <div className="relative z-10 mt-auto flex items-center justify-between max-w-6xl mx-auto w-full">
          <button
            type="button"
            onClick={onScrollDown}
            className="we-glass rounded-full px-3.5 py-1.5 text-[10px] uppercase tracking-[0.2em] text-[#8f8da3] hover:text-[#f1eff7] transition-colors cursor-pointer"
          >
            scroll &darr;
          </button>
          <span className="text-[10px] uppercase tracking-[0.2em] text-[#8f8da3] hidden sm:inline">
            [ DRAG GLOBE TO EXPLORE ]
          </span>
        </div>
      </section>

      {/* Title & CTAs matching index.html */}
      <section
        className="relative py-12 md:py-20 px-6"
        style={{ transform: `translateY(${-titleOffset * 0.3}px)` }}
      >
        <div className="mx-auto max-w-[1300px]">
          <h1 className="font-extrabold tracking-[-0.06em] leading-[0.95] text-[clamp(3rem,9vw,9.5rem)] text-[#f1eff7]">
            <SplitText text="Your AI" mode="chars" inView={ready} />
            <br />
            <SplitText text="partner" mode="chars" inView={ready} />
            <span
              className="inline-block w-[0.16em] h-[0.16em] bg-[var(--accent)] ml-[0.04em] align-baseline"
              aria-hidden="true"
            />
          </h1>

          <p className="mt-8 max-w-[58ch] text-[clamp(15px,1.6vw,19px)] leading-[1.6] text-[#a9a7bb]">
            Voice agents, workflows and document AI that move from a promising demo to daily operations. In Hindi, Gujarati, Marathi and more. Built for Indian enterprises.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate?.('#contact')}
              className="inline-flex items-center gap-2.5 min-h-[50px] px-7 rounded-full bg-[var(--accent)] border border-[var(--accent)] text-[#17161f] font-bold text-[14px] tracking-[0.04em] hover:bg-white hover:border-white transition-colors cursor-pointer"
            >
              Book a working session
            </button>
            <button
              type="button"
              onClick={() => onNavigate?.('#services')}
              className="inline-flex items-center gap-2.5 min-h-[50px] px-7 rounded-full border border-white/15 text-[#f1eff7] font-bold text-[14px] tracking-[0.04em] hover:border-white transition-colors cursor-pointer"
            >
              Explore services
            </button>
          </div>
        </div>
      </section>
    </>
  );
};
