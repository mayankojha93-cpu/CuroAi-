import React, { useState } from 'react';
import { useScrambleText } from '../motion/scramble';

interface LangSwitcherProps {
  lang: 'en' | 'hi';
  onChange: (lang: 'en' | 'hi') => void;
}

export const LangSwitcher: React.FC<LangSwitcherProps> = ({ lang, onChange }) => {
  const [hovered, setHovered] = useState(false);
  const enText = useScrambleText('English', hovered);
  const hiText = useScrambleText('हिन्दी', hovered);

  return (
    <div
      className="fixed left-4 top-1/2 z-40 -translate-y-1/2 hidden lg:flex items-center"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="we-glass-dark rounded-full p-1.5 flex items-center gap-2 transition-all duration-300">
        <button
          type="button"
          onClick={() => onChange(lang === 'en' ? 'hi' : 'en')}
          aria-label="Switch language"
          className="h-7 w-7 rounded-full bg-white/[0.08] grid place-items-center text-[11px] font-bold text-[#F0EEF5] shrink-0 cursor-pointer"
        >
          {lang === 'en' ? 'EN' : 'हि'}
        </button>

        {hovered && (
          <div className="flex items-center gap-2 pr-2 text-[11px] tracking-[0.08em]">
            <button
              type="button"
              onClick={() => onChange('en')}
              className={`cursor-pointer transition-colors ${
                lang === 'en' ? 'text-[var(--accent)] font-bold' : 'text-[#8A8A8A] hover:text-[#F0EEF5]'
              }`}
            >
              {enText.display}
            </button>
            <span className="text-[#8A8A8A]">&middot;</span>
            <button
              type="button"
              onClick={() => onChange('hi')}
              className={`cursor-pointer transition-colors ${
                lang === 'hi' ? 'text-[var(--accent)] font-bold' : 'text-[#8A8A8A] hover:text-[#F0EEF5]'
              }`}
            >
              {hiText.display}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
