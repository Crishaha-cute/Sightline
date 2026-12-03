import React, { useState } from 'react';
import { Eye, EyeOff, LogIn, ShieldCheck, UserPlus, X } from 'lucide-react';
import type { AuthUser } from '../shared/types.ts';

interface AuthModalProps {
  defaultCallsign: string;
  onAuthSuccess: (user: AuthUser, token: string) => void;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  defaultCallsign,
  onAuthSuccess,
  onClose,
}) => {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [callsign, setCallsign] = useState(defaultCallsign);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const switchTab = (next: 'login' | 'register') => {
    setTab(next);
    setError(null);
    setPassword('');
    setConfirmPassword('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedUser = username.trim();
    if (trimmedUser.length < 3) {
      setError('Username must be at least 3 characters.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (tab === 'register' && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = tab === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body =
        tab === 'login'
          ? { username: trimmedUser, password }
          : {
              username: trimmedUser,
              callsign: callsign.trim() || trimmedUser.slice(0, 16),
              password,
            };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const data = (await res.json().catch(() => ({}))) as {
        user?: AuthUser;
        token?: string;
        error?: string;
      };

      if (!res.ok || !data.user || !data.token) {
        setError(data.error || 'Authentication failed. Please check your details.');
        return;
      }

      onAuthSuccess(data.user, data.token);
    } catch {
      setError('Could not reach the authentication server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tab === 'login' ? 'Operator Sign In' : 'Create Operator Account'}
        className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-xl bg-[#0D121B] border border-white/12 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#E5A024]" />
            <div>
              <h2 className="font-display text-lg font-bold tracking-wider text-white leading-none">
                OPERATOR ACCOUNT
              </h2>
              <p className="text-[11px] text-slate-400 mt-1">
                Save your callsign and track career kills, headshots &amp; wins
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 pt-4">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#151C28] border border-white/8">
            <button
              type="button"
              disabled={submitting}
              onClick={() => switchTab('login')}
              className={`h-9 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                tab === 'login'
                  ? 'bg-[#E5A024] text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign In</span>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => switchTab('register')}
              className={`h-9 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                tab === 'register'
                  ? 'bg-[#E5A024] text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Create Account</span>
            </button>
          </div>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          {error && (
            <div
              role="alert"
              className="rounded-lg bg-red-950/80 border border-red-500/40 px-3.5 py-2.5 text-xs text-red-200 leading-relaxed"
            >
              {error}
            </div>
          )}

          <div>
            <label htmlFor="auth-username" className="block text-xs font-medium text-slate-300 mb-1">
              Username
            </label>
            <input
              id="auth-username"
              type="text"
              value={username}
              maxLength={20}
              autoComplete="username"
              autoFocus
              required
              placeholder="e.g. ghost_sniper"
              onChange={(e) => {
                setError(null);
                setUsername(e.target.value);
              }}
              className="w-full h-10 px-3.5 rounded-lg bg-[#151C28] border border-white/12 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#E5A024]"
            />
          </div>

          {tab === 'register' && (
            <div>
              <label htmlFor="auth-callsign" className="block text-xs font-medium text-slate-300 mb-1">
                In-Game Callsign
              </label>
              <input
                id="auth-callsign"
                type="text"
                value={callsign}
                maxLength={16}
                placeholder="Displayed in lobbies & kill feed"
                onChange={(e) => {
                  setError(null);
                  setCallsign(e.target.value);
                }}
                className="w-full h-10 px-3.5 rounded-lg bg-[#151C28] border border-white/12 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#E5A024]"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-password" className="block text-xs font-medium text-slate-300 mb-1">
              Password
            </label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                maxLength={128}
                autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                required
                placeholder={tab === 'login' ? 'Enter password' : 'At least 6 characters'}
                onChange={(e) => {
                  setError(null);
                  setPassword(e.target.value);
                }}
                className="w-full h-10 pl-3.5 pr-10 rounded-lg bg-[#151C28] border border-white/12 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#E5A024]"
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {tab === 'register' && (
            <div>
              <label htmlFor="auth-confirm" className="block text-xs font-medium text-slate-300 mb-1">
                Confirm Password
              </label>
              <input
                id="auth-confirm"
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                maxLength={128}
                autoComplete="new-password"
                required
                placeholder="Re-enter password"
                onChange={(e) => {
                  setError(null);
                  setConfirmPassword(e.target.value);
                }}
                className="w-full h-10 px-3.5 rounded-lg bg-[#151C28] border border-white/12 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#E5A024]"
              />
            </div>
          )}

          <div className="pt-1 space-y-2">
            <button
              type="submit"
              disabled={submitting}
              className="w-full h-11 rounded-lg bg-[#E5A024] hover:bg-[#F2AF32] text-slate-950 font-display font-bold text-sm tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              {tab === 'login' ? <LogIn className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
              <span>
                {submitting
                  ? tab === 'login'
                    ? 'Signing In...'
                    : 'Creating Account...'
                  : tab === 'login'
                    ? 'Sign In'
                    : 'Create Account'}
              </span>
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="w-full h-9 rounded-lg bg-transparent hover:bg-white/5 text-xs text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
            >
              Continue as Guest
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
