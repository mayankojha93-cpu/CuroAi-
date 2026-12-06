import React from 'react';

interface ScrollProgressProps {
  progress: number;
}

export const ScrollProgress: React.FC<ScrollProgressProps> = ({ progress }) => {
  const pct = Math.min(100, Math.max(0, Math.round(progress * 100)));
  const label = `${String(pct).padStart(3, '0')}%`;

  return (
    <div
      className="fixed right-4 top-1/2 z-40 -translate-y-1/2 hidden md:flex flex-col items-center gap-2 pointer-events-none select-none"
      aria-hidden="true"
    >
      <div className="relative h-28 w-[2px] rounded-full bg-white/15 overflow-hidden">
        <div
          className="w-full rounded-full bg-[var(--accent)] transition-[height] duration-75"
          style={{ height: `${pct}%` }}
        />
      </div>
      <span className="text-[9px] font-bold tracking-[0.14em] text-[#8A8A8A] tabular-nums">
        {label}
      </span>
    </div>
  );
};
