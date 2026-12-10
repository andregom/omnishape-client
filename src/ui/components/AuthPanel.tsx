import { memo, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../store/authStore';

type Mode = 'login' | 'register';

/** Browser autofill hints per form mode (lets password managers offer the right entry). */
const AUTOFILL_HINT: Record<Mode, string> = {
  login: 'current-password',
  register: 'new-password',
};

/** Header control: "Sign in" popover when anonymous, e-mail + "Sign out" when authenticated. */
export const AuthPanel = memo(function AuthPanel() {
  const { t } = useTranslation();
  const status = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);
  const error = useAuthStore((s) => s.error);
  const login = useAuthStore((s) => s.login);
  const register = useAuthStore((s) => s.register);
  const logout = useAuthStore((s) => s.logout);
  const clearError = useAuthStore((s) => s.clearError);

  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const toggleOpen = useCallback(() => {
    clearError();
    setOpen((o) => !o);
  }, [clearError]);

  const toggleMode = useCallback(() => {
    clearError();
    setMode((m) => (m === 'login' ? 'register' : 'login'));
  }, [clearError]);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const ok = mode === 'login' ? await login(email, password) : await register(email, password);
      if (ok) {
        setPassword('');
        setOpen(false);
      }
    },
    [mode, email, password, login, register],
  );

  if (status === 'authenticated' && user) {
    return (
      <div className="flex items-center gap-2 text-xs text-slate-400">
        <span className="hidden max-w-40 truncate md:inline" title={user.email}>
          {user.email}
        </span>
        <button
          onClick={() => void logout()}
          className="rounded bg-slate-700/60 px-2 py-1 font-medium text-slate-300 hover:bg-slate-600"
        >
          {t('auth.logout')}
        </button>
      </div>
    );
  }

  const pending = status === 'pending';

  return (
    <div className="relative">
      <button
        onClick={toggleOpen}
        aria-expanded={open}
        className="rounded bg-indigo-600/80 px-2 py-1 text-xs font-medium text-white hover:bg-indigo-500 sm:px-3"
      >
        {t('auth.login')}
      </button>
      {open && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="absolute right-0 z-20 mt-2 flex w-64 flex-col gap-2 rounded border border-slate-700 bg-slate-900 p-3 text-xs shadow-xl"
        >
          <p className="font-medium text-slate-200">
            {mode === 'login' ? t('auth.loginTitle') : t('auth.registerTitle')}
          </p>
          <input
            type="email"
            required
            autoComplete="email"
            placeholder={t('auth.emailLabel')}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-slate-100 outline-none focus:border-slate-500"
          />
          <input
            type="password"
            required
            minLength={mode === 'register' ? 8 : undefined}
            autoComplete={AUTOFILL_HINT[mode]}
            placeholder={t('auth.passwordLabel')}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-slate-100 outline-none focus:border-slate-500"
          />
          {error && (
            <p role="alert" className="text-red-400">
              {t(`errors.${error}`, { defaultValue: t('errors.unknown') })}
            </p>
          )}
          <button
            type="submit"
            disabled={pending}
            className="rounded bg-indigo-600 px-2 py-1.5 font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {pending ? t('auth.pending') : mode === 'login' ? t('auth.submitLogin') : t('auth.submitRegister')}
          </button>
          <button type="button" onClick={toggleMode} className="text-slate-400 hover:text-slate-200">
            {mode === 'login' ? t('auth.switchToRegister') : t('auth.switchToLogin')}
          </button>
        </form>
      )}
    </div>
  );
});
