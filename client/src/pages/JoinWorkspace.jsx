import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import OpsBackdrop from '../components/OpsBackdrop';
import { api } from '../services/api';

export default function JoinWorkspace() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') || '';
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [developmentCode, setDevelopmentCode] = useState('');
  const [invitation, setInvitation] = useState(null);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(Boolean(token));
  const [sessionReady, setSessionReady] = useState(false);

  useEffect(() => {
    if (!token) return;
    let active = true;
    api(`/v1/invitations/preview/${encodeURIComponent(token)}`)
      .then((details) => { if (active) setInvitation(details); })
      .catch((err) => { if (active) setError(err.message); })
      .finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, [token]);

  const submitEmail = async (event) => {
    event.preventDefault(); setError(''); setLoading(true);
    try {
      const result = await api('/v1/invitations/request-link', { method: 'POST', body: JSON.stringify({ email }) });
      setDevelopmentCode(result.developmentCode || '');
      setSent(true);
    } catch (err) { setError(err.message || 'Could not request a verification code. Please try again.'); }
    finally { setLoading(false); }
  };

  const verifyEmail = async (event) => {
    event.preventDefault(); setError(''); setLoading(true);
    try {
      const result = await api('/v1/invitations/verify-email-code', { method: 'POST', body: JSON.stringify({ email, code, password }) });
      localStorage.setItem('nexus_authenticated', 'true');
      localStorage.setItem('organizationId', result.organization._id || result.organization.id);
      setInvitation({ email: result.user.email, role: result.membership.role, organization: result.organization });
      setSessionReady(true);
    } catch (err) { setError(err.message || 'That verification code could not be confirmed. Request a new code and try again.'); }
    finally { setLoading(false); }
  };

  const openDashboard = async () => {
    if (sessionReady) { navigate('/dashboard', { replace: true }); return; }
    setLoading(true); setError('');
    try {
      const result = await api('/v1/invitations/complete-by-link', { method: 'POST', body: JSON.stringify({ token, password }) });
      localStorage.setItem('nexus_authenticated', 'true');
      localStorage.setItem('organizationId', result.organization._id || result.organization.id);
      sessionStorage.removeItem('nexus_invitation_token');
      navigate('/dashboard', { replace: true });
    } catch (err) { setError(err.message || 'Could not join this workspace. Ask your workspace owner to resend the invitation.'); }
    finally { setLoading(false); }
  };

  return <OpsBackdrop><main className="w-full max-w-md rounded-2xl border border-slate-700/60 bg-slate-900/85 p-8 shadow-[0_0_50px_rgba(14,165,233,0.18)]">
    <div className="mb-7 text-center"><div className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-xl bg-sky-500/15 text-xl text-sky-300">＋</div><h1 className="text-2xl font-bold text-white">Join your company</h1><p className="mt-2 text-sm text-slate-400">Enter the work email your workspace owner or manager invited. We’ll send a secure verification code.</p></div>
    {checking ? <p className="text-center text-sm text-slate-400">Checking your invitation link…</p> : invitation ? <>
      <div role="status" className="rounded-xl border border-emerald-400/20 bg-emerald-500/10 p-4 text-center text-sm text-emerald-100"><p>Invitation for <strong>{invitation.email}</strong>.</p><p className="mt-2">Join <strong>{invitation.organization.name}</strong> as <strong className="capitalize">{invitation.role.replaceAll('_', ' ')}</strong>.</p></div>
      {error && <p role="alert" className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">{error}</p>}
      <form onSubmit={(event) => { event.preventDefault(); openDashboard(); }} className="mt-5 space-y-3">
        {!invitation.existingAccount && <label className="block text-xs font-medium text-slate-300">Create a password for future sign-ins<input required type="password" minLength={8} maxLength={128} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/70 px-4 py-3 text-sm text-white outline-none focus:border-sky-400" /></label>}
        <button type="submit" disabled={loading} className="w-full rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 py-3 text-sm font-semibold text-white disabled:opacity-60">{loading ? 'Joining…' : 'Accept invitation and open dashboard'}</button>
      </form>
    </> : sent ? <div className="rounded-xl border border-sky-400/20 bg-sky-500/10 p-4 text-sm text-sky-100"><p className="mb-4 text-center">{developmentCode ? 'Email is not configured, so use this local development code:' : <>If an active invitation matches <strong>{email}</strong>, a verification code has been sent.</>}</p>{developmentCode && <p role="status" className="mb-4 rounded-lg border border-amber-300/30 bg-amber-400/10 p-3 text-center text-xs text-amber-100">Local development code: <strong className="ml-1 font-mono text-base tracking-widest">{developmentCode}</strong></p>}{error && <p role="alert" className="mb-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">{error}</p>}<form onSubmit={verifyEmail} className="space-y-3"><label className="block text-xs font-medium text-slate-300">Six-digit verification code<input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => { setCode(event.target.value.replace(/\D/g, '').slice(0, 6)); setError(''); }} placeholder="123456" className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/70 px-4 py-3 text-center text-lg tracking-[0.35em] text-white outline-none focus:border-sky-400" /></label><label className="block text-xs font-medium text-slate-300">Create a password for future sign-ins<input required type="password" minLength={8} maxLength={128} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/70 px-4 py-3 text-sm text-white outline-none focus:border-sky-400" /></label><button disabled={loading} className="w-full rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 py-3 text-sm font-semibold text-white disabled:opacity-60">{loading ? 'Verifying…' : 'Verify email and join workspace'}</button></form><button type="button" onClick={() => { setSent(false); setCode(''); setPassword(''); setDevelopmentCode(''); setError(''); }} className="mt-3 block w-full text-center text-xs text-sky-300 underline">Use another email</button></div> : <>
      {error && <p role="alert" className="mb-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">{error}</p>}
      <form onSubmit={submitEmail} className="space-y-4"><label className="block text-xs font-medium text-slate-300">Work email<input required type="email" autoComplete="email" value={email} onChange={(event) => { setEmail(event.target.value); setError(''); }} placeholder="you@company.com" className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/70 px-4 py-3 text-sm text-white outline-none focus:border-sky-400" /></label><button disabled={loading} className="w-full rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 py-3 text-sm font-semibold text-white disabled:opacity-60">{loading ? 'Sending code…' : 'Verify work email'}</button></form>
    </>}
    {!invitation && !checking && <p className="mt-6 text-center text-xs text-slate-400">Already have an account? <Link to="/login" className="ml-1 text-sky-300">Sign in</Link></p>}
  </main></OpsBackdrop>;
}
