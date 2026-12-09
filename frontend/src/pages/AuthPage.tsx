import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { APP_DISPLAY_NAME, APP_ENTERPRISE_NAME } from '../constants/brand';
import { Layers, Shield, Building2, User, Mail, Lock, ArrowRight, CheckCircle2, AlertCircle } from 'lucide-react';

export const AuthPage: React.FC = () => {
  const { login, register } = useAuth();
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Login form state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginOrgSlug, setLoginOrgSlug] = useState('');

  // Register form state
  const [regOrgName, setRegOrgName] = useState('');
  const [regOrgSlug, setRegOrgSlug] = useState('');
  const [regAdminName, setRegAdminName] = useState('');
  const [regAdminEmail, setRegAdminEmail] = useState('');
  const [regAdminPassword, setRegAdminPassword] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login({
        email: loginEmail,
        password: loginPassword,
        organisationSlug: loginOrgSlug.trim() || undefined,
      });
    } catch (err: any) {
      setError(err.message || 'Login failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await register({
        organisationName: regOrgName,
        organisationSlug: regOrgSlug.trim().toLowerCase(),
        adminName: regAdminName,
        adminEmail: regAdminEmail,
        adminPassword: regAdminPassword,
      });
    } catch (err: any) {
      setError(err.message || 'Registration failed. Please check form inputs.');
    } finally {
      setLoading(false);
    }
  };

  const prefillDemo = (email: string, pass: string, slug: string = 'acme-corp') => {
    setTab('login');
    setLoginEmail(email);
    setLoginPassword(pass);
    setLoginOrgSlug(slug);
    setError(null);
  };

  return (
    <div className="min-h-screen bg-[#070b14] flex flex-col justify-center items-center p-6 relative overflow-hidden font-sans">
      {/* Background glow effects */}
      <div className="absolute top-1/4 -left-32 w-96 h-96 bg-brand-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -right-32 w-96 h-96 bg-purple-500/10 rounded-full blur-3xl pointer-events-none" />

      {/* Brand header */}
      <div className="mb-8 flex flex-col items-center text-center">
        <div className="w-14 h-14 rounded-2xl gradient-brand flex items-center justify-center shadow-2xl shadow-brand-500/30 mb-3 border border-white/10">
          <Layers className="w-8 h-8 text-white" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-white">{APP_ENTERPRISE_NAME}</h1>
        <p className="text-xs text-slate-400 mt-1 max-w-sm">
          Multi-Tenant {APP_DISPLAY_NAME} & Employee Lifecycle Platform
        </p>
      </div>

      {/* Main Auth Card */}
      <div className="w-full max-w-md bg-slate-900/70 border border-slate-800/80 rounded-2xl shadow-2xl backdrop-blur-xl p-8">
        {/* Tab switchers */}
        <div className="flex bg-slate-950/70 p-1 rounded-xl mb-6 border border-slate-800/60">
          <button
            type="button"
            onClick={() => { setTab('login'); setError(null); }}
            className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all ${
              tab === 'login'
                ? 'bg-brand-500/20 text-brand-300 border border-brand-500/30 shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => { setTab('register'); setError(null); }}
            className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all ${
              tab === 'register'
                ? 'bg-brand-500/20 text-brand-300 border border-brand-500/30 shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Register Organisation
          </button>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="mb-6 p-3 rounded-lg bg-red-500/10 border border-red-500/30 flex items-start gap-3">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <p className="text-xs text-red-300 leading-relaxed">{error}</p>
          </div>
        )}

        {/* LOGIN FORM */}
        {tab === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Work Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                <input
                  type="email"
                  required
                  placeholder="admin@acme.com"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-950/80 border border-slate-800 rounded-lg text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                <input
                  type="password"
                  required
                  placeholder="••••••••••••"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-950/80 border border-slate-800 rounded-lg text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5 flex justify-between">
                <span>Organisation Identifier (Slug)</span>
                <span className="text-[10px] text-slate-400">Optional</span>
              </label>
              <div className="relative">
                <Building2 className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                <input
                  type="text"
                  placeholder="acme-corp"
                  value={loginOrgSlug}
                  onChange={(e) => setLoginOrgSlug(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-950/80 border border-slate-800 rounded-lg text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 transition"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-2.5 px-4 rounded-lg gradient-brand text-white font-medium text-xs flex items-center justify-center gap-2 shadow-lg shadow-brand-500/20 hover:opacity-95 transition disabled:opacity-50"
            >
              {loading ? 'Authenticating...' : 'Sign In to Dashboard'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}

        {/* REGISTER FORM */}
        {tab === 'register' && (
          <form onSubmit={handleRegister} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Organisation Legal Name
              </label>
              <div className="relative">
                <Building2 className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                <input
                  type="text"
                  required
                  placeholder="Acme Global Ltd."
                  value={regOrgName}
                  onChange={(e) => {
                    setRegOrgName(e.target.value);
                    if (!regOrgSlug) {
                      setRegOrgSlug(e.target.value.toLowerCase().replace(/[^a-z0-9]/g, '-'));
                    }
                  }}
                  className="w-full pl-10 pr-4 py-2 bg-slate-950/80 border border-slate-800 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Organisation Slug (Unique URL identifier)
              </label>
              <input
                type="text"
                required
                placeholder="acme-global"
                value={regOrgSlug}
                onChange={(e) => setRegOrgSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                className="w-full px-3.5 py-2 bg-slate-950/80 border border-slate-800 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 transition font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Admin Full Name
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                <input
                  type="text"
                  required
                  placeholder="Jane Doe"
                  value={regAdminName}
                  onChange={(e) => setRegAdminName(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 bg-slate-950/80 border border-slate-800 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Admin Work Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                <input
                  type="email"
                  required
                  placeholder="admin@acme-global.com"
                  value={regAdminEmail}
                  onChange={(e) => setRegAdminEmail(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 bg-slate-950/80 border border-slate-800 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Admin Password (min. 8 characters)
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="••••••••••••"
                  value={regAdminPassword}
                  onChange={(e) => setRegAdminPassword(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 bg-slate-950/80 border border-slate-800 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 transition"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-2.5 px-4 rounded-lg gradient-brand text-white font-medium text-xs flex items-center justify-center gap-2 shadow-lg shadow-brand-500/20 hover:opacity-95 transition disabled:opacity-50"
            >
              {loading ? 'Creating Tenant...' : 'Initialize Organisation & Account'}
              <CheckCircle2 className="w-4 h-4" />
            </button>
          </form>
        )}

        {/* Quick Demo Logins Section */}
        <div className="mt-6 pt-5 border-t border-slate-800/80">
          <p className="text-[10px] uppercase font-bold tracking-wider text-slate-400 mb-2.5 text-center">
            Quick Demo Login (Acme Corp)
          </p>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => prefillDemo('admin@acme.com', 'Admin@123456')}
              className="py-1.5 px-2 rounded-lg bg-slate-950/60 border border-slate-800 text-[11px] text-slate-300 hover:text-white hover:border-brand-500/40 hover:bg-slate-800/40 transition text-center"
            >
              <span className="block font-semibold text-brand-400">Admin</span>
              <span className="text-[9px] text-slate-400">Level 1 Policy</span>
            </button>
            <button
              type="button"
              onClick={() => prefillDemo('hr@acme.com', 'Hr@123456')}
              className="py-1.5 px-2 rounded-lg bg-slate-950/60 border border-slate-800 text-[11px] text-slate-300 hover:text-white hover:border-brand-500/40 hover:bg-slate-800/40 transition text-center"
            >
              <span className="block font-semibold text-emerald-400">HR Lead</span>
              <span className="text-[9px] text-slate-400">Level 1 Policy</span>
            </button>
            <button
              type="button"
              onClick={() => prefillDemo('john.doe@acme.com', 'User@123456')}
              className="py-1.5 px-2 rounded-lg bg-slate-950/60 border border-slate-800 text-[11px] text-slate-300 hover:text-white hover:border-brand-500/40 hover:bg-slate-800/40 transition text-center"
            >
              <span className="block font-semibold text-purple-400">Employee</span>
              <span className="text-[9px] text-slate-400">Level 2 Policy</span>
            </button>
          </div>
        </div>
      </div>

      <div className="mt-8 text-center text-[11px] text-slate-400 flex items-center gap-2">
        <Shield className="w-3.5 h-3.5 text-brand-400" />
        <span>Strict Multi-Tenant Isolation & Anti-Surveillance Compliant</span>
      </div>
    </div>
  );
};
