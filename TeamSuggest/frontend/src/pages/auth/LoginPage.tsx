import { Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Alert, LoadingBlock } from '../../components/common/Feedback';
import { homePathFor, useAuth } from '../../context/AuthContext';
import { errorMessage } from '../../services/api';
import type { Role } from '../../types/api';

// Local-development convenience only; hidden unless VITE_SHOW_DEMO_CREDENTIALS=true (see .env.example).
const SHOW_DEMO = import.meta.env.VITE_SHOW_DEMO_CREDENTIALS === 'true';
const DEMO = [
  { id: 'fill-employee', role: 'ROLE 01 // EMPLOYEE (MAYA LIN)', email: 'employee@teamsuggest.demo', password: 'demo1234' },
  { id: 'fill-lead', role: 'ROLE 02 // TEAM LEAD (ELENA ROSTOVA)', email: 'lead@teamsuggest.demo', password: 'lead1234' },
];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Only follow a `from` redirect if it belongs to the signed-in role's area. */
function safeTarget(from: unknown, role: Role): string {
  const prefix = role === 'TEAM_LEAD' ? '/lead' : '/employee';
  return typeof from === 'string' && (from === prefix || from.startsWith(`${prefix}/`)) ? from : homePathFor(role);
}

export default function LoginPage() {
  const { status, user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [reveal, setReveal] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);

  if (status === 'loading') return <div className="p-8"><LoadingBlock label="RESTORING SESSION" /></div>;
  if (user) return <Navigate to={homePathFor(user.role)} replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!email.trim()) next.email = 'Email is required.';
    else if (!EMAIL_RE.test(email.trim())) next.email = 'Enter a valid email address.';
    if (!password) next.password = 'Password is required.';
    setErrors(next);
    setServerError('');
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const me = await login(email.trim(), password);
      navigate(safeTarget((location.state as { from?: string } | null)?.from, me.role), { replace: true });
    } catch (err) {
      setServerError(errorMessage(err, 'Sign-in failed. Please try again.'));
      setBusy(false);
    }
  }

  const inputCls = 'w-full bg-surface-container-lowest text-ink border border-rule-gray py-2.5 rounded-md font-body text-body-md focus:border-ink focus:ring-0';
  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-ink bg-chalk px-4 md:px-8 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="w-2.5 h-2.5 bg-mineral-blue inline-block" aria-hidden="true" />
          <span className="font-label text-label-lg text-ink uppercase tracking-widest">TEAMSUGGEST</span>
          <span className="text-rule-gray hidden sm:inline" aria-hidden="true">|</span>
          <span className="font-label text-label-sm text-on-surface-variant uppercase hidden sm:inline">INNOVATETECH // SUGGESTION &amp; APPROVAL INDEX</span>
        </div>
        <span className="font-label text-label-sm text-olive-ink uppercase tabular-nums">SECURE SESSION</span>
      </header>

      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12">
        <section className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-rule-gray p-6 md:p-10 flex flex-col justify-between bg-surface-container-low">
          <div className="flex flex-col gap-6">
            <div className="flex items-center justify-between border-b border-rule-gray pb-3">
              <span className="font-label text-label-sm text-olive-ink uppercase">00 // ACCESS GATEWAY</span>
              <span className="font-label text-label-sm text-on-surface-variant uppercase tabular-nums">RBAC-01</span>
            </div>
            <h1 className="font-headline text-display-lg-mobile md:text-display-lg text-ink text-balance">Ideas logged. Decisions traced.</h1>
            <p className="font-body text-body-md text-on-surface-variant max-w-prose text-pretty">
              Project-scoped suggestion and approval cue sheet for InnovateTech engineering teams. Employees propose improvements on assigned projects; Team Leads inspect, remark, and commit status changes.
            </p>
            {SHOW_DEMO && (
              <div className="border border-rule-gray bg-surface-container-lowest rounded-lg overflow-hidden">
                <div className="px-4 py-2.5 border-b border-rule-gray bg-surface-container-low flex items-center justify-between">
                  <span className="font-label text-label-sm text-ink uppercase">DEMO CREDENTIALS</span>
                  <span className="font-label text-label-sm text-olive-ink uppercase">TAP TO FILL</span>
                </div>
                <div className="divide-y divide-rule-gray">
                  {DEMO.map((d) => (
                    <button key={d.id} type="button" id={d.id} onClick={() => { setEmail(d.email); setPassword(d.password); setErrors({}); setServerError(''); }}
                      className="w-full text-left px-4 py-3.5 hover:bg-surface-container-low transition-colors duration-state-change flex items-center justify-between gap-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink">
                      <div className="flex flex-col gap-0.5">
                        <span className="font-label text-label-md text-ink uppercase">{d.role}</span>
                        <span className="font-body text-body-sm text-on-surface-variant tabular-nums">{d.email} · Pass: {d.password}</span>
                      </div>
                      <span className="font-label text-label-sm text-mineral-blue uppercase shrink-0">USE →</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div className="pt-8 border-t border-rule-gray mt-8 flex items-center justify-between gap-4">
            <span className="font-label text-label-sm text-on-surface-variant uppercase">CALIBRATION // FASTAPI + NEON</span>
            <span className="font-label text-label-sm text-olive-ink uppercase tabular-nums">V1.0</span>
          </div>
        </section>

        <section className="lg:col-span-7 p-6 md:p-12 flex items-center justify-center bg-chalk">
          <div className="w-full max-w-md border border-ink bg-surface-container-lowest p-6 md:p-8 rounded-lg flex flex-col gap-6">
            <header className="border-b border-rule-gray pb-4 flex items-center justify-between">
              <div>
                <span className="font-label text-label-sm text-olive-ink uppercase block mb-1">AUTHENTICATION</span>
                <h2 className="font-headline text-headline-md text-ink">Sign in to workspace</h2>
              </div>
              <span className="w-2.5 h-2.5 bg-vermilion inline-block" aria-hidden="true" />
            </header>

            {serverError && <Alert tone="error">{serverError}</Alert>}

            <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-ink uppercase">Email Address</span>
                <div className="relative flex items-center">
                  <Mail size={20} className="text-on-surface-variant absolute left-3 pointer-events-none" aria-hidden="true" />
                  <input id="email" name="email" type="email" autoComplete="email" placeholder="you@company.com" value={email}
                    onChange={(e) => setEmail(e.target.value)} aria-invalid={!!errors.email} className={`${inputCls} pl-10 pr-3`} />
                </div>
                {errors.email && <span role="alert" className="font-body text-body-sm text-secondary">{errors.email}</span>}
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-ink uppercase">Password</span>
                <div className="relative flex items-center">
                  <Lock size={20} className="text-on-surface-variant absolute left-3 pointer-events-none" aria-hidden="true" />
                  <input id="password" name="password" type={reveal ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password"
                    value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!errors.password} className={`${inputCls} pl-10 pr-11`} />
                  <button type="button" aria-label={reveal ? 'Hide password' : 'Show password'} onClick={() => setReveal((r) => !r)}
                    className="absolute right-2 p-1.5 text-on-surface-variant hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink">
                    {reveal ? <EyeOff size={20} /> : <Eye size={20} />}
                  </button>
                </div>
                {errors.password && <span role="alert" className="font-body text-body-sm text-secondary">{errors.password}</span>}
              </label>

              <button type="submit" disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 bg-mineral-blue text-on-mineral-blue border border-mineral-blue px-5 py-3 rounded-md uppercase tracking-wider transition-colors duration-state-change hover:bg-ink hover:border-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-60">
                <span className="font-label text-label-lg">{busy ? 'Signing in…' : 'Enter Workspace'}</span>
              </button>
            </form>

            <footer className="border-t border-rule-gray pt-4 flex items-center justify-between text-on-surface-variant">
              <span className="font-label text-label-sm uppercase">JWT SESSION</span>
              <span className="font-label text-label-sm uppercase">ROLE-BASED ACCESS</span>
            </footer>
          </div>
        </section>
      </main>
    </div>
  );
}
