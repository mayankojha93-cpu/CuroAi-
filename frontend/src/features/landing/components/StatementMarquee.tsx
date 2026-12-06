import React, { useEffect, useRef } from 'react';

export const StatementMarquee: React.FC = () => {
  const bdRef = useRef<HTMLDivElement>(null);
  const bandRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;

    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (!bandRef.current || !bdRef.current) return;
        const r = bandRef.current.getBoundingClientRect();
        bdRef.current.style.transform = `translateX(${r.top * -0.6 + 200}px) rotate(-4deg)`;
      });
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  const line = (
    <>
      YOUR AI DOESN’T HAVE TO BE THE BIGGEST. YOUR PROCESSES DON’T HAVE TO BE THE MOST COMPLEX. THEY HAVE TO BE{' '}
      <b className="text-[var(--accent)]">RIGHT.</b> &nbsp;
    </>
  );

  return (
    <section ref={bandRef} className="relative py-36 overflow-hidden select-none" aria-hidden="true">
      <div
        ref={bdRef}
        className="whitespace-nowrap font-extrabold tracking-[-0.04em] text-[clamp(34px,6.2vw,108px)] text-white/[0.17] w-max will-change-transform -rotate-4"
      >
        {line}
        {line}
      </div>
    </section>
  );
};
