import React from 'react';
import { motion } from 'framer-motion';
import { MOTION } from './config';

interface SplitTextProps {
  text: string;
  mode?: 'chars' | 'words';
  className?: string;
  accentPeriod?: boolean;
  delay?: number;
  inView?: boolean;
}

export const SplitText: React.FC<SplitTextProps> = ({
  text,
  mode = 'words',
  className = '',
  accentPeriod = false,
  delay = 0,
  inView = true,
}) => {
  const words = text.split(' ');
  const reduced =
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (reduced) {
    if (accentPeriod && text.endsWith('.')) {
      return (
        <span className={className}>
          {text.slice(0, -1)}
          <span className="we-accent-dot">.</span>
        </span>
      );
    }
    return <span className={className}>{text}</span>;
  }

  let charIndex = 0;

  return (
    <span className={className} aria-label={text}>
      {words.map((word, wIdx) => {
        const isLastWord = wIdx === words.length - 1;
        if (mode === 'words') {
          const hasPeriod = accentPeriod && isLastWord && word.endsWith('.');
          const main = hasPeriod ? word.slice(0, -1) : word;
          return (
            <React.Fragment key={`${word}-${wIdx}`}>
              <motion.span
                className="inline-block whitespace-nowrap"
                initial={{ opacity: 0, y: 20, filter: 'blur(8px)' }}
                animate={
                  inView
                    ? { opacity: 1, y: 0, filter: 'blur(0px)' }
                    : { opacity: 0, y: 20, filter: 'blur(8px)' }
                }
                transition={{
                  duration: MOTION.revealDuration,
                  delay: delay + wIdx * MOTION.revealStagger,
                  ease: MOTION.ease,
                }}
                aria-hidden="true"
              >
                {main}
                {hasPeriod && <span className="we-accent-dot">.</span>}
              </motion.span>
              {!isLastWord ? ' ' : null}
            </React.Fragment>
          );
        }

        const chars = word.split('');
        return (
          <React.Fragment key={`${word}-${wIdx}`}>
            <span className="inline-block whitespace-nowrap" aria-hidden="true">
              {chars.map((ch, cIdx) => {
                const idx = charIndex++;
                const isPeriod = accentPeriod && isLastWord && cIdx === chars.length - 1 && ch === '.';
                return (
                  <motion.span
                    key={`${ch}-${idx}`}
                    className={`inline-block ${isPeriod ? 'we-accent-dot' : ''}`}
                    initial={{ opacity: 0, y: 20, filter: 'blur(8px)' }}
                    animate={
                      inView
                        ? { opacity: 1, y: 0, filter: 'blur(0px)' }
                        : { opacity: 0, y: 20, filter: 'blur(8px)' }
                    }
                    transition={{
                      duration: MOTION.revealDuration,
                      delay: delay + idx * MOTION.revealStagger,
                      ease: MOTION.ease,
                    }}
                  >
                    {ch}
                  </motion.span>
                );
              })}
            </span>
            {!isLastWord ? ' ' : null}
          </React.Fragment>
        );
      })}
    </span>
  );
};
