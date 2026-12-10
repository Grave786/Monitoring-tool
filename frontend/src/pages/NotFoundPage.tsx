import React, { useEffect } from 'react';
import { ArrowLeft, Home, Layers, Compass } from 'lucide-react';
import { APP_NAME } from '../constants/brand';

interface NotFoundPageProps {
  attemptedPath: string;
  isAuthenticated: boolean;
  onGoHome: () => void;
  statusCode?: '404' | '403';
  title?: string;
  description?: string;
}

export const NotFoundPage: React.FC<NotFoundPageProps> = ({
  attemptedPath,
  isAuthenticated,
  onGoHome,
  statusCode = '404',
  title = 'Page not found',
  description = 'The page you requested does not exist or may have been moved.',
}) => {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = statusCode === '403' ? 'Access forbidden' : 'Page not found';
    return () => {
      document.title = previousTitle;
    };
  }, [statusCode]);

  const handleGoBack = () => {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      onGoHome();
    }
  };

  return (
    <div
      className={`${
        isAuthenticated ? 'min-h-[calc(100vh-10rem)]' : 'min-h-screen bg-[#070b14]'
      } flex flex-col items-center justify-center p-6 relative overflow-hidden`}
    >
      {/* Subtle brand-colour background glow */}
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[28rem] h-[28rem] bg-brand-500/10 rounded-full blur-3xl pointer-events-none" />

      {!isAuthenticated && (
        <div className="mb-8 flex items-center gap-3 relative z-10">
          <div className="w-10 h-10 rounded-xl gradient-brand flex items-center justify-center shadow-lg shadow-brand-500/25 border border-white/10">
            <Layers className="w-5 h-5 text-white" />
          </div>
          <span className="text-lg font-bold tracking-wide text-white">{APP_NAME}</span>
        </div>
      )}

      <section
        aria-labelledby="not-found-heading"
        className="relative z-10 w-full max-w-lg bg-slate-900/75 border border-slate-800/80 rounded-2xl shadow-2xl backdrop-blur-xl p-8 text-center space-y-5"
      >
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-brand-500/10 border border-brand-500/20 text-brand-400 mx-auto">
          <Compass className="w-6 h-6" />
        </div>

        <div className="text-6xl sm:text-7xl font-extrabold tracking-tight bg-gradient-to-r from-brand-400 via-indigo-400 to-purple-400 bg-clip-text text-transparent select-none">
          {statusCode}
        </div>

        <div className="space-y-2">
          <h1 id="not-found-heading" className="text-xl font-bold text-white tracking-tight">
            {title}
          </h1>
          <p className="text-xs text-slate-400 leading-relaxed max-w-sm mx-auto">
            {description}
          </p>
        </div>

        <div className="inline-block max-w-full px-3 py-1 rounded-lg bg-slate-950/80 border border-slate-800 text-[11px] font-mono text-slate-400 truncate">
          {attemptedPath || '/'}
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={onGoHome}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl gradient-brand text-white text-xs font-semibold shadow-lg shadow-brand-500/20 hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-brand-500 transition"
          >
            <Home className="w-4 h-4" />
            {isAuthenticated ? 'Go to Dashboard' : 'Go to Sign In'}
          </button>

          <button
            type="button"
            onClick={handleGoBack}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-slate-500 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            Go back
          </button>
        </div>
      </section>
    </div>
  );
};
