import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

export const InkTransition: React.FC = () => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const pathRef = useRef<SVGPathElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const path = pathRef.current;
    if (!wrap || !path) return;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      path.setAttribute('d', 'M-80,0 L1520,0 L1520,400 L-80,400 Z');
      return;
    }

    const state = { p: 0 };
    const tween = gsap.to(state, {
      p: 1,
      ease: 'none',
      scrollTrigger: {
        trigger: wrap,
        start: 'top bottom',
        end: 'bottom 35%',
        scrub: 0.4,
      },
      onUpdate: () => {
        const y = 300 * (1 - state.p) - 20;
        const w1 = 68 * Math.sin(state.p * Math.PI);
        const w2 = 46 * Math.cos(state.p * Math.PI * 1.4);
        path.setAttribute(
          'd',
          `M-80,${y} C240,${y - w1} 520,${y + w2} 760,${y - w2 * 0.9} C1040,${y + w1} 1280,${y - w1 * 0.7} 1520,${y} L1520,420 L-80,420 Z`
        );
      },
    });

    return () => {
      tween.scrollTrigger?.kill();
      tween.kill();
    };
  }, []);

  return (
    <div
      ref={wrapRef}
      className="relative h-56 md:h-72 w-full bg-[#161616] overflow-hidden -mb-1"
      aria-hidden="true"
    >
      <svg className="w-full h-full block" viewBox="0 0 1440 320" preserveAspectRatio="none">
        <defs>
          <filter id="curo-ink-goo" x="-10%" y="-20%" width="120%" height="140%">
            <feTurbulence type="fractalNoise" baseFrequency="0.014" numOctaves="2" result="noise" />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale="26" />
          </filter>
        </defs>
        <path
          ref={pathRef}
          filter="url(#curo-ink-goo)"
          fill="#FAFAFA"
          d="M-80,260 C240,200 520,290 760,210 C1040,150 1280,230 1520,250 L1520,420 L-80,420 Z"
        />
      </svg>
      {/* Solid bottom overlap so displacement never exposes dark bg at the seam */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-[#FAFAFA]" />
    </div>
  );
};
