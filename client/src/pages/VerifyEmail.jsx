import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import OpsBackdrop from '../components/OpsBackdrop';
import { api } from '../services/api';

export default function VerifyEmail() {
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [email, setEmail] = useState(location.state?.email || (() => { try { return JSON.parse(localStorage.getItem('nexus_onboarding') || '{}').email || ''; } catch { return ''; } })());
  const [error, setError] = useState('');
  const [verificationUrl, setVerificationUrl] = useState('');
  const [working, setWorking] = useState(false);
  const token = params.get('token');

  useEffect(() => {
    if (!token) return;
    let active = true;
    api('/auth/verify-email', { method: 'POST', body: JSON.stringify({ token }) })
      .then(({ user }) => {
        if (!active) return;
        localStorage.setItem('nexus_authenticated', 'true');
        localStorage.setItem('nexus_onboarding', JSON.stringify({ operatorName: user.name, email: user.email, emailVerified: true }));
        const destination = localStorage.getItem('nexus_after_verification') || '/create-org';
        localStorage.removeItem('nexus_after_verification');
        navigate(destination, { replace: true });
      })
      .catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [navigate, token]);

  const resend = async (event) => {
    event.preventDefault(); setWorking(true); setError(''); setVerificationUrl('');
    try {
      const result = await api('/auth/resend-verification', { method: 'POST', body: JSON.stringify({ email }) });
      if (result.developmentVerificationUrl) setVerificationUrl(result.developmentVerificationUrl);
      else setError(result.message);
    } catch (err) { setError(err.message); }
    finally { setWorking(false); }
  };

  return <OpsBackdrop><div className="w-full max-w-md rounded-2xl border border-slate-700/60 bg-slate-900/85 p-8 shadow-[0_0_50px_rgba(14,165,233,0.18)]"><div className="mb-7 text-center"><div className="mx-auto mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-300">✉</div><h1 className="text-2xl font-bold text-white">Verify your email</h1><p className="mt-2 text-sm text-slate-400">{token ? 'Confirming your verification link…' : `Open the verification link sent to ${email || 'your email address'}.`}</p></div>{error && <div className="mb-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">{error}</div>}{verificationUrl && <div className="mb-4 rounded-lg border border-sky-400/30 bg-sky-500/10 p-4 text-xs text-sky-100"><p>Local development verification link:</p><a className="mt-2 block break-all underline" href={verificationUrl}>Verify this email</a></div>}{!token && <form onSubmit={resend} className="space-y-4"><label className="block text-xs font-medium text-slate-300">Email address<input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/70 px-4 py-3 text-sm text-white outline-none focus:border-sky-400"/></label><button disabled={working} className="w-full rounded-xl bg-sky-500 py-3 text-sm font-semibold text-white disabled:opacity-60">{working ? 'Sending…' : 'Resend verification link'}</button></form>}<p className="mt-6 text-center text-xs text-slate-400">Already verified? <Link to="/login" className="font-semibold text-sky-300">Sign in</Link></p></div></OpsBackdrop>;
}
