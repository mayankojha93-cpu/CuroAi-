import React, { useEffect, useState } from 'react';
import { ArrowLeft, AlertCircle, Eye, EyeOff, Lock, Mail, RefreshCw } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface LoginPageProps {
  onSuccess: () => void;
  onBackToHome?: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onSuccess, onBackToHome }) => {
  const { login, isAuthenticated } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Auto-route to dashboard when authenticated
  useEffect(() => {
    if (isAuthenticated) {
      onSuccess();
    }
  }, [isAuthenticated, onSuccess]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const result = await login(email, password);
    setSubmitting(false);

    if (result.success) {
      onSuccess();
    } else {
      setError(result.error || 'Invalid credentials');
    }
  };

  return (
    <div
      className="relative min-h-screen w-full flex flex-col justify-between overflow-hidden px-6 py-8 text-[#f1eff7]"
      style={{
        backgroundColor: '#111018',
        backgroundImage: 'radial-gradient(rgba(255, 255, 255, 0.07) 1px, transparent 1.2px)',
        backgroundSize: '30px 30px',
        fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
      }}
    >
      {/* Subtle ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-1/2 h-[420px] w-[620px] -translate-x-1/2 rounded-full opacity-25 blur-[140px]"
        style={{
          background: 'radial-gradient(circle, rgba(255, 106, 19, 0.45) 0%, rgba(123, 92, 184, 0.25) 50%, transparent 75%)',
        }}
      />

      {/* Top bar */}
      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between">
        {onBackToHome ? (
          <button
            type="button"
            onClick={onBackToHome}
            className="inline-flex items-center gap-2 rounded-full border border-white/[0.13] bg-white/[0.03] px-4 py-2 text-[11px] font-bold uppercase tracking-[0.16em] text-[#a9a7bb] backdrop-blur-md transition-colors hover:border-white/25 hover:text-[#f1eff7] cursor-pointer"
          >
            <ArrowLeft size={14} />
            <span>Back</span>
          </button>
        ) : (
          <div />
        )}

        <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.13] bg-white/[0.03] px-3.5 py-1.5 text-[10px] uppercase tracking-[0.18em] text-[#8f8da3] backdrop-blur-md">
          <span className="h-1.5 w-1.5 rounded-full bg-[#ff6a13]" />
          <span>Client Console</span>
        </div>
      </header>

      {/* Centered Login Card */}
      <main className="relative z-10 mx-auto my-8 w-full max-w-[430px]">
        <div className="rounded-3xl border border-white/[0.13] bg-[#181722]/85 p-8 sm:p-9 shadow-[0_28px_70px_-16px_rgba(0,0,0,0.85)] backdrop-blur-xl">
          {/* Brand Header */}
          <div className="mb-8 flex flex-col items-center text-center">
            <div className="mb-4 flex flex-col items-center">
              <span className="text-[20px] font-extrabold tracking-tight text-[#F0EEF5] leading-none">
                curo<span className="text-[#ff6a13]">AI</span>
              </span>
              <span className="mt-1.5 flex items-center gap-[5px]" aria-hidden="true">
                {[0, 1, 2, 3, 4].map((idx) => (
                  <span
                    key={idx}
                    className="h-1 w-1 rounded-full"
                    style={{
                      backgroundColor: idx === 4 ? '#ff6a13' : '#F0EEF5',
                    }}
                  />
                ))}
              </span>
            </div>

            <h1 className="text-2xl font-extrabold tracking-[-0.03em] text-[#f1eff7]">
              Sign in to operations
            </h1>
            <p className="mt-1.5 text-[12px] tracking-[0.02em] text-[#8f8da3]">
              Access your voice agents, campaigns &amp; call logs
            </p>
          </div>

          {/* Error Banner */}
          {error && (
            <div
              role="alert"
              className="mb-5 flex items-center gap-2.5 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3.5 py-3 text-[12px] text-rose-300"
            >
              <AlertCircle size={15} className="shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Email field */}
            <div>
              <label
                htmlFor="login-email"
                className="mb-2 block text-[11px] font-bold uppercase tracking-[0.18em] text-[#a9a7bb]"
              >
                Work Email
              </label>
              <div className="relative">
                <Mail
                  size={15}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8f8da3]"
                />
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full rounded-xl border border-white/[0.13] bg-[#111018]/90 py-3 pl-10 pr-4 text-[13px] text-[#f1eff7] placeholder-[#8f8da3]/60 outline-none transition-all focus:border-[#ff6a13] focus:ring-2 focus:ring-[#ff6a13]/20"
                />
              </div>
            </div>

            {/* Password field */}
            <div>
              <label
                htmlFor="login-password"
                className="mb-2 block text-[11px] font-bold uppercase tracking-[0.18em] text-[#a9a7bb]"
              >
                Password
              </label>
              <div className="relative">
                <Lock
                  size={15}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8f8da3]"
                />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-xl border border-white/[0.13] bg-[#111018]/90 py-3 pl-10 pr-11 text-[13px] text-[#f1eff7] placeholder-[#8f8da3]/60 outline-none transition-all focus:border-[#ff6a13] focus:ring-2 focus:ring-[#ff6a13]/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#8f8da3] transition-colors hover:text-[#f1eff7] cursor-pointer"
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            {/* Submit button */}
            <button
              type="submit"
              disabled={submitting}
              className="mt-2 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full border border-[#ff6a13] bg-[#ff6a13] px-6 py-3 text-[13px] font-bold uppercase tracking-[0.12em] text-[#17161f] transition-colors hover:border-white hover:bg-white disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              {submitting ? (
                <>
                  <RefreshCw size={15} className="animate-spin" />
                  <span>Authenticating...</span>
                </>
              ) : (
                <span>Sign In</span>
              )}
            </button>
          </form>
        </div>
      </main>

      {/* Footer */}
      <footer className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between text-[10px] uppercase tracking-[0.18em] text-[#8f8da3]">
        <span>curoAI &middot; Enterprise Voice</span>
        <span>DELHI &middot; IND</span>
      </footer>
    </div>
  );
};
