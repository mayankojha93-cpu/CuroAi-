import React, { useEffect, useState } from 'react';
import { PRODUCTS } from '../data/curoContent';

interface FooterProps {
  onNavigate: (hash: string) => void;
  onLogin: () => void;
}

const CITIES = [
  { city: 'GURUGRAM · IND · HQ', tz: 'Asia/Kolkata' },
  { city: 'MUMBAI · IND', tz: 'Asia/Kolkata' },
  { city: 'DUBAI · UAE', tz: 'Asia/Dubai' },
];

export const Footer: React.FC<FooterProps> = ({ onNavigate, onLogin }) => {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const fmtTime = (tz: string) =>
    new Intl.DateTimeFormat('en-IN', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(now);

  return (
    <footer id="footer" className="relative pt-16 pb-20 px-6 bg-[#161616] border-t border-white/[0.08] text-[#8A8A8A]">
      <div className="mx-auto max-w-6xl">
        {/* [ FOLLOW ] row */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-12 border-b border-white/[0.08]">
          <span className="we-eyebrow">[ FOLLOW ]</span>
          <div className="flex flex-wrap items-center gap-2.5">
            {[
              { label: 'linkedin', href: 'https://www.linkedin.com' },
              { label: 'instagram', href: 'https://www.instagram.com' },
              { label: 'x', href: 'https://x.com' },
            ].map((s) => (
              <a
                key={s.label}
                href={s.href}
                target="_blank"
                rel="noreferrer"
                className="we-glass rounded-full px-4 py-1.5 text-[11px] uppercase tracking-[0.14em] text-[#F0EEF5] hover:border-[var(--accent)] transition-colors"
              >
                {s.label} &#8599;
              </a>
            ))}
          </div>
        </div>

        {/* 3 link columns */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-10 py-12 text-[12px]">
          <div>
            <div className="we-eyebrow mb-4">PRODUCTS</div>
            <ul className="space-y-2">
              {PRODUCTS.slice(0, 5).map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => onNavigate(`#product-${p.id}`)}
                    className="we-link text-[#F0EEF5] hover:text-[var(--accent)] cursor-pointer"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                    <span>{p.title.replace('.', '')}</span>
                  </button>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('#platform')}
                  className="we-link text-[var(--accent)] font-bold cursor-pointer mt-1"
                >
                  All products <span className="we-arrow-nudge">&rarr;</span>
                </button>
              </li>
            </ul>
          </div>

          <div>
            <div className="we-eyebrow mb-4">COMPANY</div>
            <ul className="space-y-2">
              <li>
                <button type="button" onClick={() => onNavigate('#method')} className="we-link hover:text-[#F0EEF5] cursor-pointer">
                  How We Work
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('#clients')} className="we-link hover:text-[#F0EEF5] cursor-pointer">
                  Clients
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('#proof')} className="we-link hover:text-[#F0EEF5] cursor-pointer">
                  Track Record
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('#contact')} className="we-link hover:text-[#F0EEF5] cursor-pointer">
                  Contact
                </button>
              </li>
            </ul>
          </div>

          <div>
            <div className="we-eyebrow mb-4">QUICK LINKS</div>
            <ul className="space-y-2">
              <li>
                <button type="button" onClick={() => onNavigate('#audit')} className="we-link hover:text-[#F0EEF5] cursor-pointer">
                  Workflow Audit Tool
                </button>
              </li>
              <li>
                <button type="button" onClick={onLogin} className="we-link hover:text-[#F0EEF5] cursor-pointer">
                  Sign in to Console
                </button>
              </li>
              <li className="pt-2 text-[11px] leading-relaxed">
                Workbee, 4th Floor, JMD Megapolis, 419–424, Badshahpur Sohna Rd, Sector 48, Gurugram, Haryana 122018
              </li>
            </ul>
          </div>
        </div>

        {/* Live office clocks + stats */}
        <div className="flex flex-wrap items-center justify-between gap-4 py-6 border-y border-white/[0.08]">
          <div className="flex flex-wrap items-center gap-2">
            {CITIES.map((c) => (
              <div
                key={c.city}
                className="we-glass rounded-full px-3 py-1 inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.14em] text-[#F0EEF5]"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)] animate-pulse" />
                <span>{c.city} &middot; {fmtTime(c.tz)}</span>
              </div>
            ))}
          </div>
          <div className="text-[10.5px] font-bold uppercase tracking-[0.18em] text-[#F0EEF5]">
            650K CALLS &middot; 7 PRODUCTS &middot; WEEKS TO GO LIVE
          </div>
        </div>

        {/* Legal row */}
        <div className="pt-6 flex flex-wrap items-center justify-between gap-4 text-[11px]">
          <div className="flex items-center gap-4">
            <a href="#footer" className="hover:text-[#F0EEF5]">Privacy policy</a>
            <span>&middot;</span>
            <a href="#footer" className="hover:text-[#F0EEF5]">Terms and conditions</a>
            <span>&middot;</span>
            <a href="#footer" className="hover:text-[#F0EEF5]">Cookies</a>
          </div>
          <div>&copy; 2026 Curo AI &middot; built to deploy</div>
        </div>
      </div>
    </footer>
  );
};
