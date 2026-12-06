import React, { useEffect, useRef, useState } from 'react';
import { matchCuroProduct } from '../data/curoContent';
import { useCountUp } from '../motion/countUp';

interface AuditInputProps {
  inputRef: React.RefObject<HTMLInputElement | null>;
  onNavigate: (hash: string) => void;
}

const FRICTION_CHIPS = [
  { text: 'dealers pay late', x: '12%', y: '14%' },
  { text: 'leads go cold before sales calls', x: '60%', y: '10%' },
  { text: 'I run my business on spreadsheets', x: '10%', y: '50%' },
  { text: 'customers wait for callbacks', x: '65%', y: '25%' },
  { text: 'documents pile up for days', x: '68%', y: '75%' },
  { text: 'orders get missed after hours', x: '6%', y: '80%' },
  { text: 'onboarding takes too long', x: '43%', y: '95%' },
];

const STEP_LABELS = ['DISCOVER', 'DIAGNOSE', 'DESIGN', 'DELIVER', 'EVOLVE'];

export const AuditInput: React.FC<AuditInputProps> = ({ inputRef, onNavigate }) => {
  const sectionRef = useRef<HTMLElement>(null);
  const [inView, setInView] = useState(false);
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<ReturnType<typeof matchCuroProduct> | null>(null);

  const count = useCountUp(650000, inView, 1800);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) setInView(true);
      },
      { threshold: 0.2 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = query.trim() || 'a workflow I would like to improve';
    setResult(matchCuroProduct(val));
  };

  return (
    <section
      id="audit"
      ref={sectionRef}
      className="relative min-h-[100svh] grid content-center justify-items-center text-center py-32 px-6 overflow-hidden text-[#f1eff7]"
    >
      {/* D - D - D - D - E stepper */}
      <div className="flex mb-14" aria-label="Discover, Diagnose, Design, Deliver, Evolve">
        {STEP_LABELS.map((lbl, k) => {
          const isLast = k === STEP_LABELS.length - 1;
          return (
            <div key={lbl} className="relative w-[68px] md:w-[75px] grid justify-items-center content-start h-[56px]">
              {k < STEP_LABELS.length - 1 && (
                <span className="absolute top-[15px] left-[calc(50%+14px)] w-[calc(100%-28px)] h-[1px] bg-white/80" />
              )}
              <span
                className="text-[28px] md:text-[30px] font-extrabold leading-none h-[30px]"
                style={{ color: isLast ? 'var(--accent)' : '#ffffff' }}
              >
                {lbl[0]}
              </span>
              <span
                className="text-[9px] tracking-[0.22em] mt-3"
                style={{ color: isLast ? 'var(--accent)' : '#ffffff' }}
              >
                {lbl}
              </span>
            </div>
          );
        })}
      </div>

      <span className="we-eyebrow">[ Your friction ]</span>

      <h2 className="mt-6 font-extrabold tracking-[-0.06em] leading-none text-[clamp(2.4rem,7.4vw,7.6rem)] max-w-[14ch]">
        What’s slowing you down?
      </h2>

      <p className="mt-7 text-[clamp(15px,1.6vw,19px)] font-bold">
        You name the friction. Curo maps the fix.
      </p>

      <p
        className={`mt-2 text-[clamp(15px,1.6vw,19px)] font-bold text-[#8f8da3] transition-all duration-[1600ms] ${
          inView ? 'blur-0 opacity-100' : 'blur-[9px] opacity-30'
        }`}
      >
        See what happens next...
      </p>

      {/* 650,000+ calls pill */}
      <div className="my-10 inline-flex items-center gap-3 px-5 py-2.5 rounded-full border border-white/[0.13] text-[13px] text-[#a9a7bb]">
        <span className="h-2 w-2 rounded-full bg-[#19a246] shadow-[0_0_12px_#19a246]" />
        <span>
          <b className="text-white tabular-nums">{count.toLocaleString('en-IN')}+</b> calls handled in four weeks
        </span>
      </div>

      {/* Input form */}
      <form
        onSubmit={handleSubmit}
        className="relative z-10 flex w-[min(560px,calc(100vw-48px))] border border-white/[0.13] rounded-[18px] bg-white/[0.04] p-1.5 pl-6"
      >
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="what is slowing your team down?"
          aria-label="Describe your friction"
          className="flex-1 min-w-0 h-[52px] bg-transparent text-[15px] text-[#f1eff7] placeholder:text-[#6b697a] outline-none"
        />
        <button
          type="submit"
          aria-label="Send"
          className="w-[52px] rounded-[12px] text-[22px] text-[#f1eff7] hover:bg-[var(--accent)] hover:text-[#17161f] transition-colors cursor-pointer"
        >
          &rarr;
        </button>
      </form>

      {result && (
        <div className="relative z-10 mt-6 w-[min(560px,calc(100vw-48px))] rounded-2xl we-glass p-5 text-left">
          <div className="flex items-start justify-between gap-4">
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--accent)]">
              [ RECOMMENDED FIX ]
            </span>
            <div className="flex flex-col items-end gap-1">
              <button
                type="button"
                onClick={() => onNavigate(`#${result.targetId}`)}
                className="text-[11px] text-[#a9a7bb] hover:text-white cursor-pointer"
              >
                View service &rarr;
              </button>
              <button
                type="button"
                onClick={() => onNavigate('#contact')}
                className="text-[11px] font-bold text-[var(--accent)] hover:text-white cursor-pointer"
              >
                Book demo &rarr;
              </button>
            </div>
          </div>
          <div className="mt-2 text-lg font-bold text-[#f1eff7]">{result.product}</div>
          <p className="mt-1 text-[13px] text-[#a9a7bb]">{result.reason}</p>
        </div>
      )}

      {/* Floating chips (desktop absolute, mobile wrap) */}
      <div className="mt-8 flex flex-wrap justify-center gap-2 lg:mt-0 lg:block lg:absolute lg:inset-0 lg:pointer-events-none">
        {FRICTION_CHIPS.map((c, i) => (
          <button
            key={c.text}
            type="button"
            onClick={() => {
              setQuery(c.text);
              setResult(matchCuroProduct(c.text));
              inputRef.current?.focus();
            }}
            style={{ ['--x' as string]: c.x, ['--y' as string]: c.y }}
            className={`we-float-slow pointer-events-auto border border-white/[0.13] rounded-full px-3.5 py-2 text-[12px] lg:border-0 lg:p-0 lg:text-[clamp(13px,1.25vw,17px)] text-[#cfcde0] hover:text-[var(--accent)] transition-colors whitespace-nowrap cursor-pointer lg:absolute lg:left-[var(--x)] lg:top-[var(--y)] ${
              i % 2 === 1 ? '[animation-duration:9s] [animation-delay:-3s]' : ''
            }`}
          >
            {c.text} &#8599;
          </button>
        ))}
      </div>
    </section>
  );
};
