import React, { useState } from 'react';
import { Home } from 'lucide-react';
import { useScrambleText } from '../motion/scramble';

interface LangSwitcherProps {
  onNavigate: (hash: string) => void;
}

export const LangSwitcher: React.FC<LangSwitcherProps> = ({ onNavigate }) => {
  const [hovered, setHovered] = useState(false);
  const homeText = useScrambleText('Home', hovered);
  const demoText = useScrambleText('Book Demo', hovered);

  return (
    <div
      className="fixed left-4 top-1/2 z-40 -translate-y-1/2 hidden lg:flex items-center"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="we-glass-dark rounded-full p-1.5 flex items-center gap-2 transition-all duration-300">
        <button
          type="button"
          onClick={() => onNavigate('#hero')}
          aria-label="Go to Home"
          className="h-7 w-7 rounded-full bg-white/[0.08] grid place-items-center text-[#F0EEF5] hover:text-[var(--accent)] shrink-0 cursor-pointer transition-colors"
        >
          <Home className="h-3.5 w-3.5" />
        </button>

        {hovered && (
          <div className="flex items-center gap-2 pr-2 text-[11px] tracking-[0.08em] whitespace-nowrap">
            <button
              type="button"
              onClick={() => onNavigate('#hero')}
              className="cursor-pointer transition-colors text-[#F0EEF5] hover:text-[var(--accent)] font-bold"
            >
              {homeText.display}
            </button>
            <span className="text-[#8A8A8A]">&middot;</span>
            <button
              type="button"
              onClick={() => onNavigate('#contact')}
              className="cursor-pointer transition-colors text-[var(--accent)] hover:text-[#F0EEF5] font-bold"
            >
              {demoText.display}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
