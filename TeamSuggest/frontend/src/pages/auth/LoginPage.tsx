import { ArrowRight, CheckCircle2, Eye, EyeOff, Lightbulb, Lock, Mail, Users } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Alert, LoadingBlock } from '../../components/common/Feedback';
import { Dialog } from '../../components/common/Dialog';
import { homePathFor, useAuth } from '../../context/AuthContext';
import { errorMessage } from '../../services/api';
import { authApi } from '../../services/endpoints';
import type { Role } from '../../types/api';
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
  const [registerOpen, setRegisterOpen] = useState(false);
  const [registerRole, setRegisterRole] = useState<Role | null>(null);
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPassword2, setRegPassword2] = useState('');
  const [joiningCode, setJoiningCode] = useState('');
  const [joiningCodeResult, setJoiningCodeResult] = useState('');
  const [employeePending, setEmployeePending] = useState(false);
  const [regError, setRegError] = useState('');
  const [regNotice, setRegNotice] = useState('');
  const [regBusy, setRegBusy] = useState(false);

  useEffect(() => {
    const code = new URLSearchParams(location.search).get('join');
    if (code) {
      setRegisterOpen(true);
      setRegisterRole('EMPLOYEE');
      setJoiningCode(code.toUpperCase());
    }
  }, [location.search]);

  if (status === 'loading') return <div className="p-8"><LoadingBlock label="Checking your account" /></div>;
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

  function closeRegistration() {
    setRegisterOpen(false);
    setRegisterRole(null);
    setEmployeePending(false);
    setJoiningCode('');
    setJoiningCodeResult('');
    setRegError('');
    setRegNotice('');
  }

  async function copyText(value: string, message: string) {
    try {
      await navigator.clipboard.writeText(value);
      setRegNotice(message);
      setRegError('');
    } catch {
      setRegError('Clipboard access failed. Please copy the text manually.');
      setRegNotice('');
    }
  }

  async function shareInviteLink(code: string) {
    const url = `${window.location.origin}/login?join=${encodeURIComponent(code)}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'TeamSuggest team invitation', url });
        setRegNotice('Invite link shared.');
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    await copyText(url, 'Invite link copied.');
  }

  async function submitRegistration() {
    setRegError('');
    if (!EMAIL_RE.test(regEmail.trim())) { setRegError('Enter a valid email address.'); return; }
    if (regPassword.length < 12) { setRegError('Password must be at least 12 characters.'); return; }
    if (regPassword !== regPassword2) { setRegError('Passwords do not match.'); return; }
    setRegBusy(true);
    try {
      const body = { email: regEmail.trim(), password: regPassword, re_enter_password: regPassword2 };
      if (registerRole === 'TEAM_LEAD') {
        const result = await authApi.registerLead(body);
        setJoiningCodeResult(result.joining_code.code);
      } else {
        await authApi.registerEmployeePending(body);
        setEmployeePending(true);
      }
    } catch (err) {
      setRegError(errorMessage(err, 'Registration failed. Please try again.'));
    } finally {
      setRegBusy(false);
    }
  }

  async function submitJoiningCode() {
    setRegError('');
    if (!joiningCode.trim()) { setRegError('Enter your team joining code.'); return; }
    setRegBusy(true);
    try {
      await authApi.registerEmployee({ email: regEmail.trim(), joining_code: joiningCode.trim() });
      const me = await login(regEmail.trim(), regPassword);
      navigate(homePathFor(me.role), { replace: true });
    } catch (err) {
      setRegError(errorMessage(err, 'Joining failed. Please check the code and try again.'));
    } finally {
      setRegBusy(false);
    }
  }

  const inputCls = 'w-full bg-white text-ink border border-rule-gray py-3 rounded-lg font-body text-body-md placeholder:text-muted-olive focus:border-primary focus:ring-2 focus:ring-primary/15';
  return (
    <div className="min-h-screen flex flex-col bg-chalk">
      <header className="px-4 sm:px-8 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-primary-container text-primary inline-flex items-center justify-center" aria-hidden="true"><Lightbulb size={22} /></span>
            <span className="font-headline text-headline-md text-ink">TeamSuggest</span>
          </div>
          <span className="hidden sm:inline font-body text-body-sm text-on-surface-variant">A better way to share ideas at work</span>
        </div>
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-6 px-4 sm:px-8 pb-8">
        <section className="relative overflow-hidden rounded-2xl bg-primary-container p-7 sm:p-10 lg:p-12 flex flex-col justify-between gap-10">
          <div className="absolute -right-20 -top-24 w-72 h-72 rounded-full bg-white/30" aria-hidden="true" />
          <div className="relative flex flex-col gap-6">
            <span className="inline-flex w-fit items-center gap-2 rounded-full bg-white/70 px-3 py-1.5 font-body text-body-sm text-on-primary-container">
              <Users size={16} aria-hidden="true" /> Made for teams
            </span>
            <h1 className="font-headline text-display-lg-mobile md:text-display-lg text-on-primary-container text-balance">Good ideas deserve a clear path forward.</h1>
            <p className="font-body text-body-md text-on-primary-container/80 max-w-prose text-pretty">
              Bring suggestions, thoughtful feedback, and next steps together so your team can make meaningful progress.
            </p>
          </div>
          <ul className="relative grid gap-3">
            {[
              'Share ideas with the people who can move them forward',
              'Keep feedback and decisions in one place',
              'See what your team is working on next',
            ].map((text) => (
              <li key={text} className="flex items-center gap-3 rounded-xl bg-white/60 p-4 text-on-primary-container">
                <CheckCircle2 size={20} className="shrink-0 text-primary" aria-hidden="true" />
                <span className="font-body text-body-sm font-semibold">{text}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="flex items-center justify-center py-4 sm:py-8">
          <div className="surface-card w-full max-w-xl p-6 sm:p-8 flex flex-col gap-6">
            <header className="pb-2">
              <span className="font-body text-body-sm text-on-surface-variant block mb-1">Welcome back</span>
                <h2 className="font-headline text-headline-md text-ink">Sign in to workspace</h2>
              <p className="font-body text-body-sm text-on-surface-variant mt-2">Use your email and password to continue.</p>
            </header>

            {serverError && <Alert tone="error">{serverError}</Alert>}

            <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
              <label className="flex flex-col gap-1.5">
                <span className="font-body text-body-sm text-ink font-bold">Email address</span>
                <div className="relative flex items-center">
                  <Mail size={20} className="text-on-surface-variant absolute left-3 pointer-events-none" aria-hidden="true" />
                  <input id="email" name="email" type="email" autoComplete="email" placeholder="you@company.com" value={email}
                    onChange={(e) => setEmail(e.target.value)} aria-invalid={!!errors.email} className={`${inputCls} pl-10 pr-3`} />
                </div>
                {errors.email && <span role="alert" className="font-body text-body-sm text-secondary">{errors.email}</span>}
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-body text-body-sm text-ink font-bold">Password</span>
                <div className="relative flex items-center">
                  <Lock size={20} className="text-on-surface-variant absolute left-3 pointer-events-none" aria-hidden="true" />
                  <input id="password" name="password" type={reveal ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password"
                    value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!errors.password} className={`${inputCls} pl-10 pr-11`} />
                  <button type="button" aria-label={reveal ? 'Hide password' : 'Show password'} onClick={() => setReveal((r) => !r)}
                    className="absolute right-2 p-1.5 text-on-surface-variant hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary rounded-md">
                    {reveal ? <EyeOff size={20} /> : <Eye size={20} />}
                  </button>
                </div>
                {errors.password && <span role="alert" className="font-body text-body-sm text-secondary">{errors.password}</span>}
              </label>

              <button type="submit" disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 bg-mineral-blue text-on-mineral-blue border border-mineral-blue px-5 py-3 rounded-lg font-body text-body-md font-semibold transition-colors duration-state-change hover:bg-on-primary-container hover:border-on-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60">
                <span>{busy ? 'Signing in…' : 'Enter workspace'}</span>
                {!busy && <ArrowRight size={18} aria-hidden="true" />}
              </button>
            </form>

            <button type="button" onClick={() => { setRegisterOpen(true); setRegisterRole(null); setRegError(''); }}
              className="w-full border border-rule-gray bg-white text-ink px-5 py-3 rounded-lg font-body text-body-sm font-semibold hover:bg-surface-container-low">
              Create an account
            </button>

            <footer className="border-t border-rule-gray pt-4 text-center text-on-surface-variant">
              <span className="font-body text-body-sm">New to TeamSuggest? Create a team lead or employee account to get started.</span>
            </footer>
          </div>
        </section>
      </main>
      <Dialog open={registerOpen} onClose={closeRegistration} title={
        joiningCodeResult ? 'Team joining code' : employeePending ? 'Enter team joining code' : registerRole ? 'Create account' : 'Create an account'
      } eyebrow="Account setup">
        {!registerRole && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button type="button" onClick={() => setRegisterRole('TEAM_LEAD')}
              className="surface-card p-5 text-left hover:bg-surface-container-low hover:border-primary transition-colors">
              <span className="font-body text-body-md font-bold block mb-2">Create Team Lead Account</span>
              <span className="font-body text-body-sm text-on-surface-variant">Create a team and receive a joining code.</span>
            </button>
            <button type="button" onClick={() => setRegisterRole('EMPLOYEE')}
              className="surface-card p-5 text-left hover:bg-surface-container-low hover:border-primary transition-colors">
              <span className="font-body text-body-md font-bold block mb-2">Create Employee Account</span>
              <span className="font-body text-body-sm text-on-surface-variant">Join your team using its joining code.</span>
            </button>
          </div>
        )}

        {registerRole && !employeePending && !joiningCodeResult && (
          <div className="flex flex-col gap-4">
            {regError && <Alert tone="error">{regError}</Alert>}
            <label className="flex flex-col gap-1.5">
              <span className="font-body text-body-sm font-bold">Email address</span>
              <input type="email" value={regEmail} onChange={(e) => setRegEmail(e.target.value)}
                className={inputCls} placeholder="you@company.com" autoComplete="email" />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-body text-body-sm font-bold">New password</span>
              <input type="password" value={regPassword} onChange={(e) => setRegPassword(e.target.value)}
                className={inputCls} placeholder="At least 12 characters" autoComplete="new-password" />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-body text-body-sm font-bold">Re-enter new password</span>
              <input type="password" value={regPassword2} onChange={(e) => setRegPassword2(e.target.value)}
                className={inputCls} autoComplete="new-password" />
            </label>
            <button type="button" disabled={regBusy} onClick={submitRegistration}
              className="bg-mineral-blue text-on-mineral-blue border border-mineral-blue px-5 py-3 rounded-lg font-body text-body-sm font-semibold hover:bg-on-primary-container disabled:opacity-60">
              {regBusy ? 'Creating account…' : 'Continue'}
            </button>
          </div>
        )}

        {employeePending && (
          <div className="flex flex-col gap-4">
            {regError && <Alert tone="error">{regError}</Alert>}
            <label className="flex flex-col gap-1.5">
              <span className="font-body text-body-sm font-bold">Team joining code</span>
              <input value={joiningCode} onChange={(e) => setJoiningCode(e.target.value.toUpperCase())}
                className={`${inputCls} font-mono tracking-wider`} placeholder="TS-..." />
            </label>
            <button type="button" disabled={regBusy} onClick={submitJoiningCode}
              className="bg-mineral-blue text-on-mineral-blue border border-mineral-blue px-5 py-3 rounded-lg font-body text-body-sm font-semibold hover:bg-on-primary-container disabled:opacity-60">
              {regBusy ? 'Joining team…' : 'Join Team'}
            </button>
          </div>
        )}

        {joiningCodeResult && (
          <div className="flex flex-col gap-4">
            <Alert tone="success">Team created successfully.</Alert>
            {regNotice && <Alert tone="success">{regNotice}</Alert>}
            {regError && <Alert tone="error">{regError}</Alert>}
            <span className="font-body text-body-sm text-on-surface-variant">Share this code with your employees</span>
            <div className="border border-rule-gray bg-surface-container-low p-4 rounded-lg font-mono text-xl text-center tracking-wider">{joiningCodeResult}</div>
            <div className="grid grid-cols-2 gap-3">
              <button type="button" onClick={() => copyText(joiningCodeResult, 'Joining code copied.')}
                className="border border-rule-gray bg-white px-4 py-2.5 rounded-lg font-body text-body-sm font-semibold hover:bg-surface-container-low">Copy code</button>
              <button type="button" onClick={() => shareInviteLink(joiningCodeResult)}
                className="border border-rule-gray bg-white px-4 py-2.5 rounded-lg font-body text-body-sm font-semibold hover:bg-surface-container-low">Share link</button>
            </div>
            <button type="button" onClick={async () => {
              try {
                const me = await login(regEmail.trim(), regPassword);
                navigate(homePathFor(me.role), { replace: true });
              } catch (err) { setRegError(errorMessage(err, 'Unable to open workspace.')); }
            }} className="bg-mineral-blue text-on-mineral-blue px-5 py-3 rounded-lg font-body text-body-sm font-semibold hover:bg-on-primary-container">Continue to dashboard</button>
          </div>
        )}
      </Dialog>
    </div>
  );
}
