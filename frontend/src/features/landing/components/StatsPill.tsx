import React, { useEffect, useRef, useState } from 'react';
import { HERO_STATS } from '../data/curoContent';
import { useCountUp } from '../motion/countUp';

const StatItem: React.FC<{
  item: (typeof HERO_STATS)[number];
  active: boolean;
}> = ({ item, active }) => {
  const count = useCountUp(item.target ?? 0, active && item.target !== undefined);

  if (item.staticText) {
    return <span>{item.staticText}</span>;
  }

  return (
    <span className="tabular-nums">
      {item.prefix ?? ''}
      {count}
      {item.suffix ?? ''}
      {item.tail ?? ''}
    </span>
  );
};

export const StatsPill: React.FC = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setActive(true);
          obs.disconnect();
        }
      },
      { threshold: 0.2 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <div ref={ref} className="relative z-10 mx-auto -mt-5 flex justify-center px-4">
      <div className="we-glass-dark rounded-full px-5 py-2.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[10px] md:text-[11px] font-bold uppercase tracking-[0.16em] text-[#F0EEF5] shadow-xl">
        {HERO_STATS.map((st, idx) => (
          <React.Fragment key={st.label}>
            {idx > 0 && <span className="text-white/15">|</span>}
            <StatItem item={st} active={active} />
          </React.Fragment>
        ))}
      </div>
    </div>
  );
};
