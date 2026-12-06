import React from 'react';

interface FooterProps {
  onNavigate: (hash: string) => void;
  onLogin: () => void;
}

export const Footer: React.FC<FooterProps> = ({ onNavigate, onLogin }) => {
  return (
    <footer id="footer" className="relative pt-16 pb-20 px-6 border-t border-white/[0.13] text-[#8f8da3]">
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

        {/* 3 link columns: COMPANY, QUICK LINKS, CONTACT */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-10 py-12 text-[12px]">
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
            </ul>
          </div>

          <div>
            <div className="we-eyebrow mb-4">CONTACT</div>
            <ul className="space-y-2">
              <li>
                <a href="mailto:hello@curoai.in" className="we-link hover:text-[#F0EEF5]">
                  hello@curoai.in
                </a>
              </li>
              <li>
                <a href="tel:+917412034540" className="we-link hover:text-[#F0EEF5]">
                  +91 74120 34540
                </a>
              </li>
              <li className="pt-1 text-[11px] leading-relaxed">
                Workbee, 4th Floor, JMD Megapolis, 419–424, Badshahpur Sohna Rd, Sector 48, Gurugram, Haryana 122018
              </li>
            </ul>
          </div>
        </div>

        {/* Stats bar */}
        <div className="flex flex-wrap items-center justify-end gap-4 py-6 border-y border-white/[0.08]">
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
