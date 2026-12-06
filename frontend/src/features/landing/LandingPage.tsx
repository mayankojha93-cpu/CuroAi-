import React, { useEffect, useRef, useState, useCallback } from 'react';
import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import './styles/globals.css';
import { Preloader } from './components/Preloader';
import { FloatingNav } from './components/FloatingNav';
import { LangSwitcher } from './components/LangSwitcher';
import { ScrollProgress } from './components/ScrollProgress';
import { Hero } from './components/Hero';
import { LogoMarquee } from './components/LogoMarquee';
import { PlatformIntro } from './components/PlatformIntro';
import { PinnedProducts } from './components/PinnedProducts';
import { HowWeWork } from './components/HowWeWork';
import { AuditInput } from './components/AuditInput';
import { StatementMarquee } from './components/StatementMarquee';
import { ContactCards } from './components/ContactCards';
import { ClosingStatement } from './components/ClosingStatement';
import { Footer } from './components/Footer';

gsap.registerPlugin(ScrollTrigger);

interface LandingPageProps {
  onLogin: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onLogin }) => {
  const [preloaderDone, setPreloaderDone] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [scrollY, setScrollY] = useState(0);
  const [lang, setLang] = useState<'en' | 'hi'>('en');
  const [view, setView] = useState<'home' | 'products'>(() => {
    if (typeof window === 'undefined') return 'home';
    return window.location.pathname === '/products' || window.location.hash.startsWith('#products')
      ? 'products'
      : 'home';
  });
  const [selectedProductId, setSelectedProductId] = useState<string | undefined>(undefined);

  const lenisRef = useRef<Lenis | null>(null);
  const auditInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'Curo AI | Your AI partner. Deployed.';
    document.body.classList.add('is-landing');
    document.documentElement.classList.add('is-landing');

    return () => {
      document.title = prevTitle;
      document.body.classList.remove('is-landing');
      document.documentElement.classList.remove('is-landing');
    };
  }, []);

  // Lenis smooth scroll synced with GSAP ScrollTrigger
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const updateProgress = (y: number) => {
      setScrollY(y);
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      setScrollProgress(maxScroll > 0 ? Math.min(1, Math.max(0, y / maxScroll)) : 0);
    };

    if (reduced) {
      const onNative = () => updateProgress(window.scrollY);
      window.addEventListener('scroll', onNative, { passive: true });
      return () => window.removeEventListener('scroll', onNative);
    }

    const lenis = new Lenis({
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
    });
    lenisRef.current = lenis;

    lenis.on('scroll', ({ scroll }: { scroll: number }) => {
      ScrollTrigger.update();
      updateProgress(scroll);
    });

    const tick = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const isProducts =
        window.location.pathname === '/products' || window.location.hash.startsWith('#products');
      setView(isProducts ? 'products' : 'home');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const scrollToSection = useCallback((hash: string) => {
    const target = document.querySelector(hash);
    if (!target) return;
    if (lenisRef.current) {
      lenisRef.current.scrollTo(target as HTMLElement, { offset: -64 });
    } else {
      target.scrollIntoView({ behavior: 'smooth' });
    }
  }, []);

  const handleNavigate = useCallback(
    (hash: string) => {
      if (hash === '#products' || hash === '#services' || hash.startsWith('#product-')) {
        const prodId = hash.startsWith('#product-') ? hash.replace('#product-', '') : undefined;
        setSelectedProductId(prodId);
        setView('products');
        if (window.location.pathname !== '/products') {
          window.history.pushState({ page: 'products' }, '', '/products');
        }
        if (lenisRef.current) {
          lenisRef.current.scrollTo(0, { immediate: true, force: true });
        }
        window.scrollTo({ top: 0, behavior: 'auto' });
        setScrollY(0);
        setScrollProgress(0);
        requestAnimationFrame(() => {
          lenisRef.current?.resize();
          ScrollTrigger.refresh();
        });
        return;
      }

      if (view !== 'home') {
        setView('home');
        if (window.location.pathname === '/products') {
          window.history.pushState({ page: 'home' }, '', '/');
        }
        window.setTimeout(() => {
          lenisRef.current?.resize();
          ScrollTrigger.refresh();
          scrollToSection(hash);
        }, 80);
        return;
      }

      scrollToSection(hash);
    },
    [scrollToSection, view]
  );

  const handleFocusAudit = useCallback(() => {
    handleNavigate('#audit');
    window.setTimeout(() => auditInputRef.current?.focus(), 600);
  }, [handleNavigate]);

  return (
    <div className="we-landing" data-lang={lang}>
      <Preloader onDone={() => setPreloaderDone(true)} />

      {/* Preserved: FloatingNav */}
      <FloatingNav
        onNavigate={handleNavigate}
        onFocusAudit={handleFocusAudit}
        onLogin={onLogin}
      />

      <LangSwitcher lang={lang} onChange={setLang} />
      <ScrollProgress progress={scrollProgress} />

      {view === 'products' ? (
        <main>
          <HowWeWork
            initialProductId={selectedProductId}
            onBackHome={() => handleNavigate('#hero')}
            onTalkAbout={() => handleNavigate('#contact')}
          />
        </main>
      ) : (
        <main>
          {/* Preserved: 1. Global Sphere + index.html Hero Title */}
          <Hero
            ready={preloaderDone}
            scrollY={scrollY}
            onScrollDown={() => handleNavigate('#clients')}
            onNavigate={handleNavigate}
          />
          <LogoMarquee />
          <PlatformIntro />
          <PinnedProducts />
          <AuditInput inputRef={auditInputRef} onNavigate={handleNavigate} />
          <StatementMarquee />
          {/* Preserved: 3. TALK TO CURO AI */}
          <ContactCards />
          {/* Preserved: 4. THE CURE */}
          <ClosingStatement />
        </main>
      )}

      <Footer onNavigate={handleNavigate} onLogin={onLogin} />
    </div>
  );
};
