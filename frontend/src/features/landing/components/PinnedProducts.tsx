import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { PRODUCTS, type ProductSpec } from '../data/curoContent';

gsap.registerPlugin(ScrollTrigger);

const ProductMock: React.FC<{
  type: ProductSpec['mockType'];
  darkText: boolean;
}> = ({ type, darkText }) => {
  const [frozen, setFrozen] = useState<Record<string, boolean>>({ 'Gupta & Sons': true });
  const [sortedByScore, setSortedByScore] = useState(true);
  const [bundled, setBundled] = useState(false);
  const [activeModel, setActiveModel] = useState<'Llama-3.3-70B' | 'Qwen-2.5-72B' | 'Mistral-Large'>('Llama-3.3-70B');

  const cardBg = darkText ? 'bg-black/[0.04] border-black/10 text-[#111]' : 'bg-white/[0.04] border-white/10 text-[#F0EEF5]';
  const mutedCls = darkText ? 'text-[#555]' : 'text-[#8A8A8A]';

  return (
    <div className={`rounded-2xl border p-5 backdrop-blur-md ${cardBg}`}>
      <div className="flex items-center justify-between mb-4">
        <span className={`text-[9.5px] uppercase tracking-[0.2em] ${mutedCls}`}>
          [ ILLUSTRATIVE DEMO DATA ]
        </span>
        <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
      </div>

      {type === 'voice' && (
        <div className="space-y-2 text-[11px]">
          {[
            { tag: 'ORDER', text: 'Rajesh Kirana, Lucknow · ₹4,200 · Hindi' },
            { tag: 'PROMISE', text: 'Mehta Traders, Surat · ₹3.24L · Gujarati' },
            { tag: 'ESCALATE', text: 'Gupta & Sons, Kanpur · Disputed · Hindi' },
            { tag: 'ORDER', text: 'Narayan Kirana, Pune · ₹8,640 · Marathi' },
          ].map((r, i) => (
            <div key={i} className="flex items-center justify-between gap-2 rounded-lg border border-current/10 px-3 py-2">
              <span className="text-[9px] font-bold text-[var(--accent)]">{r.tag}</span>
              <span className="truncate flex-1">{r.text}</span>
            </div>
          ))}
        </div>
      )}

      {type === 'flow' && (
        <div className="space-y-3 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            {['Upload CSV', 'Policy Check', 'ERP Balance', 'Voice Call'].map((node, i) => (
              <React.Fragment key={node}>
                <div className="rounded-lg border border-current/15 px-2.5 py-2 text-center text-[10px] font-bold flex-1">
                  {node}
                </div>
                {i < 3 && <span className="text-[var(--accent)] animate-pulse">&rarr;</span>}
              </React.Fragment>
            ))}
          </div>
          <div className={`text-[10.5px] rounded-lg border border-current/10 p-2.5 ${mutedCls}`}>
            Rules sit in code. Disputes route to human specialist.
          </div>
        </div>
      )}

      {type === 'dealer' && (
        <div className="space-y-2 text-[11px]">
          {[
            { name: 'Sharma Distributors', used: '₹12.42L', overdue: '₹3.24L' },
            { name: 'Mehta Traders', used: '₹6.2L', overdue: '₹0' },
            { name: 'Gupta & Sons', used: '₹9.8L', overdue: '₹4.8L' },
          ].map((d) => {
            const isF = !!frozen[d.name];
            return (
              <div key={d.name} className="flex items-center justify-between gap-2 rounded-lg border border-current/10 px-3 py-2">
                <div>
                  <div className="font-bold">{d.name}</div>
                  <div className={`text-[10px] ${mutedCls}`}>Used {d.used} · Overdue {d.overdue}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setFrozen((prev) => ({ ...prev, [d.name]: !prev[d.name] }))}
                  className={`rounded-full px-3 py-1 text-[9.5px] font-bold uppercase tracking-wider cursor-pointer ${
                    isF ? 'bg-[var(--accent)] text-white' : 'border border-current/25'
                  }`}
                >
                  {isF ? 'Unfreeze' : 'Freeze'}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {type === 'vision' && (
        <div className="space-y-3 text-[11px]">
          <div className="flex flex-wrap gap-1.5">
            {Array.from({ length: 17 }).map((_, i) => (
              <span
                key={i}
                className={`rounded px-2 py-0.5 text-[9.5px] border transition-all duration-300 ${
                  bundled ? 'bg-[var(--accent)] text-white border-transparent' : 'border-current/15'
                }`}
              >
                DOC-{String(i + 1).padStart(2, '0')}
              </span>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setBundled((b) => !b)}
            className="rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-white cursor-pointer"
          >
            {bundled ? 'Checked in <3 min ✓' : 'Run 17-doc bundle check'}
          </button>
        </div>
      )}

      {type === 'guide' && (
        <div className="space-y-2.5 text-[11px]">
          <div className="rounded-lg border border-current/10 p-2.5">
            <span className="text-[9px] font-bold text-[var(--accent)]">AI GUIDE · 02:14 AM</span>
            <p className="mt-1">Based on your PAN &amp; salary slab, you qualify for direct mutual fund onboarding.</p>
          </div>
          <div className={`text-[10px] ${mutedCls}`}>Grounded in your knowledge base · Voice &amp; Text</div>
        </div>
      )}

      {type === 'propensity' && (
        <div className="space-y-2 text-[11px]">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setSortedByScore((s) => !s)}
              className="text-[9.5px] uppercase tracking-wider text-[var(--accent)] font-bold cursor-pointer"
            >
              {sortedByScore ? 'Sorted by intent ↓' : 'Sort by intent'}
            </button>
          </div>
          {(sortedByScore
            ? [
                { lead: 'Lead #409 · Sector 62', score: 94 },
                { lead: 'Lead #118 · Gurgaon', score: 87 },
                { lead: 'Lead #271 · Noida', score: 42 },
              ]
            : [
                { lead: 'Lead #271 · Noida', score: 42 },
                { lead: 'Lead #118 · Gurgaon', score: 87 },
                { lead: 'Lead #409 · Sector 62', score: 94 },
              ]
          ).map((l) => (
            <div key={l.lead} className="flex items-center justify-between rounded-lg border border-current/10 px-3 py-2">
              <span>{l.lead}</span>
              <span className="font-bold text-[var(--accent)]">{l.score}%</span>
            </div>
          ))}
        </div>
      )}

      {type === 'openstack' && (
        <div className="space-y-3 text-[11px]">
          <div className="flex flex-wrap gap-2">
            {(['Llama-3.3-70B', 'Qwen-2.5-72B', 'Mistral-Large'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setActiveModel(m)}
                className={`rounded-full px-3 py-1 text-[10px] font-bold cursor-pointer ${
                  activeModel === m ? 'bg-[var(--accent)] text-white' : 'border border-current/20'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          <div className={`rounded-lg border border-current/10 p-2.5 text-[10.5px] ${mutedCls}`}>
            Active inference: <strong className={darkText ? 'text-[#111]' : 'text-[#F0EEF5]'}>{activeModel}</strong> in your VPC / On-Prem.
          </div>
        </div>
      )}
    </div>
  );
};

export const PinnedProducts: React.FC = () => {
  const sectionRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState(0);
  const [activeIdx, setActiveIdx] = useState(0);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const isReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setReduced(isReduced);
    if (isReduced) return;

    const section = sectionRef.current;
    const track = trackRef.current;
    if (!section || !track) return;

    const ctx = gsap.context(() => {
      gsap.to(track, {
        x: () => -(track.scrollWidth - window.innerWidth),
        ease: 'none',
        scrollTrigger: {
          trigger: section,
          pin: true,
          scrub: 0.7,
          end: () => `+=${track.scrollWidth - window.innerWidth}`,
          invalidateOnRefresh: true,
          onUpdate: (self) => {
            setProgress(self.progress);
            const idx = Math.min(PRODUCTS.length - 1, Math.round(self.progress * (PRODUCTS.length - 1)));
            setActiveIdx(idx);
          },
        },
      });
    }, section);

    return () => ctx.revert();
  }, []);

  // Interpolate background #FAFAFA (250) -> #161616 (22)
  const bgChannel = Math.round(250 - progress * (250 - 22));
  const bgColor = `rgb(${bgChannel}, ${bgChannel}, ${bgChannel})`;
  const darkText = progress < 0.48;

  const jumpTo = (idx: number) => {
    setActiveIdx(idx);
    const el = document.getElementById(`product-${PRODUCTS[idx].id}`);
    if (reduced && el) {
      el.scrollIntoView({ behavior: 'auto' });
    }
  };

  return (
    <section
      ref={sectionRef}
      className="relative w-full overflow-hidden transition-colors duration-150"
      style={{
        backgroundColor: reduced ? '#161616' : bgColor,
        color: reduced ? '#F0EEF5' : darkText ? '#111111' : '#F0EEF5',
      }}
    >
      <div
        ref={trackRef}
        className={reduced ? 'flex flex-col gap-16 py-20 px-6 max-w-6xl mx-auto' : 'flex w-max h-[100svh] items-center'}
      >
        {PRODUCTS.map((prod, idx) => (
          <div
            key={prod.id}
            id={`product-${prod.id}`}
            className={
              reduced
                ? 'relative w-full rounded-2xl border border-white/10 p-8'
                : 'relative w-[100vw] h-full shrink-0 flex items-center justify-center px-6 md:px-16'
            }
          >
            {/* Ghost numeral */}
            <div
              className="pointer-events-none select-none absolute left-6 md:left-16 top-1/2 -translate-y-1/2 font-extrabold leading-none tracking-tighter text-[34vw] md:text-[26vw] opacity-[0.06]"
              aria-hidden="true"
            >
              {prod.num}
            </div>

            <div className="relative z-10 mx-auto grid w-full max-w-6xl grid-cols-1 lg:grid-cols-12 gap-10 items-center">
              <div className="lg:col-span-7">
                <span
                  className="text-[10.5px] font-bold uppercase tracking-[0.2em]"
                  style={{ color: darkText && !reduced ? '#666' : '#8A8A8A' }}
                >
                  [ {prod.num} / 07 &middot; {prod.shortLabel} ]
                </span>
                <h3 className="mt-4 font-extrabold tracking-[-0.03em] leading-[1.0] text-[clamp(2.2rem,4.8vw,4.4rem)]">
                  {prod.title.replace('.', '')}
                  <span className="we-accent-dot">.</span>
                </h3>
                <p
                  className="mt-4 text-[14px] md:text-[15px] font-bold"
                  style={{ color: darkText && !reduced ? '#333' : '#F0EEF5' }}
                >
                  {prod.tagline}
                </p>
                <ul className="mt-5 space-y-2.5 text-[12.5px] md:text-[13px] leading-[1.65]">
                  {prod.bullets.map((b) => (
                    <li
                      key={b}
                      className="flex items-start gap-2.5"
                      style={{ color: darkText && !reduced ? '#444' : '#8A8A8A' }}
                    >
                      <span className="text-[var(--accent)] font-bold shrink-0">&mdash;</span>
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="lg:col-span-5">
                <ProductMock type={prod.mockType} darkText={darkText && !reduced} />
              </div>
            </div>

            <span className="sr-only">Panel {idx + 1}</span>
          </div>
        ))}
      </div>

      {/* Bottom progress indicator: V - F - D - V - G - P - O */}
      {!reduced && (
        <div className="absolute bottom-7 left-1/2 z-20 -translate-x-1/2 flex items-center gap-2 md:gap-4 px-4">
          {PRODUCTS.map((p, idx) => {
            const completed = idx < activeIdx;
            const current = idx === activeIdx;
            return (
              <React.Fragment key={p.id}>
                {idx > 0 && (
                  <span
                    className="h-[1px] w-4 md:w-8 transition-colors"
                    style={{
                      backgroundColor: darkText ? 'rgba(17,17,17,0.2)' : 'rgba(255,255,255,0.18)',
                    }}
                  />
                )}
                <button
                  type="button"
                  onClick={() => jumpTo(idx)}
                  className="flex flex-col items-center gap-1 cursor-pointer"
                >
                  <span className="h-4 flex items-center justify-center text-[11px] font-bold">
                    {current ? (
                      <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
                    ) : completed ? (
                      <span>{p.letter}</span>
                    ) : (
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{
                          backgroundColor: darkText ? 'rgba(17,17,17,0.25)' : 'rgba(255,255,255,0.25)',
                        }}
                      />
                    )}
                  </span>
                  <span className="hidden sm:block text-[8px] uppercase tracking-[0.14em] opacity-70">
                    {p.shortLabel}
                  </span>
                </button>
              </React.Fragment>
            );
          })}
        </div>
      )}
    </section>
  );
};
