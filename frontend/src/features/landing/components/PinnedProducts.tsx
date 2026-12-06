import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

const FIVE_STEPS = [
  {
    num: '01',
    letter: 'D',
    name: 'Discover',
    st: 'Most AI pilots fail because nobody asked what the business really needs.',
    bullets: [
      'we start with the costliest workflow, not with a model',
      'how your work actually runs, not the org-chart version',
      'clarity before configuration',
    ],
  },
  {
    num: '02',
    letter: 'D',
    name: 'Diagnose',
    st: "If it can't be measured, it doesn't exist.",
    bullets: [
      'every delay, drop-off and silent leak, mapped',
      'a baseline in ₹ and days, so results are provable',
      'numbers, not opinions',
    ],
  },
  {
    num: '03',
    letter: 'D',
    name: 'Design',
    st: "We don't sell models. We deliver outcomes.",
    bullets: [
      'rules live in code; the voice agent never approves anything',
      'every decision tied to a business KPI',
      "scripts in your customer's own language",
    ],
  },
  {
    num: '04',
    letter: 'D',
    name: 'Deliver',
    st: 'A demo is not a deployment.',
    bullets: [
      'live with a small team in weeks, on your ERP, CRM and WhatsApp',
      'success is your team running it on their own',
      'adoption, not hand-over',
    ],
  },
  {
    num: '05',
    letter: 'E',
    name: 'Evolve',
    st: "AI that doesn't learn goes stale.",
    bullets: [
      'weekly reviews of real outcomes',
      'scripts and rules tuned as your business changes',
      'partnership, not a project',
    ],
  },
];

export const PinnedProducts: React.FC = () => {
  const sectionRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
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
            const idx = Math.min(FIVE_STEPS.length - 1, Math.round(self.progress * (FIVE_STEPS.length - 1)));
            setActiveIdx(idx);
          },
        },
      });
    }, section);

    return () => ctx.revert();
  }, []);

  return (
    <div className="relative">
      <section
        id="method"
        ref={sectionRef}
        className="relative w-full overflow-hidden bg-[#f4eee2] text-[#17161f]"
      >
      <div
        ref={trackRef}
        className={reduced ? 'flex flex-col gap-16 py-20 px-6 max-w-6xl mx-auto' : 'flex w-max h-[100svh] items-center'}
      >
        {FIVE_STEPS.map((step) => (
          <div
            key={step.num}
            className={
              reduced
                ? 'relative w-full rounded-2xl border border-[#17161f]/15 p-8'
                : 'relative w-[100vw] h-full shrink-0 flex items-center pl-[max(24px,40vw)] pr-6'
            }
          >
            {/* Ghost numeral */}
            <div
              className="pointer-events-none select-none absolute left-[max(0px,35vw)] top-1/2 -translate-y-1/2 font-extrabold leading-[0.8] tracking-[-0.08em] text-[clamp(200px,36vw,640px)] text-[#17161f]/[0.07]"
              aria-hidden="true"
            >
              {step.num}
            </div>

            <div className="relative z-10 max-w-[min(760px,calc(100vw-48px))]">
              <h3 className="font-extrabold tracking-[-0.06em] leading-none text-[clamp(2.5rem,8vw,8.5rem)] text-[#17161f]">
                {step.name}
                <span className="text-[var(--accent)]">.</span>
              </h3>
              <hr className="border-0 border-t border-[#17161f]/20 w-[150px] my-8" />
              <p className="text-[clamp(16px,1.5vw,20px)] font-medium max-w-[34ch] text-[#17161f]">
                {step.st}
              </p>
              <ul className="mt-8 grid gap-3.5 text-[clamp(13px,1.1vw,15px)] text-[#3a3947]">
                {step.bullets.map((b) => (
                  <li key={b} className="flex gap-4 max-w-[52ch]">
                    <span className="text-[#8a8998] shrink-0">&mdash;</span>
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ))}
      </div>

      {/* Bottom D - D - D - D - E stepper */}
      {!reduced && (
        <div className="absolute bottom-[clamp(24px,5vh,56px)] left-1/2 z-20 -translate-x-1/2 flex">
          {FIVE_STEPS.map((s, k) => {
            const on = k <= activeIdx;
            const isLast = k === FIVE_STEPS.length - 1;
            return (
              <div
                key={s.num}
                className="relative w-[72px] grid justify-items-center content-start h-[56px]"
              >
                {k < FIVE_STEPS.length - 1 && (
                  <span
                    className="absolute top-[15px] left-[calc(50%+14px)] w-[calc(100%-28px)] h-[1px] bg-[#17161f]"
                    style={{ opacity: on ? 0.9 : 0.2 }}
                  />
                )}
                {on ? (
                  <span
                    className="text-[30px] font-extrabold leading-none h-[30px]"
                    style={{ color: isLast ? 'var(--accent)' : '#17161f' }}
                  >
                    {s.letter}
                  </span>
                ) : (
                  <span
                    className="w-2 h-2 rounded-full mt-[11px]"
                    style={{ backgroundColor: isLast ? 'var(--accent)' : '#17161f' }}
                  />
                )}
                <span
                  className="text-[9px] tracking-[0.22em] uppercase mt-3 transition-opacity"
                  style={{ opacity: on ? 1 : 0, color: isLast && on ? 'var(--accent)' : '#17161f' }}
                >
                  {s.name}
                </span>
              </div>
            );
          })}
        </div>
      )}
      </section>
    </div>
  );
};
