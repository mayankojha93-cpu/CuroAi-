import React from 'react';
import { GlobeCanvas } from './GlobeCanvas';
import { SplitText } from '../motion/splitText';
import { useScrambleText } from '../motion/scramble';

interface HeroProps {
  ready: boolean;
  scrollY: number;
  onScrollDown: () => void;
}

export const Hero: React.FC<HeroProps> = ({ ready, scrollY, onScrollDown }) => {
  const statusTag = useScrambleText('● ONLINE · GURUGRAM HQ', ready);
  const titleOffset = Math.min(scrollY * 0.14, 70);

  return (
    <section
      id="hero"
      className="relative min-h-[100svh] w-full flex flex-col justify-end overflow-hidden bg-[#161616] px-6 pb-16 pt-28"
    >
      <GlobeCanvas />

      {/* Floating glass tag */}
      <div className="relative z-10 mx-auto mb-auto mt-10">
        <div className="we-glass rounded-full px-3.5 py-1.5 inline-flex items-center gap-2 text-[10px] tracking-[0.2em] uppercase text-[#F0EEF5]">
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)] animate-pulse" />
          <span>{statusTag.display}</span>
        </div>
      </div>

      {/* Foreground H1 overlapping lower globe */}
      <div
        className="relative z-10 mx-auto w-full max-w-6xl text-center pointer-events-none"
        style={{ transform: `translateY(${-titleOffset}px)` }}
      >
        <h1 className="font-extrabold tracking-[-0.03em] leading-[1.0] text-[clamp(2.8rem,7vw,6.4rem)] text-[#F0EEF5]">
          <SplitText text="AI that actually gets deployed." mode="chars" accentPeriod inView={ready} />
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-[13px] md:text-[14px] leading-[1.7] text-[#8A8A8A]">
          Enterprise AI for voice, workflow, credit and documents. Live in weeks, not months.
        </p>
      </div>

      {/* Bottom-left scroll pill */}
      <div className="relative z-10 mt-10 flex items-center justify-between max-w-6xl mx-auto w-full">
        <button
          type="button"
          onClick={onScrollDown}
          className="we-glass rounded-full px-3.5 py-1.5 text-[10px] uppercase tracking-[0.2em] text-[#8A8A8A] hover:text-[#F0EEF5] transition-colors cursor-pointer"
        >
          scroll &darr;
        </button>
        <span className="text-[10px] uppercase tracking-[0.2em] text-[#8A8A8A] hidden sm:inline">
          [ DRAG VOICE SPHERE TO INTERACT ]
        </span>
      </div>
    </section>
  );
};
