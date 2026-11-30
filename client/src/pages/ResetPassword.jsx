import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import OpsBackdrop from '../components/OpsBackdrop';
import { api } from '../services/api';

export default function ResetPassword() {
  const [params] = useSearchParams();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const submit = async (event) => {
    event.preventDefault(); setError(''); setMessage('');
    if (password !== confirm) { setError('Passwords do not match.'); return; }
    setWorking(true);
    try { const result = await api('/auth/reset-password', { method: 'POST', body: JSON.stringify({ token: params.get('token'), password }) }); setMessage(result.message); }
    catch (err) { setError(err.message); }
    finally { setWorking(false); }
  };
  return <OpsBackdrop><div className="w-full max-w-md rounded-2xl border border-slate-700/60 bg-slate-900/85 p-8"><h1 className="text-center text-2xl font-bold text-white">Choose a new password</h1>{error && <p className="mt-4 rounded-lg bg-rose-500/10 p-3 text-xs text-rose-200">{error}</p>}{message ? <div className="mt-5 text-center"><p className="text-sm text-emerald-200">{message}</p><Link to="/login" className="mt-4 inline-block text-sm text-sky-300">Sign in</Link></div> : <form onSubmit={submit} className="mt-6 space-y-4"><label className="block text-xs font-medium text-slate-300">New password<input type="password" minLength={8} maxLength={128} required value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/70 px-4 py-3 text-sm text-white outline-none focus:border-sky-400"/></label><label className="block text-xs font-medium text-slate-300">Confirm password<input type="password" minLength={8} maxLength={128} required value={confirm} onChange={(event) => setConfirm(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/70 px-4 py-3 text-sm text-white outline-none focus:border-sky-400"/></label><button disabled={working || !params.get('token')} className="w-full rounded-xl bg-sky-500 py-3 text-sm font-semibold text-white disabled:opacity-60">{working ? 'Updating…' : 'Update password'}</button></form>}</div></OpsBackdrop>;
}
