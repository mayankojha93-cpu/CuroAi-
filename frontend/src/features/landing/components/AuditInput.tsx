import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { AUDIT_CHIPS, AUDIT_PLACEHOLDERS, matchCuroProduct } from '../data/curoContent';
import { SplitText } from '../motion/splitText';
import { useScrambleText } from '../motion/scramble';

interface AuditInputProps {
  inputRef: React.RefObject<HTMLInputElement | null>;
  onNavigate: (hash: string) => void;
}

const FloatingChip: React.FC<{
  text: string;
  className: string;
  onSelect: (t: string) => void;
}> = ({ text, className, onSelect }) => {
  const [hovered, setHovered] = useState(false);
  const { display } = useScrambleText(text, hovered);

  return (
    <button
      type="button"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={() => onSelect(text)}
      className={`we-glass we-float-slow rounded-full px-3.5 py-1.5 text-[11px] text-[#8A8A8A] hover:text-[#F0EEF5] hover:border-[var(--accent)]/60 transition-colors cursor-pointer ${className}`}
    >
      {display} <span className="text-[var(--accent)]">&#8599;</span>
    </button>
  );
};

export const AuditInput: React.FC<AuditInputProps> = ({ inputRef, onNavigate }) => {
  const sectionRef = useRef<HTMLElement>(null);
  const [inView, setInView] = useState(false);
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [phIdx, setPhIdx] = useState(0);
  const [typedPh, setTypedPh] = useState('');
  const [result, setResult] = useState<ReturnType<typeof matchCuroProduct> | null>(null);

  const eyebrow = useScrambleText('[ THE AUDIT ]', inView);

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

  // Typewriter placeholder rotation
  useEffect(() => {
    const target = AUDIT_PLACEHOLDERS[phIdx];
    let i = 0;
    let deleting = false;
    let timer = 0;

    const step = () => {
      if (!deleting) {
        i += 1;
        setTypedPh(target.slice(0, i));
        if (i >= target.length) {
          deleting = true;
          timer = window.setTimeout(step, 1500);
          return;
        }
        timer = window.setTimeout(step, 45);
      } else {
        i -= 1;
        setTypedPh(target.slice(0, Math.max(0, i)));
        if (i <= 0) {
          setPhIdx((prev) => (prev + 1) % AUDIT_PLACEHOLDERS.length);
          return;
        }
        timer = window.setTimeout(step, 24);
      }
    };

    timer = window.setTimeout(step, 200);
    return () => window.clearTimeout(timer);
  }, [phIdx]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = query.trim() || AUDIT_PLACEHOLDERS[phIdx];
    setResult(matchCuroProduct(text));
  };

  return (
    <section
      id="audit"
      ref={sectionRef}
      className="relative py-32 px-6 bg-[#161616] text-[#F0EEF5] overflow-hidden"
    >
      <div className="mx-auto max-w-4xl text-center relative z-10">
        <span className="we-eyebrow">{eyebrow.display}</span>

        <h2 className="mt-5 font-extrabold tracking-[-0.03em] leading-[1.0] text-[clamp(2.2rem,5.2vw,4.5rem)]">
          <SplitText text="What's stuck in pilot?" mode="words" inView={inView} />
        </h2>

        <p className="mt-4 text-[13px] md:text-[14px] text-[#8A8A8A]">
          You name the blocker. Curo maps the workflow.{' '}
          <span className="text-[#F0EEF5]">See what happens next...</span>
        </p>

        {/* Live 650K pill */}
        <div className="mt-6 flex justify-center">
          <div className="we-glass rounded-full px-3.5 py-1.5 inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.18em] text-[#F0EEF5]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)] animate-pulse" />
            <span>LIVE &nbsp;650K calls handled</span>
          </div>
        </div>

        {/* Input pill */}
        <form onSubmit={handleSubmit} className="mx-auto mt-8 max-w-xl">
          <div
            className={`we-glass rounded-full p-1.5 pl-5 flex items-center gap-2 transition-colors ${
              focused ? 'border-[var(--accent)]/80' : ''
            }`}
          >
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              placeholder={typedPh || 'name your bottleneck...'}
              className="flex-1 bg-transparent text-[13px] text-[#F0EEF5] placeholder:text-[#8A8A8A] focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Recommend Curo product"
              className={`h-9 w-9 rounded-full grid place-items-center transition-colors cursor-pointer ${
                focused || query
                  ? 'bg-[var(--accent)] text-white'
                  : 'bg-white/[0.08] text-[#F0EEF5] hover:bg-[var(--accent)]'
              }`}
            >
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </form>

        {/* Mocked recommendation */}
        {result && (
          <div className="mx-auto mt-6 max-w-xl rounded-2xl we-glass p-5 text-left">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--accent)]">
                [ RECOMMENDED MODULE ]
              </span>
              <button
                type="button"
                onClick={() => onNavigate(`#${result.targetId}`)}
                className="text-[10px] uppercase tracking-[0.14em] text-[#8A8A8A] hover:text-[#F0EEF5] cursor-pointer"
              >
                Inspect &rarr;
              </button>
            </div>
            <div className="mt-2 text-lg font-bold text-[#F0EEF5]">{result.product}</div>
            <p className="mt-1.5 text-[12.5px] leading-[1.65] text-[#8A8A8A]">{result.reason}</p>
            <div className="mt-4">
              <button
                type="button"
                onClick={() => onNavigate('#contact')}
                className="rounded-full bg-[var(--accent)] px-4 py-1.5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-white cursor-pointer"
              >
                book a demo &rarr;
              </button>
            </div>
          </div>
        )}

        {/* Drifting example chips */}
        <div className="mt-12 flex flex-wrap items-center justify-center gap-3">
          {AUDIT_CHIPS.map((chip, idx) => (
            <FloatingChip
              key={chip}
              text={chip}
              className={idx % 2 === 0 ? '' : '[animation-delay:2.2s]'}
              onSelect={(val) => {
                setQuery(val);
                setResult(matchCuroProduct(val));
              }}
            />
          ))}
        </div>
      </div>
    </section>
  );
};
