import { Eye, EyeOff, Lock, Mail } from 'lucide-react';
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

            <button type="button" onClick={() => { setRegisterOpen(true); setRegisterRole(null); setRegError(''); }}
              className="w-full border border-rule-gray text-ink px-5 py-3 rounded-md font-label text-label-md uppercase hover:border-ink">
              Create an account
            </button>

            <footer className="border-t border-rule-gray pt-4 flex items-center justify-between text-on-surface-variant">
              <span className="font-label text-label-sm uppercase">JWT SESSION</span>
              <span className="font-label text-label-sm uppercase">ROLE-BASED ACCESS</span>
            </footer>
          </div>
        </section>
      </main>
      <Dialog open={registerOpen} onClose={closeRegistration} title={
        joiningCodeResult ? 'Team joining code' : employeePending ? 'Enter team joining code' : registerRole ? 'Create account' : 'Create an account'
      } eyebrow="REGISTRATION">
        {!registerRole && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button type="button" onClick={() => setRegisterRole('TEAM_LEAD')}
              className="border border-ink p-5 rounded-md text-left hover:bg-surface-container-low">
              <span className="font-label text-label-md uppercase block mb-2">Create Team Lead Account</span>
              <span className="font-body text-body-sm text-on-surface-variant">Create a team and receive a joining code.</span>
            </button>
            <button type="button" onClick={() => setRegisterRole('EMPLOYEE')}
              className="border border-rule-gray p-5 rounded-md text-left hover:border-ink">
              <span className="font-label text-label-md uppercase block mb-2">Create Employee Account</span>
              <span className="font-body text-body-sm text-on-surface-variant">Join the team of a Team Lead.</span>
            </button>
          </div>
        )}

        {registerRole && !employeePending && !joiningCodeResult && (
          <div className="flex flex-col gap-4">
            {regError && <Alert tone="error">{regError}</Alert>}
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md uppercase">Email Address</span>
              <input type="email" value={regEmail} onChange={(e) => setRegEmail(e.target.value)}
                className={inputCls} placeholder="you@company.com" autoComplete="email" />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md uppercase">New Password</span>
              <input type="password" value={regPassword} onChange={(e) => setRegPassword(e.target.value)}
                className={inputCls} placeholder="At least 12 characters" autoComplete="new-password" />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md uppercase">Re-enter New Password</span>
              <input type="password" value={regPassword2} onChange={(e) => setRegPassword2(e.target.value)}
                className={inputCls} autoComplete="new-password" />
            </label>
            <button type="button" disabled={regBusy} onClick={submitRegistration}
              className="bg-mineral-blue text-on-mineral-blue border border-mineral-blue px-5 py-3 rounded-md font-label text-label-md uppercase disabled:opacity-60">
              {regBusy ? 'Creating account…' : 'Continue'}
            </button>
          </div>
        )}

        {employeePending && (
          <div className="flex flex-col gap-4">
            {regError && <Alert tone="error">{regError}</Alert>}
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md uppercase">Team Joining Code</span>
              <input value={joiningCode} onChange={(e) => setJoiningCode(e.target.value.toUpperCase())}
                className={`${inputCls} font-mono tracking-wider`} placeholder="TS-..." />
            </label>
            <button type="button" disabled={regBusy} onClick={submitJoiningCode}
              className="bg-mineral-blue text-on-mineral-blue border border-mineral-blue px-5 py-3 rounded-md font-label text-label-md uppercase disabled:opacity-60">
              {regBusy ? 'Joining team…' : 'Join Team'}
            </button>
          </div>
        )}

        {joiningCodeResult && (
          <div className="flex flex-col gap-4">
            <Alert tone="success">Team created successfully.</Alert>
            {regNotice && <Alert tone="success">{regNotice}</Alert>}
            {regError && <Alert tone="error">{regError}</Alert>}
            <span className="font-label text-label-sm text-on-surface-variant uppercase">Share this code with employees</span>
            <div className="border border-ink p-4 rounded-md font-mono text-xl text-center tracking-wider">{joiningCodeResult}</div>
            <div className="grid grid-cols-2 gap-3">
              <button type="button" onClick={() => copyText(joiningCodeResult, 'Joining code copied.')}
                className="border border-ink px-4 py-2.5 rounded-md font-label text-label-md uppercase">Copy Code</button>
              <button type="button" onClick={() => shareInviteLink(joiningCodeResult)}
                className="border border-ink px-4 py-2.5 rounded-md font-label text-label-md uppercase">Share Link</button>
            </div>
            <button type="button" onClick={async () => {
              try {
                const me = await login(regEmail.trim(), regPassword);
                navigate(homePathFor(me.role), { replace: true });
              } catch (err) { setRegError(errorMessage(err, 'Unable to open workspace.')); }
            }} className="bg-mineral-blue text-on-mineral-blue px-5 py-3 rounded-md font-label text-label-md uppercase">Continue to Dashboard</button>
          </div>
        )}
      </Dialog>
    </div>
  );
}
