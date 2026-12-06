import React, { useState } from 'react';
import { Mail, Phone, ArrowRight } from 'lucide-react';
import { MagneticButton } from './MagneticButton';

export const ContactCards: React.FC = () => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [workflow, setWorkflow] = useState('');
  const [website, setWebsite] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.includes('@')) {
      setError('Please enter your name and a valid work email.');
      return;
    }

    setError('');
    setSubmitting(true);

    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          company: company.trim(),
          workflow: workflow.trim(),
          website,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || 'Failed to send request. Please try again.');
        return;
      }

      setSubmitted(true);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="contact" className="relative py-28 px-6 text-[#f1eff7]">
      <div className="mx-auto max-w-5xl">
        <span className="we-eyebrow">[ TALK TO CURO AI ]</span>
        <h2 className="mt-4 font-extrabold tracking-[-0.03em] leading-[1.0] text-[clamp(2rem,4.5vw,3.6rem)]">
          Let’s pick your first workflow<span className="we-accent-dot">.</span>
        </h2>
        <p className="mt-3 text-[13px] text-[#8A8A8A]">
          Start with one workflow, one team, one month.
        </p>

        {/* Two wide glass cards side by side */}
        <div className="mt-10 grid grid-cols-1 md:grid-cols-2 gap-4">
          <a
            href="mailto:hello@curoai.in"
            className="we-group rounded-2xl we-glass p-6 flex items-center justify-between gap-4 hover:-translate-y-1 hover:border-white/25 transition-all duration-300"
          >
            <div className="flex items-center gap-4 min-w-0">
              <span className="h-11 w-11 rounded-xl bg-white/[0.06] grid place-items-center shrink-0 text-[#F0EEF5] group-hover:text-[var(--accent)]">
                <Mail className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <div className="text-[14px] md:text-[15px] font-bold text-[#F0EEF5] group-hover:text-[var(--accent)] transition-colors truncate">
                  hello@curoai.in
                </div>
                <div className="text-[11px] text-[#8A8A8A]">Direct email</div>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 text-[#8A8A8A] we-arrow-nudge group-hover:text-[var(--accent)] shrink-0" />
          </a>

          <a
            href="tel:+917412034540"
            className="we-group rounded-2xl we-glass p-6 flex items-center justify-between gap-4 hover:-translate-y-1 hover:border-white/25 transition-all duration-300"
          >
            <div className="flex items-center gap-4 min-w-0">
              <span className="h-11 w-11 rounded-xl bg-white/[0.06] grid place-items-center shrink-0 text-[#F0EEF5]">
                <Phone className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <div className="text-[14px] md:text-[15px] font-bold text-[#F0EEF5] truncate">
                  +91-7412034540
                </div>
                <div className="text-[11px] text-[#8A8A8A]">Gurugram HQ &middot; Direct line</div>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 text-[#8A8A8A] we-arrow-nudge shrink-0" />
          </a>
        </div>

        {/* Compact validated contact form */}
        <div className="mt-8 rounded-2xl we-glass p-6 md:p-8">
          {submitted ? (
            <div className="py-6 text-center">
              <div className="text-[11px] uppercase tracking-[0.2em] text-[var(--accent)] font-bold">
                [ REQUEST LOGGED ]
              </div>
              <div className="mt-2 text-lg font-bold text-[#F0EEF5]">
                Thanks, {name}. We will reach out at {email}.
              </div>
              <button
                type="button"
                onClick={() => {
                  setSubmitted(false);
                  setName('');
                  setEmail('');
                  setCompany('');
                  setWorkflow('');
                  setError('');
                }}
                className="mt-4 text-[11px] uppercase tracking-[0.15em] text-[#8A8A8A] hover:text-[#F0EEF5] cursor-pointer"
              >
                Send another &rarr;
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name *"
                className="rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-[13px] text-[#F0EEF5] placeholder:text-[#8A8A8A] focus:border-[var(--accent)] focus:outline-none"
              />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Work email *"
                className="rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-[13px] text-[#F0EEF5] placeholder:text-[#8A8A8A] focus:border-[var(--accent)] focus:outline-none"
              />
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="Company"
                className="rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-[13px] text-[#F0EEF5] placeholder:text-[#8A8A8A] focus:border-[var(--accent)] focus:outline-none"
              />
              <input
                type="text"
                value={workflow}
                onChange={(e) => setWorkflow(e.target.value)}
                placeholder="Workflow to automate (e.g. collections, KYC)"
                className="rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-[13px] text-[#F0EEF5] placeholder:text-[#8A8A8A] focus:border-[var(--accent)] focus:outline-none"
              />
              <input
                type="text"
                name="website"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="hidden"
              />
              {error && <p className="md:col-span-2 text-[11.5px] text-[var(--accent)]">{error}</p>}
              <div className="md:col-span-2 flex justify-end">
                <MagneticButton
                  type="submit"
                  disabled={submitting}
                  className="rounded-full bg-[var(--accent)] px-6 py-2.5 text-[11px] font-bold uppercase tracking-[0.15em] text-white hover:brightness-110 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                >
                  {submitting ? 'Sending...' : <>Book a demo &rarr;</>}
                </MagneticButton>
              </div>
            </form>
          )}
        </div>
      </div>
    </section>
  );
};
