import React, { useEffect, useId, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { fetchAuthConfig } from '../services/api';
import { APP_NAME } from '../constants/brand';
import { LANDING_COMPANY_NAME, SHOW_REGISTER } from '../constants/landing';
import {
  Layers,
  Lock,
  Mail,
  User,
  Building2,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  Eye,
  EyeOff,
  Check,
  Clock,
  Activity,
  AppWindow,
  ShieldCheck,
} from 'lucide-react';

interface AuthPageProps {
  initialTab?: 'login' | 'register';
  onModeChange?: (mode: 'login' | 'register') => void;
  onBackHome?: () => void;
}

const REMEMBERED_EMAIL_KEY = 'requin_remembered_email';

function readRememberedEmail(): string {
  try {
    return localStorage.getItem(REMEMBERED_EMAIL_KEY) || '';
  } catch {
    return '';
  }
}

function saveRememberedEmail(email: string, remember: boolean): void {
  try {
    if (remember && email.trim()) {
      localStorage.setItem(REMEMBERED_EMAIL_KEY, email.trim());
    } else {
      localStorage.removeItem(REMEMBERED_EMAIL_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function slugifyOrgName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}

function friendlyAuthError(err: unknown, fallback: string): string {
  const msg = err instanceof Error ? err.message : '';
  const lower = msg.toLowerCase();
  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed') ||
    lower.includes('timeout')
  ) {
    return 'The server may take up to a minute to wake up. Please try again.';
  }
  return msg || fallback;
}

interface PasswordInputProps {
  id: string;
  label: string;
  value: string;
  onChange: (val: string) => void;
  autoComplete: string;
  placeholder?: string;
  error?: string;
  errorId?: string;
  inputRef?: React.RefObject<HTMLInputElement>;
  onCapsLockChange?: (capsOn: boolean) => void;
}

const PasswordInput: React.FC<PasswordInputProps> = ({
  id,
  label,
  value,
  onChange,
  autoComplete,
  placeholder = 'Enter your password',
  error,
  errorId,
  inputRef,
  onCapsLockChange,
}) => {
  const [visible, setVisible] = useState(false);

  const checkCaps = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (onCapsLockChange && typeof e.getModifierState === 'function') {
      onCapsLockChange(e.getModifierState('CapsLock'));
    }
  };

  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-slate-300 mb-1.5">
        {label}
      </label>
      <div className="relative">
        <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={inputRef}
          id={id}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyUp={checkCaps}
          onKeyDown={checkCaps}
          aria-invalid={Boolean(error)}
          aria-describedby={error && errorId ? errorId : undefined}
          className={`w-full h-11 pl-10 pr-16 bg-slate-950/80 border rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 transition ${
            error
              ? 'border-red-500/70 focus:border-red-500 focus:ring-red-500/20'
              : 'border-slate-800 focus:border-brand-500 focus:ring-brand-500/20'
          }`}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 px-2 py-1 rounded-md text-xs font-medium text-slate-400 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
};

export const AuthPage: React.FC<AuthPageProps> = ({
  initialTab = 'login',
  onModeChange,
  onBackHome,
}) => {
  const { login, register } = useAuth();
  const effectiveInitialTab = SHOW_REGISTER ? initialTab : 'login';
  const [tab, setTab] = useState<'login' | 'register'>(effectiveInitialTab);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict409, setConflict409] = useState(false);

  // Login form state
  const rememberedInitial = readRememberedEmail();
  const [loginEmail, setLoginEmail] = useState(rememberedInitial);
  const [loginPassword, setLoginPassword] = useState('');
  const [rememberEmail, setRememberEmail] = useState(Boolean(rememberedInitial));
  const [loginOrgSlug, setLoginOrgSlug] = useState('');
  const [showOrgSlug, setShowOrgSlug] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);

  // Register 2-step wizard state
  const [regStep, setRegStep] = useState<1 | 2>(1);
  const [regOrgName, setRegOrgName] = useState('');
  const [regOrgSlug, setRegOrgSlug] = useState('');
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [regAdminName, setRegAdminName] = useState('');
  const [regAdminEmail, setRegAdminEmail] = useState('');
  const [regAdminPassword, setRegAdminPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Refs for focus management
  const loginEmailRef = useRef<HTMLInputElement>(null);
  const regOrgNameRef = useRef<HTMLInputElement>(null);
  const regOrgSlugRef = useRef<HTMLInputElement>(null);
  const regAdminNameRef = useRef<HTMLInputElement>(null);
  const regAdminEmailRef = useRef<HTMLInputElement>(null);
  const regPasswordRef = useRef<HTMLInputElement>(null);
  const regConfirmRef = useRef<HTMLInputElement>(null);

  const errorBannerId = useId();
  const [registrationOpen, setRegistrationOpen] = useState(false);
  const canRegister = SHOW_REGISTER && registrationOpen;

  useEffect(() => {
    let active = true;
    fetchAuthConfig().then((cfg) => {
      if (active) setRegistrationOpen(cfg.registrationOpen);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const nextTab = canRegister ? initialTab : 'login';
    setTab(nextTab);
    setError(null);
    setConflict409(false);
  }, [initialTab, canRegister]);

  const switchTab = (next: 'login' | 'register') => {
    if (next === 'register' && !canRegister) return;
    setTab(next);
    setError(null);
    setConflict409(false);
    setFieldErrors({});
    onModeChange?.(next);
    setTimeout(() => {
      if (next === 'login') {
        loginEmailRef.current?.focus();
      } else {
        setRegStep(1);
        regOrgNameRef.current?.focus();
      }
    }, 30);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setConflict409(false);

    if (!loginEmail.trim() || !loginPassword) {
      setError('Please enter both your email address and password.');
      return;
    }

    setLoading(true);
    try {
      await login({
        email: loginEmail.trim(),
        password: loginPassword,
        organisationSlug: loginOrgSlug.trim() || undefined,
      });
      saveRememberedEmail(loginEmail, rememberEmail);
    } catch (err: unknown) {
      setError(friendlyAuthError(err, 'Login failed. Please check your credentials.'));
    } finally {
      setLoading(false);
    }
  };

  const validateStep1 = (): boolean => {
    const errs: Record<string, string> = {};
    const orgTrimmed = regOrgName.trim();
    const slugTrimmed = regOrgSlug.trim().toLowerCase();

    if (orgTrimmed.length < 2) {
      errs.regOrgName = 'Organisation legal name must be at least 2 characters.';
    }
    if (!/^[a-z0-9-]{2,50}$/.test(slugTrimmed)) {
      errs.regOrgSlug = 'Use 2–50 lowercase letters, numbers, or hyphens only.';
    }

    setFieldErrors(errs);
    if (errs.regOrgName) {
      regOrgNameRef.current?.focus();
      return false;
    }
    if (errs.regOrgSlug) {
      regOrgSlugRef.current?.focus();
      return false;
    }
    return true;
  };

  const handleNextStep = () => {
    setError(null);
    setConflict409(false);
    if (validateStep1()) {
      setRegStep(2);
      setTimeout(() => regAdminNameRef.current?.focus(), 30);
    }
  };

  const validateStep2 = (): boolean => {
    const errs: Record<string, string> = {};
    if (regAdminName.trim().length < 2) {
      errs.regAdminName = 'Full name must be at least 2 characters.';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(regAdminEmail.trim())) {
      errs.regAdminEmail = 'Please enter a valid work email address.';
    }
    if (regAdminPassword.length < 8) {
      errs.regAdminPassword = 'Password must be at least 8 characters long.';
    }
    if (regConfirmPassword !== regAdminPassword) {
      errs.regConfirmPassword = 'Passwords do not match.';
    }

    setFieldErrors(errs);
    if (errs.regAdminName) {
      regAdminNameRef.current?.focus();
      return false;
    }
    if (errs.regAdminEmail) {
      regAdminEmailRef.current?.focus();
      return false;
    }
    if (errs.regAdminPassword) {
      regPasswordRef.current?.focus();
      return false;
    }
    if (errs.regConfirmPassword) {
      regConfirmRef.current?.focus();
      return false;
    }
    return true;
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setConflict409(false);

    if (!validateStep2()) return;

    setLoading(true);
    try {
      await register({
        organisationName: regOrgName.trim(),
        organisationSlug: regOrgSlug.trim().toLowerCase(),
        adminName: regAdminName.trim(),
        adminEmail: regAdminEmail.trim(),
        adminPassword: regAdminPassword,
      });
    } catch (err: unknown) {
      const msg = friendlyAuthError(err, 'Registration failed. Please check form inputs.');
      const lower = msg.toLowerCase();
      const isConflict =
        lower.includes('already') || lower.includes('409') || lower.includes('exists');
      setConflict409(isConflict);
      setError(msg);
      if (isConflict && lower.includes('slug')) {
        setRegStep(1);
        setFieldErrors({ regOrgSlug: msg });
        setTimeout(() => regOrgSlugRef.current?.focus(), 40);
      }
    } finally {
      setLoading(false);
    }
  };

  const hasMinLength = regAdminPassword.length >= 8;
  const hasLetterAndNumber = /[A-Za-z]/.test(regAdminPassword) && /\d/.test(regAdminPassword);
  const strengthScore =
    (hasMinLength ? 1 : 0) +
    (hasLetterAndNumber ? 1 : 0) +
    (regAdminPassword.length >= 12 && /[^A-Za-z0-9]/.test(regAdminPassword) ? 1 : 0);

  return (
    <div className="min-h-screen bg-[#070b14] text-slate-100 flex flex-col lg:flex-row">
      {/* Desktop Left Panel (~45%) */}
      <aside className="hidden lg:flex lg:w-[45%] bg-[#0b0f19] border-r border-slate-800/80 p-10 xl:p-12 flex-col justify-between relative overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute -top-24 -left-24 w-96 h-96 bg-brand-500/15 rounded-full blur-3xl pointer-events-none animate-pulse motion-reduce:animate-none"
        />
        <div
          aria-hidden="true"
          className="absolute -bottom-24 -right-24 w-96 h-96 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none"
        />

        {/* Brand */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl gradient-brand flex items-center justify-center shadow-lg shadow-brand-500/25 border border-white/10">
            <Layers className="w-5 h-5 text-white" />
          </div>
          <div>
            <span className="font-bold text-base tracking-wide text-white block leading-tight">
              {APP_NAME}
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-brand-400">
              Workforce Monitoring
            </span>
          </div>
        </div>

        {/* Value Prop & Decorative Shapes */}
        <div className="relative z-10 space-y-6 my-auto py-8">
          <div className="space-y-3">
            <h2 className="text-3xl font-extrabold tracking-tight text-white leading-tight">
              Know how your team works, without the guesswork.
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed max-w-md">
              Attendance, active focus time, and activity insights in one isolated workspace for your organisation.
            </p>
          </div>

          <ul className="space-y-3 text-xs text-slate-300">
            <li className="flex items-center gap-3">
              <span className="w-8 h-8 rounded-lg bg-brand-500/10 border border-brand-500/20 text-brand-400 flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" />
              </span>
              <span>Attendance and shift tracking in IST</span>
            </li>
            <li className="flex items-center gap-3">
              <span className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                <Activity className="w-4 h-4" />
              </span>
              <span>Active vs idle time breakdown</span>
            </li>
            <li className="flex items-center gap-3">
              <span className="w-8 h-8 rounded-lg bg-sky-500/10 border border-sky-500/20 text-sky-400 flex items-center justify-center shrink-0">
                <AppWindow className="w-4 h-4" />
              </span>
              <span>Application and web activity insights</span>
            </li>
            <li className="flex items-center gap-3">
              <span className="w-8 h-8 rounded-lg bg-purple-500/10 border border-purple-500/20 text-purple-400 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </span>
              <span>Admin controls with audit logs</span>
            </li>
          </ul>

          {/* Abstract Decorative Dashboard Shape */}
          <div
            aria-hidden="true"
            className="rounded-2xl bg-slate-900/70 border border-slate-800/80 p-4 max-w-sm space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <span className="h-2.5 w-20 rounded bg-brand-500/40" />
              <span className="h-2.5 w-10 rounded bg-emerald-500/40" />
            </div>
            <div className="flex items-end gap-2 h-14">
              {[40, 68, 52, 84, 72, 92, 64].map((pct, idx) => (
                <div
                  key={idx}
                  style={{ height: `${pct}%` }}
                  className="flex-1 rounded-t bg-gradient-to-t from-brand-600/80 to-indigo-400/70"
                />
              ))}
            </div>
          </div>
        </div>

        <p className="relative z-10 text-xs text-slate-500">
          © {new Date().getFullYear()} {LANDING_COMPANY_NAME}
        </p>
      </aside>

      {/* Right Panel: Centred Auth Card */}
      <main className="flex-1 flex flex-col justify-center items-center p-5 sm:p-8 relative">
        {/* Mobile/Tablet Brand Header */}
        <div className="lg:hidden mb-6 flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl gradient-brand flex items-center justify-center shadow-lg shadow-brand-500/25 border border-white/10">
            <Layers className="w-5 h-5 text-white" />
          </div>
          <span className="text-lg font-bold tracking-wide text-white">{APP_NAME}</span>
        </div>

        <div className="w-full max-w-md space-y-5">
          {onBackHome && (
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 rounded-md transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to home</span>
            </button>
          )}

          <div className="bg-slate-900/75 border border-slate-800/80 rounded-2xl shadow-2xl backdrop-blur-xl p-6 sm:p-8 space-y-6">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-white">
                {tab === 'login' ? 'Welcome back' : 'Create your workspace'}
              </h1>
              <p className="text-xs text-slate-400 mt-1">
                {tab === 'login'
                  ? `Sign in to your ${APP_NAME} workspace`
                  : 'Set up your organisation in two quick steps'}
              </p>
            </div>

            {/* Segmented Mode Switcher */}
            {canRegister && (
              <div
                role="tablist"
                aria-label="Authentication mode"
                className="relative grid grid-cols-2 bg-slate-950/80 p-1 rounded-xl border border-slate-800"
              >
                <div
                  aria-hidden="true"
                  className={`absolute top-1 bottom-1 w-[calc(50%-4px)] rounded-lg bg-brand-500/20 border border-brand-500/30 transition-transform duration-200 motion-reduce:transition-none ${
                    tab === 'register' ? 'translate-x-[calc(100%+4px)]' : 'translate-x-0'
                  }`}
                />
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'login'}
                  onClick={() => switchTab('login')}
                  className={`relative z-10 py-2 text-xs font-semibold rounded-lg transition-colors ${
                    tab === 'login' ? 'text-brand-300' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'register'}
                  onClick={() => switchTab('register')}
                  className={`relative z-10 py-2 text-xs font-semibold rounded-lg transition-colors ${
                    tab === 'register' ? 'text-brand-300' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Register
                </button>
              </div>
            )}

            {/* SIGN IN FORM */}
            {tab === 'login' && (
              <form
                onSubmit={handleLogin}
                className="space-y-4 transition-opacity duration-200 motion-reduce:transition-none"
                noValidate
              >
                <div>
                  <label htmlFor="login-email" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Work Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={loginEmailRef}
                      id="login-email"
                      type="email"
                      inputMode="email"
                      autoComplete="username"
                      autoFocus
                      required
                      placeholder="name@company.com"
                      value={loginEmail}
                      onChange={(e) => {
                        setLoginEmail(e.target.value);
                        setError(null);
                      }}
                      className="w-full h-11 pl-10 pr-4 bg-slate-950/80 border border-slate-800 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 transition"
                    />
                  </div>
                </div>

                <div>
                  <PasswordInput
                    id="login-password"
                    label="Password"
                    value={loginPassword}
                    onChange={(val) => {
                      setLoginPassword(val);
                      setError(null);
                    }}
                    autoComplete="current-password"
                    onCapsLockChange={setCapsLockOn}
                  />
                  {capsLockOn && (
                    <p className="text-[11px] text-amber-400 mt-1" role="status">
                      Caps Lock is on.
                    </p>
                  )}
                </div>

                <div>
                  <label className="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberEmail}
                      onChange={(e) => setRememberEmail(e.target.checked)}
                      className="mt-0.5 rounded border-slate-700 bg-slate-950 text-brand-500 focus:ring-brand-500"
                    />
                    <span className="text-xs text-slate-300">
                      Remember me
                      <span className="block text-[11px] text-slate-400 mt-0.5">
                        We only remember your email. Use your browser&apos;s password manager for the password.
                      </span>
                    </span>
                  </label>
                </div>

                {/* Optional Organisation Slug Toggle */}
                <div>
                  {!showOrgSlug && !loginOrgSlug ? (
                    <button
                      type="button"
                      onClick={() => setShowOrgSlug(true)}
                      className="text-xs font-medium text-brand-400 hover:text-brand-300 underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 rounded"
                    >
                      Have an organisation identifier?
                    </button>
                  ) : (
                    <div className="space-y-1.5">
                      <label htmlFor="login-org-slug" className="block text-xs font-medium text-slate-300">
                        Organisation Identifier (Optional)
                      </label>
                      <div className="relative">
                        <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="login-org-slug"
                          type="text"
                          placeholder="my-company"
                          value={loginOrgSlug}
                          onChange={(e) => {
                            setLoginOrgSlug(e.target.value);
                            setError(null);
                          }}
                          className="w-full h-11 pl-10 pr-4 bg-slate-950/80 border border-slate-800 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 transition"
                        />
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Only needed if your admin gave you an organisation identifier.
                      </p>
                    </div>
                  )}
                </div>

                {/* Inline Error Banner */}
                <div aria-live="polite" className="min-h-[20px]">
                  {error && (
                    <div
                      id={errorBannerId}
                      className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 flex items-start gap-2.5"
                    >
                      <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                      <p className="text-xs text-red-300 leading-relaxed">{error}</p>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-11 px-4 rounded-xl gradient-brand text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-lg shadow-brand-500/20 hover:opacity-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 transition disabled:opacity-50"
                >
                  <span>{loading ? 'Signing in...' : 'Sign in'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                {!canRegister && (
                  <p className="text-center text-xs text-slate-400 pt-1">
                    Need an account? Contact your administrator.
                  </p>
                )}
              </form>
            )}

            {/* REGISTER 2-STEP WIZARD */}
            {canRegister && tab === 'register' && (
              <form
                onSubmit={handleRegister}
                className="space-y-4 transition-opacity duration-200 motion-reduce:transition-none"
                noValidate
              >
                {/* Step Indicator */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold">
                    <span className="text-brand-400">Step {regStep} of 2</span>
                    <span className="text-slate-400">
                      {regStep === 1 ? 'Organisation' : 'Admin account'}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-brand-500 transition-all duration-200 motion-reduce:transition-none"
                      style={{ width: regStep === 1 ? '50%' : '100%' }}
                    />
                  </div>
                </div>

                {regStep === 1 ? (
                  <div className="space-y-4">
                    <div>
                      <label htmlFor="reg-org-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                        Organisation Legal Name
                      </label>
                      <div className="relative">
                        <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          ref={regOrgNameRef}
                          id="reg-org-name"
                          type="text"
                          required
                          placeholder="Company Ltd."
                          value={regOrgName}
                          onChange={(e) => {
                            const val = e.target.value;
                            setRegOrgName(val);
                            setFieldErrors((prev) => ({ ...prev, regOrgName: '' }));
                            setError(null);
                            if (!slugManuallyEdited) {
                              setRegOrgSlug(slugifyOrgName(val));
                            }
                          }}
                          aria-invalid={Boolean(fieldErrors.regOrgName)}
                          aria-describedby={fieldErrors.regOrgName ? 'err-org-name' : undefined}
                          className={`w-full h-11 pl-10 pr-4 bg-slate-950/80 border rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 transition ${
                            fieldErrors.regOrgName
                              ? 'border-red-500/70 focus:border-red-500 focus:ring-red-500/20'
                              : 'border-slate-800 focus:border-brand-500 focus:ring-brand-500/20'
                          }`}
                        />
                      </div>
                      {fieldErrors.regOrgName && (
                        <p id="err-org-name" className="text-[11px] text-red-400 mt-1">
                          {fieldErrors.regOrgName}
                        </p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="reg-org-slug" className="block text-xs font-medium text-slate-300 mb-1.5">
                        Organisation Identifier (Slug)
                      </label>
                      <input
                        ref={regOrgSlugRef}
                        id="reg-org-slug"
                        type="text"
                        required
                        placeholder="my-company"
                        value={regOrgSlug}
                        onChange={(e) => {
                          setSlugManuallyEdited(true);
                          setRegOrgSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
                          setFieldErrors((prev) => ({ ...prev, regOrgSlug: '' }));
                          setError(null);
                        }}
                        aria-invalid={Boolean(fieldErrors.regOrgSlug)}
                        aria-describedby={fieldErrors.regOrgSlug ? 'err-org-slug' : undefined}
                        className={`w-full h-11 px-3.5 bg-slate-950/80 border rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 transition font-mono ${
                          fieldErrors.regOrgSlug
                            ? 'border-red-500/70 focus:border-red-500 focus:ring-red-500/20'
                            : 'border-slate-800 focus:border-brand-500 focus:ring-brand-500/20'
                        }`}
                      />
                      <p className="text-[11px] text-slate-400 mt-1">
                        Identifier preview: <span className="font-mono text-slate-200">{regOrgSlug || 'yourslug'}</span>
                      </p>
                      {fieldErrors.regOrgSlug && (
                        <p id="err-org-slug" className="text-[11px] text-red-400 mt-1">
                          {fieldErrors.regOrgSlug}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleNextStep}
                      className="w-full h-11 px-4 rounded-xl gradient-brand text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-lg shadow-brand-500/20 hover:opacity-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 transition"
                    >
                      <span>Continue</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="px-3 py-2 rounded-lg bg-slate-950/70 border border-slate-800 text-xs text-slate-300">
                      Creating <strong className="text-white">{regOrgName.trim()}</strong>{' '}
                      <span className="font-mono text-slate-400">({regOrgSlug})</span>
                    </div>

                    <div>
                      <label htmlFor="reg-admin-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                        Full Name
                      </label>
                      <div className="relative">
                        <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          ref={regAdminNameRef}
                          id="reg-admin-name"
                          type="text"
                          required
                          placeholder="Jane Doe"
                          value={regAdminName}
                          onChange={(e) => {
                            setRegAdminName(e.target.value);
                            setFieldErrors((prev) => ({ ...prev, regAdminName: '' }));
                            setError(null);
                          }}
                          aria-invalid={Boolean(fieldErrors.regAdminName)}
                          aria-describedby={fieldErrors.regAdminName ? 'err-admin-name' : undefined}
                          className={`w-full h-11 pl-10 pr-4 bg-slate-950/80 border rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 transition ${
                            fieldErrors.regAdminName
                              ? 'border-red-500/70 focus:border-red-500 focus:ring-red-500/20'
                              : 'border-slate-800 focus:border-brand-500 focus:ring-brand-500/20'
                          }`}
                        />
                      </div>
                      {fieldErrors.regAdminName && (
                        <p id="err-admin-name" className="text-[11px] text-red-400 mt-1">
                          {fieldErrors.regAdminName}
                        </p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="reg-admin-email" className="block text-xs font-medium text-slate-300 mb-1.5">
                        Work Email
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          ref={regAdminEmailRef}
                          id="reg-admin-email"
                          type="email"
                          inputMode="email"
                          autoComplete="email"
                          required
                          placeholder="admin@company.com"
                          value={regAdminEmail}
                          onChange={(e) => {
                            setRegAdminEmail(e.target.value);
                            setFieldErrors((prev) => ({ ...prev, regAdminEmail: '' }));
                            setError(null);
                          }}
                          aria-invalid={Boolean(fieldErrors.regAdminEmail)}
                          aria-describedby={fieldErrors.regAdminEmail ? 'err-admin-email' : undefined}
                          className={`w-full h-11 pl-10 pr-4 bg-slate-950/80 border rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 transition ${
                            fieldErrors.regAdminEmail
                              ? 'border-red-500/70 focus:border-red-500 focus:ring-red-500/20'
                              : 'border-slate-800 focus:border-brand-500 focus:ring-brand-500/20'
                          }`}
                        />
                      </div>
                      {fieldErrors.regAdminEmail && (
                        <p id="err-admin-email" className="text-[11px] text-red-400 mt-1">
                          {fieldErrors.regAdminEmail}
                        </p>
                      )}
                    </div>

                    <div>
                      <PasswordInput
                        id="reg-admin-password"
                        label="Password"
                        value={regAdminPassword}
                        onChange={(val) => {
                          setRegAdminPassword(val);
                          setFieldErrors((prev) => ({ ...prev, regAdminPassword: '' }));
                          setError(null);
                        }}
                        autoComplete="new-password"
                        placeholder="Create a strong password"
                        error={fieldErrors.regAdminPassword}
                        errorId="err-admin-pw"
                        inputRef={regPasswordRef}
                      />
                      {fieldErrors.regAdminPassword && (
                        <p id="err-admin-pw" className="text-[11px] text-red-400 mt-1">
                          {fieldErrors.regAdminPassword}
                        </p>
                      )}

                      {/* Password Strength Meter & Checklist */}
                      <div className="mt-2 space-y-1.5">
                        <div className="grid grid-cols-3 gap-1">
                          {[0, 1, 2].map((bar) => (
                            <div
                              key={bar}
                              className={`h-1 rounded-full ${
                                strengthScore > bar
                                  ? strengthScore >= 3
                                    ? 'bg-emerald-500'
                                    : strengthScore === 2
                                    ? 'bg-brand-500'
                                    : 'bg-amber-500'
                                  : 'bg-slate-800'
                              }`}
                            />
                          ))}
                        </div>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
                          <span className={`inline-flex items-center gap-1 ${hasMinLength ? 'text-emerald-400' : 'text-slate-400'}`}>
                            <Check className="w-3 h-3" /> At least 8 characters
                          </span>
                          <span className={`inline-flex items-center gap-1 ${hasLetterAndNumber ? 'text-emerald-400' : 'text-slate-400'}`}>
                            <Check className="w-3 h-3" /> Mix of letters &amp; numbers
                          </span>
                        </div>
                      </div>
                    </div>

                    <div>
                      <PasswordInput
                        id="reg-confirm-password"
                        label="Confirm Password"
                        value={regConfirmPassword}
                        onChange={(val) => {
                          setRegConfirmPassword(val);
                          setFieldErrors((prev) => ({ ...prev, regConfirmPassword: '' }));
                          setError(null);
                        }}
                        autoComplete="new-password"
                        placeholder="Re-enter your password"
                        error={fieldErrors.regConfirmPassword}
                        errorId="err-confirm-pw"
                        inputRef={regConfirmRef}
                      />
                      {fieldErrors.regConfirmPassword && (
                        <p id="err-confirm-pw" className="text-[11px] text-red-400 mt-1">
                          {fieldErrors.regConfirmPassword}
                        </p>
                      )}
                    </div>

                    {/* Inline Error Banner */}
                    <div aria-live="polite" className="min-h-[20px]">
                      {error && (
                        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 space-y-1.5">
                          <div className="flex items-start gap-2.5">
                            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                            <p className="text-xs text-red-300 leading-relaxed">{error}</p>
                          </div>
                          {conflict409 && (
                            <button
                              type="button"
                              onClick={() => {
                                setLoginEmail(regAdminEmail.trim());
                                switchTab('login');
                              }}
                              className="text-xs font-semibold text-brand-400 hover:text-brand-300 underline ml-6"
                            >
                              Already registered? Sign in instead
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2.5 pt-1">
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => {
                          setRegStep(1);
                          setError(null);
                          setTimeout(() => regOrgNameRef.current?.focus(), 30);
                        }}
                        className="h-11 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 transition disabled:opacity-50"
                      >
                        Back
                      </button>
                      <button
                        type="submit"
                        disabled={loading}
                        className="flex-1 h-11 px-4 rounded-xl gradient-brand text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-lg shadow-brand-500/20 hover:opacity-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 transition disabled:opacity-50"
                      >
                        <span>
                          {loading
                            ? 'Creating organisation... this can take up to a minute on the first request'
                            : 'Create organisation'}
                        </span>
                      </button>
                    </div>

                    <p className="text-[11px] text-slate-400 text-center pt-1">
                      You will be the administrator of this organisation. Employees are added by the administrator.
                    </p>
                  </div>
                )}
              </form>
            )}
          </div>

          {/* Trust line */}
          <div className="text-center text-[11px] text-slate-400 flex items-center justify-center gap-2">
            <Lock className="w-3.5 h-3.5 text-brand-400 shrink-0" />
            <span>Each organisation&apos;s data is kept separate.</span>
          </div>
        </div>
      </main>
    </div>
  );
};
