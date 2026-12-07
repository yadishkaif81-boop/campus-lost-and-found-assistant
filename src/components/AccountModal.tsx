import { useState, type FormEvent } from 'react';
import { Loader2, LogOut, ShieldCheck, UserCheck, X } from 'lucide-react';
import type { AuthUser, UserRole } from '../types/campus';

interface AccountModalProps {
  open: boolean;
  currentUser: AuthUser | null;
  onClose: () => void;
  onAuthenticated: (token: string, user: AuthUser) => void;
  onSignOut: () => void;
  onOpenPortal: () => void;
}

export function AccountModal({
  open,
  currentUser,
  onClose,
  onAuthenticated,
  onSignOut,
  onOpenPortal,
}: AccountModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [collegeId, setCollegeId] = useState('');
  const [role, setRole] = useState<UserRole>('student');
  const [contactInfo, setContactInfo] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        mode === 'login'
          ? { email: email.trim(), password }
          : {
              name: name.trim(),
              email: email.trim(),
              collegeId: collegeId.trim() || null,
              role,
              contactInfo: contactInfo.trim() || null,
              password,
            };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Authentication failed.');
      }
      setPassword('');
      onAuthenticated(data.token, data.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete authentication.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
    >
      <div className="surface-card max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-blue-600" aria-hidden="true" />
            <h2 id="account-modal-title" className="text-base font-bold text-slate-900">
              {currentUser
                ? 'Campus Account'
                : mode === 'login'
                  ? 'Sign In to FindIt AI'
                  : 'Create Campus Account'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account modal"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {currentUser ? (
          <div className="space-y-5 p-6">
            <div className="surface-recessed rounded-xl p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-base font-bold text-slate-900">{currentUser.name}</p>
                <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold capitalize text-blue-700">
                  {currentUser.role}
                </span>
              </div>
              <p className="mt-1 text-xs font-medium text-slate-600">{currentUser.email}</p>
              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                {currentUser.collegeId && (
                  <span className="font-mono font-medium text-slate-700">
                    ID: {currentUser.collegeId}
                  </span>
                )}
                {currentUser.contactInfo && <span>Contact: {currentUser.contactInfo}</span>}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  onSignOut();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-50"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sign Out
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPortal();
                }}
                className="btn-primary-cobalt rounded-xl px-4 py-2 text-xs font-semibold text-white"
              >
                Open My Portal
              </button>
            </div>
          </div>
        ) : (
          <div className="p-6">
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                  mode === 'login'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                  mode === 'register'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Register
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
                >
                  {error}
                </div>
              )}

              {mode === 'register' && (
                <>
                  <div>
                    <span className="block text-xs font-semibold text-slate-700">Account Role</span>
                    <div className="mt-1.5 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setRole('student')}
                        className={`rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                          role === 'student'
                            ? 'border-blue-600 bg-blue-50 text-blue-950'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300'
                        }`}
                      >
                        <span className="block font-semibold">Student</span>
                        <span className="mt-0.5 block text-[11px] text-slate-500">
                          Report &amp; claim items
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setRole('finder')}
                        className={`rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                          role === 'finder'
                            ? 'border-blue-600 bg-blue-50 text-blue-950'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300'
                        }`}
                      >
                        <span className="block font-semibold">Finder</span>
                        <span className="mt-0.5 block text-[11px] text-slate-500">
                          Turn in found items
                        </span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="auth-name" className="block text-xs font-semibold text-slate-700">
                      Full Name
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      required
                      minLength={2}
                      placeholder="e.g., Maya Lin"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                    />
                  </div>
                </>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-semibold text-slate-700">
                  College Email Address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  placeholder="you@college.edu"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                />
              </div>

              {mode === 'register' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="auth-college-id"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Student / Staff ID <span className="font-normal text-slate-400">(Optional)</span>
                    </label>
                    <input
                      id="auth-college-id"
                      type="text"
                      placeholder="e.g., STU-2049"
                      value={collegeId}
                      onChange={(e) => setCollegeId(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="auth-contact"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Phone / Contact <span className="font-normal text-slate-400">(Optional)</span>
                    </label>
                    <input
                      id="auth-contact"
                      type="text"
                      placeholder="555-0142"
                      value={contactInfo}
                      onChange={(e) => setContactInfo(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                    />
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-700">
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={mode === 'register' ? 6 : 1}
                  placeholder={mode === 'register' ? 'Minimum 6 characters' : 'Enter password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                />
              </div>

              <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden="true" />
                Passwords are salted &amp; hashed server-side; session stays in memory.
              </p>

              <button
                type="submit"
                disabled={submitting}
                className="btn-primary-cobalt inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {mode === 'login' ? 'Sign In' : 'Create Account'}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
