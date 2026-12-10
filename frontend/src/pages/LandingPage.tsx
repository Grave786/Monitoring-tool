import React, { useEffect, useState } from 'react';
import {
  Layers,
  Menu,
  X,
  ArrowRight,
  Clock,
  Activity,
  AppWindow,
  TrendingUp,
  Camera,
  ShieldCheck,
  ChevronDown,
  CheckCircle2,
  Eye,
} from 'lucide-react';
import { APP_NAME } from '../constants/brand';
import { fetchAuthConfig } from '../services/api';
import {
  SHOW_REGISTER,
  LANDING_TAGLINE,
  LANDING_CONTACT_EMAIL,
  LANDING_COMPANY_NAME,
  LANDING_FEATURES,
  LANDING_STEPS,
  LANDING_FAQS,
} from '../constants/landing';

interface LandingPageProps {
  onSignIn: () => void;
  onRegister: () => void;
}

const FEATURE_ICONS = [Clock, Activity, AppWindow, TrendingUp, Camera, ShieldCheck];

export const LandingPage: React.FC<LandingPageProps> = ({ onSignIn, onRegister }) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [registrationOpen, setRegistrationOpen] = useState(false);
  const canRegister = SHOW_REGISTER && registrationOpen;

  useEffect(() => {
    document.title = `${APP_NAME} | Workforce Monitoring`;
    let active = true;
    fetchAuthConfig().then((cfg) => {
      if (active) setRegistrationOpen(cfg.registrationOpen);
    });
    return () => {
      active = false;
    };
  }, []);

  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="min-h-screen bg-[#070b14] text-slate-100 flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-lg focus:bg-brand-600 focus:text-white focus:text-xs focus:font-semibold"
      >
        Skip to content
      </a>

      {/* Sticky Navbar */}
      <header className="sticky top-0 z-30 bg-[#070b14]/90 backdrop-blur-md border-b border-slate-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <a href="#top" className="flex items-center gap-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 rounded-lg">
            <div className="w-9 h-9 rounded-lg gradient-brand flex items-center justify-center shadow-lg shadow-brand-500/25">
              <Layers className="w-5 h-5 text-white" />
            </div>
            <div>
              <span className="font-bold text-sm tracking-wide text-white block leading-tight">{APP_NAME}</span>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-brand-400">
                Workforce Monitoring
              </span>
            </div>
          </a>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-300">
            <button type="button" onClick={() => scrollToSection('features')} className="hover:text-white transition">
              Features
            </button>
            <button type="button" onClick={() => scrollToSection('how-it-works')} className="hover:text-white transition">
              How it works
            </button>
            <button type="button" onClick={() => scrollToSection('transparency')} className="hover:text-white transition">
              Transparency
            </button>
            <button type="button" onClick={() => scrollToSection('faq')} className="hover:text-white transition">
              FAQ
            </button>
          </nav>

          <div className="hidden md:flex items-center gap-2.5">
            {canRegister && (
              <button
                type="button"
                onClick={onRegister}
                className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 transition"
              >
                Register organisation
              </button>
            )}
            <button
              type="button"
              onClick={onSignIn}
              className="px-4 py-2 rounded-lg gradient-brand text-xs font-semibold text-white shadow-lg shadow-brand-500/20 hover:opacity-95 transition"
            >
              Sign in
            </button>
          </div>

          <button
            type="button"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="md:hidden p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-800 bg-[#0b0f19] px-4 py-4 space-y-3">
            <div className="flex flex-col gap-2 text-xs font-medium text-slate-300">
              <button type="button" onClick={() => scrollToSection('features')} className="text-left py-1.5 hover:text-white">
                Features
              </button>
              <button type="button" onClick={() => scrollToSection('how-it-works')} className="text-left py-1.5 hover:text-white">
                How it works
              </button>
              <button type="button" onClick={() => scrollToSection('transparency')} className="text-left py-1.5 hover:text-white">
                Transparency
              </button>
              <button type="button" onClick={() => scrollToSection('faq')} className="text-left py-1.5 hover:text-white">
                FAQ
              </button>
            </div>
            <div className="flex flex-col gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={onSignIn}
                className="w-full py-2.5 rounded-lg gradient-brand text-xs font-semibold text-white"
              >
                Sign in
              </button>
              {canRegister && (
                <button
                  type="button"
                  onClick={onRegister}
                  className="w-full py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-200"
                >
                  Register organisation
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      <main id="main-content" className="flex-1">
        {/* Hero */}
        <section id="top" className="relative overflow-hidden py-16 sm:py-24 px-4 sm:px-6">
          <div className="absolute top-12 left-1/4 w-96 h-96 bg-brand-500/10 rounded-full blur-3xl pointer-events-none" />
          <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-12 items-center relative z-10">
            <div className="space-y-6">
              <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-tight">
                Clear visibility into team attendance, focus, and daily work hours.
              </h1>
              <p className="text-sm sm:text-base text-slate-400 leading-relaxed max-w-xl">
                {LANDING_TAGLINE} Built with multi-organisation isolation, configurable IST shift rules, and role-based monitoring levels.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={onSignIn}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl gradient-brand text-white text-xs sm:text-sm font-semibold shadow-lg shadow-brand-500/25 hover:opacity-95 transition"
                >
                  Sign in to dashboard
                  <ArrowRight className="w-4 h-4" />
                </button>
                {canRegister && (
                  <button
                    type="button"
                    onClick={onRegister}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs sm:text-sm font-semibold transition"
                  >
                    Register organisation
                  </button>
                )}
              </div>
            </div>

            {/* Decorative Dashboard Illustration */}
            <div
              aria-hidden="true"
              className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-500/60" />
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500/60" />
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/60" />
                </div>
                <div className="h-3 w-28 rounded-full bg-slate-800" />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
                  <div className="h-2.5 w-12 rounded bg-brand-500/40" />
                  <div className="h-5 w-16 rounded bg-slate-700/80" />
                </div>
                <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
                  <div className="h-2.5 w-14 rounded bg-emerald-500/40" />
                  <div className="h-5 w-14 rounded bg-slate-700/80" />
                </div>
                <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
                  <div className="h-2.5 w-10 rounded bg-sky-500/40" />
                  <div className="h-5 w-16 rounded bg-slate-700/80" />
                </div>
              </div>
              <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800">
                <div className="flex items-end justify-between gap-2 h-28">
                  {[45, 70, 60, 85, 75, 90, 65].map((pct, i) => (
                    <div key={i} className="flex-1 bg-slate-800/70 rounded-t-md overflow-hidden h-full flex items-end">
                      <div
                        style={{ height: `${pct}%` }}
                        className="w-full rounded-t-md bg-gradient-to-t from-brand-600 to-indigo-400"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="py-16 px-4 sm:px-6 border-t border-slate-800/70 bg-[#0b0f19]/60">
          <div className="max-w-7xl mx-auto space-y-10">
            <div className="max-w-2xl">
              <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                Everything your team needs in one workspace
              </h2>
              <p className="text-sm text-slate-400 mt-2">
                Purpose-built controls for attendance, activity visibility, and tenant governance.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {LANDING_FEATURES.map((feat, idx) => {
                const Icon = FEATURE_ICONS[idx % FEATURE_ICONS.length];
                return (
                  <div
                    key={feat.title}
                    className="p-6 rounded-2xl bg-slate-900/60 border border-slate-800/80 space-y-3"
                  >
                    <div className="w-10 h-10 rounded-xl bg-brand-500/10 border border-brand-500/20 text-brand-400 flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="text-sm font-bold text-white">{feat.title}</h3>
                    <p className="text-xs text-slate-400 leading-relaxed">{feat.description}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="py-16 px-4 sm:px-6 border-t border-slate-800/70">
          <div className="max-w-7xl mx-auto space-y-10">
            <div className="max-w-2xl">
              <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">How it works</h2>
              <p className="text-sm text-slate-400 mt-2">Three straightforward steps from setup to insights.</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {LANDING_STEPS.map((item) => (
                <div key={item.step} className="p-6 rounded-2xl bg-slate-900/60 border border-slate-800/80 space-y-2">
                  <span className="text-xs font-mono font-bold text-brand-400">{item.step}</span>
                  <h3 className="text-base font-bold text-white">{item.title}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">{item.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Monitoring Levels & Transparency */}
        <section id="transparency" className="py-16 px-4 sm:px-6 border-t border-slate-800/70 bg-[#0b0f19]/60">
          <div className="max-w-7xl mx-auto space-y-10">
            <div className="max-w-2xl">
              <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                Monitoring levels & transparency
              </h2>
              <p className="text-sm text-slate-400 mt-2">
                Assign the right level of visibility per role and keep monitoring practices clear.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="p-6 rounded-2xl bg-slate-900/70 border border-emerald-500/20 space-y-3">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">Level 1</span>
                <h3 className="text-lg font-bold text-white">Attendance & Activity Only</h3>
                <ul className="space-y-2 text-xs text-slate-300">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    Clock-in / clock-out attendance & shift rules
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    Active vs idle time tracking
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    Application titles & browser domains (no screenshots)
                  </li>
                </ul>
              </div>

              <div className="p-6 rounded-2xl bg-slate-900/70 border border-brand-500/20 space-y-3">
                <span className="text-xs font-bold uppercase tracking-wider text-brand-400">Level 2</span>
                <h3 className="text-lg font-bold text-white">Full Telemetry & Screenshots</h3>
                <ul className="space-y-2 text-xs text-slate-300">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-brand-400 shrink-0" />
                    Includes all Level 1 attendance and activity metrics
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-brand-400 shrink-0" />
                    Periodic policy-controlled screenshots
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-brand-400 shrink-0" />
                    Screenshots automatically deleted after 7 days
                  </li>
                </ul>
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Eye className="w-4 h-4 text-brand-400" />
                <span>How data is handled</span>
              </div>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-300">
                <li>• Employees see their own attendance and active status directly in the desktop agent.</li>
                <li>• No keystroke logging is performed.</li>
                <li>• Screenshots are captured only for Level 2 roles and automatically deleted after 7 days.</li>
                <li>• Administrative actions are recorded in the organisation&apos;s audit log, and admins control data retention.</li>
              </ul>
              <p className="text-[11px] text-slate-400 pt-2 border-t border-slate-800">
                Employers should inform employees about monitoring as required by local law.
              </p>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="py-16 px-4 sm:px-6 border-t border-slate-800/70">
          <div className="max-w-3xl mx-auto space-y-8">
            <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight text-center">
              Frequently asked questions
            </h2>

            <div className="space-y-3">
              {LANDING_FAQS.map((item, idx) => {
                const isOpen = openFaqIdx === idx;
                const panelId = `faq-panel-${idx}`;
                return (
                  <div key={item.q} className="rounded-xl bg-slate-900/60 border border-slate-800/80 overflow-hidden">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                      className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left text-xs sm:text-sm font-semibold text-white hover:bg-slate-800/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 transition"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 motion-reduce:transition-none ${
                          isOpen ? 'rotate-180 text-white' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div id={panelId} className="px-5 pb-4 text-xs text-slate-400 leading-relaxed">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="py-16 px-4 sm:px-6 border-t border-slate-800/70 bg-[#0b0f19]/80">
          <div className="max-w-4xl mx-auto text-center space-y-5">
            <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Ready to get started with {APP_NAME}?
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 max-w-xl mx-auto">
              Sign in to your organisation workspace or create a new tenant account.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onSignIn}
                className="px-5 py-2.5 rounded-xl gradient-brand text-white text-xs sm:text-sm font-semibold shadow-lg shadow-brand-500/20 hover:opacity-95 transition"
              >
                Sign in
              </button>
              {SHOW_REGISTER && (
                <button
                  type="button"
                  onClick={onRegister}
                  className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs sm:text-sm font-semibold transition"
                >
                  Register organisation
                </button>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800/80 bg-[#070b14] py-8 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-bold text-white">{APP_NAME}</span>
            <span>•</span>
            <a href={`mailto:${LANDING_CONTACT_EMAIL}`} className="hover:text-white transition">
              {LANDING_CONTACT_EMAIL}
            </a>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" onClick={() => scrollToSection('features')} className="hover:text-white">
              Features
            </button>
            <button type="button" onClick={() => scrollToSection('how-it-works')} className="hover:text-white">
              How it works
            </button>
            <button type="button" onClick={() => scrollToSection('transparency')} className="hover:text-white">
              Transparency
            </button>
            <button type="button" onClick={() => scrollToSection('faq')} className="hover:text-white">
              FAQ
            </button>
          </div>
          <p>© {new Date().getFullYear()} {LANDING_COMPANY_NAME}</p>
        </div>
      </footer>
    </div>
  );
};
