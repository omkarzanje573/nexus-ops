import { useState } from 'react';
import { Link } from 'react-router-dom';
import OpsBackdrop from '../components/OpsBackdrop';
import { api } from '../services/api';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [resetUrl, setResetUrl] = useState('');
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const submit = async (event) => {
    event.preventDefault(); setWorking(true); setError(''); setMessage(''); setResetUrl('');
    try { const result = await api('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }); setMessage(result.message); if (result.developmentResetUrl) setResetUrl(result.developmentResetUrl); }
    catch (err) { setError(err.message); }
    finally { setWorking(false); }
  };
  return <OpsBackdrop><div className="w-full max-w-md rounded-2xl border border-slate-700/60 bg-slate-900/85 p-8"><h1 className="text-center text-2xl font-bold text-white">Reset your password</h1><p className="mb-6 mt-2 text-center text-sm text-slate-400">We’ll send a secure reset link if the account exists.</p>{error && <p className="mb-4 rounded-lg bg-rose-500/10 p-3 text-xs text-rose-200">{error}</p>}{message && <p className="mb-4 rounded-lg bg-emerald-500/10 p-3 text-xs text-emerald-200">{message}</p>}{resetUrl && <a href={resetUrl} className="mb-4 block break-all rounded-lg border border-sky-400/30 bg-sky-500/10 p-3 text-xs text-sky-200 underline">Continue to local development password reset</a>}<form onSubmit={submit} className="space-y-4"><label className="block text-xs font-medium text-slate-300">Work email<input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/70 px-4 py-3 text-sm text-white outline-none focus:border-sky-400"/></label><button disabled={working} className="w-full rounded-xl bg-sky-500 py-3 text-sm font-semibold text-white disabled:opacity-60">{working ? 'Requesting…' : 'Send reset link'}</button></form><p className="mt-6 text-center text-xs text-slate-400"><Link to="/login" className="text-sky-300">Back to sign in</Link></p></div></OpsBackdrop>;
}
