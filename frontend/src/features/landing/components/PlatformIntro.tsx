import React, { useEffect, useRef } from 'react';

export const PlatformIntro: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const pc = canvasRef.current;
    if (!pc) return;
    const ctx = pc.getContext('2d');
    if (!ctx) return;

    const rm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let pw = 0;
    let ph = 0;
    let visible = false;
    let raf = 0;

    const pts = Array.from({ length: 380 }, () => ({
      u: Math.random(),
      sp: 0.00035 + Math.random() * 0.0007,
      ph: Math.random() * 6.28,
      sz: 1.4 + Math.random() * 2.4,
      o: Math.random() * 2 - 1,
    }));

    const resize = () => {
      pw = pc.clientWidth;
      ph = pc.clientHeight;
      pc.width = pw * dpr;
      pc.height = ph * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const draw = () => {
      if (!visible) {
        raf = 0;
        return;
      }
      ctx.clearRect(0, 0, pw, ph);
      const n = performance.now();
      const sx = -0.05 * pw;
      const sy = 0.74 * ph;
      const qx = 0.3 * pw;
      const qy = 0.66 * ph;
      const ex = 0.5 * pw;
      const ey = 0.34 * ph;
      ctx.fillStyle = '#17161f';

      pts.forEach((p) => {
        if (!rm) p.u += p.sp * 16;
        if (p.u > 1) p.u -= 1;
        const u = p.u;
        const a = (1 - u) * (1 - u);
        const b = 2 * (1 - u) * u;
        const c = u * u;
        const x = a * sx + b * qx + c * ex;
        const y = a * sy + b * qy + c * ey;
        const j = (1 - u) * 110 * p.o + Math.sin(n / 900 + p.ph) * 9;
        ctx.globalAlpha = u < 0.88 ? 1 : Math.max(0, (1 - u) * 8);
        ctx.fillRect(x + j * 0.45, y + j, p.sz, p.sz);
      });
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(draw);
    };

    const obs = new IntersectionObserver((entries) => {
      visible = entries[0].isIntersecting;
      if (visible && !raf) raf = requestAnimationFrame(draw);
    });
    obs.observe(pc);

    return () => {
      cancelAnimationFrame(raf);
      obs.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <section
      id="platform"
      className="relative py-[clamp(110px,16vw,220px)] px-6 bg-[#f4eee2] text-[#17161f] text-center overflow-hidden"
    >
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true" />
      <div className="relative z-10 mx-auto max-w-[1300px]">
        <span className="we-eyebrow !text-[#55546a]">[ The framework ]</span>

        <h2 className="mt-6 font-extrabold tracking-[-0.06em] leading-none text-[clamp(3rem,10vw,10.5rem)] text-[#17161f]">
          The 5 method<span className="text-[var(--accent)]">.</span>
        </h2>

        <p className="mx-auto mt-8 max-w-[62ch] text-[clamp(15px,1.6vw,19px)] leading-[1.6] text-[#3a3947]">
          Technology moves faster every quarter, and most businesses are stuck between a promising demo and a live workflow. Curo’s five steps close that gap: they take one process from first conversation to daily operations. No theory. No excuses.
        </p>

        <div className="mt-11 text-[clamp(12px,1.5vw,16px)] tracking-[0.2em] font-medium text-[#17161f]">
          DISCOVER &middot; DIAGNOSE &middot; DESIGN &middot; DELIVER &middot;{' '}
          <b className="text-[#d94f00] font-bold">EVOLVE</b>
        </div>
      </div>
    </section>
  );
};
