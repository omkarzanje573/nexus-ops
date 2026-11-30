import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { API_URL, api } from '../services/api';

const managementRoles = ['owner', 'ceo', 'admin', 'manager', 'operations_manager', 'department_manager', 'supervisor', 'asset_manager'];

export default function TaskDetail() {
  const { taskId } = useParams();
  const [task, setTask] = useState(null);
  const [role, setRole] = useState('employee');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [comment, setComment] = useState('');
  const [evidence, setEvidence] = useState({ name: '', url: '', note: '' });
  const load = useCallback(async () => {
    try {
      const [session, item] = await Promise.all([api('/auth/me'), api(`/v1/tasks/${taskId}`)]);
      const orgId = localStorage.getItem('organizationId');
      const membership = session.memberships?.find((entry) => String(entry.organization?._id || entry.organization?.id) === orgId) || session.memberships?.[0];
      setRole(membership?.role || 'employee');
      setTask(item);
      setError('');
    } catch (err) { setError(err.message); }
  }, [taskId]);
  useEffect(() => { const timer = window.setTimeout(load, 0); return () => window.clearTimeout(timer); }, [load]);
  const act = async (path, method, body) => {
    setBusy(true); setError('');
    try { await api(path, { method, body: JSON.stringify(body) }); await load(); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const updateStatus = (status) => {
    const body = { status };
    if (status === 'review') { const workPerformed = window.prompt('Summarize the completed work:'); if (!workPerformed?.trim()) return; body.workPerformed = workPerformed.trim(); body.progress = 100; }
    if (status === 'blocked') { const blocker = window.prompt('What is blocking this task?'); if (!blocker?.trim()) return; body.blocker = blocker.trim(); }
    if (status === 'in-progress' && task.status === 'review') { const reviewNote = window.prompt('What needs correction?'); if (!reviewNote?.trim()) return; body.reviewNote = reviewNote.trim(); }
    act(`/v1/tasks/${taskId}`, 'PATCH', body);
  };
  const uploadAttachment = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 1024 * 1024 || !['application/pdf', 'image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { setError('Choose a PDF, PNG, JPEG, or WebP file up to 1 MB.'); return; }
    const reader = new FileReader();
    setUploading(true); setError('');
    reader.onload = async () => {
      try { await api(`/v1/tasks/${taskId}/attachments`, { method: 'POST', body: JSON.stringify({ name: file.name, dataUrl: reader.result }) }); await load(); }
      catch (err) { setError(err.message); }
      finally { setUploading(false); }
    };
    reader.onerror = () => { setError('Could not read this file.'); setUploading(false); };
    reader.readAsDataURL(file);
  };
  if (!task) return <main className="mx-auto min-h-screen max-w-5xl p-6"><Link to="/dashboard" className="text-sm text-sky-700">← Dashboard</Link><p className="mt-8 text-sm text-slate-500">{error || 'Loading task…'}</p></main>;
  const canReview = managementRoles.includes(role);
  const readOnly = ['auditor', 'viewer'].includes(role);
  const manager = canReview || readOnly;
  const taskPath = `/v1/tasks/${taskId}`;
  return <main className="mx-auto min-h-screen max-w-5xl p-5 md:p-9">
    <Link to="/dashboard" className="text-sm font-medium text-sky-700">← Dashboard</Link>
    <header className="mt-5 flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6">
      <div><p className="text-xs uppercase tracking-wide text-slate-400">{task.type} task · {task.priority}</p><h1 className="mt-2 text-2xl font-semibold text-slate-900">{task.title}</h1><p className="mt-2 text-sm text-slate-600">{task.description || 'No additional instructions.'}</p><p className="mt-3 text-xs text-slate-500">Assigned to {task.assignedTo?.name} · {task.department?.name || 'No department'} · Due {task.dueAt ? new Date(task.dueAt).toLocaleString() : 'No deadline'}</p></div>
      <div className="min-w-48 rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-500">Status · {task.status.replace('-', ' ')}</p><p className="mt-2 text-2xl font-semibold">{task.status === 'completed' ? 100 : task.reportedProgress}%</p><div className="mt-2 h-2 rounded bg-slate-200"><div className="h-2 rounded bg-sky-500" style={{ width: `${task.status === 'completed' ? 100 : task.reportedProgress}%` }}/></div></div>
    </header>
    {error && <p role="alert" className="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
    <section className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4"><div><h2 className="text-sm font-semibold">Files & photos</h2><p className="mt-1 text-xs text-slate-500">PDF, PNG, JPEG, or WebP · up to 1 MB per file</p></div><label className="cursor-pointer rounded-lg border px-3 py-2 text-xs font-medium text-slate-700">{uploading ? 'Uploading…' : 'Upload evidence'}<input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={uploadAttachment} disabled={uploading || readOnly} className="sr-only"/></label><div className="flex w-full flex-wrap gap-2">{task.attachments?.map((file) => <a key={file._id} href={`${API_URL}/v1/tasks/${taskId}/attachments/${file.attachment}?organizationId=${encodeURIComponent(localStorage.getItem('organizationId') || '')}`} className="rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800 underline" target="_blank" rel="noreferrer">{file.name} · {Math.ceil(file.size / 1024)} KB</a>)}</div></section>
    <div className="mt-5 grid gap-5 lg:grid-cols-2">
      <section className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Checklist</h2>{task.checklist?.length ? <ul className="mt-3 space-y-3">{task.checklist.map((item) => <li key={item._id} className="flex gap-3 text-sm"><input type="checkbox" checked={item.completed} onChange={(event) => act(`${taskPath}/checklist/${item._id}`, 'PATCH', { completed: event.target.checked })} disabled={busy || readOnly || task.status === 'completed'}/><span className={item.completed ? 'text-slate-400 line-through' : 'text-slate-700'}>{item.label}</span></li>)}</ul> : <p className="mt-2 text-sm text-slate-400">No checklist items.</p>}</section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Work actions</h2><div className="mt-4 flex flex-wrap gap-2">{!manager && task.status === 'pending' && <button disabled={busy} onClick={() => updateStatus('in-progress')} className="rounded-lg bg-slate-900 px-3 py-2 text-xs text-white">Start work</button>}{!manager && ['in-progress', 'blocked'].includes(task.status) && <><button disabled={busy} onClick={() => updateStatus(task.status === 'blocked' ? 'in-progress' : 'blocked')} className="rounded-lg border px-3 py-2 text-xs">{task.status === 'blocked' ? 'Resume work' : 'Report blocker'}</button><button disabled={busy} onClick={() => updateStatus('review')} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs text-white">Submit for review</button></>}{canReview && task.status === 'review' && <><button disabled={busy} onClick={() => updateStatus('completed')} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs text-white">Verify and complete</button><button disabled={busy} onClick={() => updateStatus('in-progress')} className="rounded-lg border border-amber-300 px-3 py-2 text-xs text-amber-800">Request correction</button></>}</div>{task.reviewNote && <p className="mt-3 text-sm text-amber-700">Correction requested: {task.reviewNote}</p>}<h3 className="mt-6 text-sm font-semibold">Evidence links</h3><form className="mt-3 space-y-2" onSubmit={(event) => { event.preventDefault(); const form = Object.fromEntries(new FormData(event.currentTarget)); act(`${taskPath}/evidence`, 'POST', form); setEvidence({ name: '', url: '', note: '' }); }}><input name="name" required minLength="2" maxLength="180" placeholder="Evidence title" value={evidence.name} onChange={(event) => setEvidence({ ...evidence, name: event.target.value })} className="w-full rounded border px-3 py-2 text-sm"/><input name="url" type="url" placeholder="HTTPS file or photo link" value={evidence.url} onChange={(event) => setEvidence({ ...evidence, url: event.target.value })} className="w-full rounded border px-3 py-2 text-sm"/><input name="note" placeholder="Note (optional)" value={evidence.note} onChange={(event) => setEvidence({ ...evidence, note: event.target.value })} className="w-full rounded border px-3 py-2 text-sm"/><button disabled={busy || readOnly} className="rounded-lg border px-3 py-2 text-xs">Add evidence</button></form><ul className="mt-3 space-y-2">{task.evidence?.map((file) => <li key={file._id} className="text-sm">{file.url ? <a href={file.url} target="_blank" rel="noreferrer" className="text-sky-700 underline">{file.name}</a> : file.name}<span className="ml-2 text-xs text-slate-400">{file.note}</span></li>)}</ul></section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Progress history</h2><ol className="mt-4 space-y-4">{[...(task.progressUpdates || [])].reverse().map((update) => <li key={update._id} className="border-l-2 border-sky-200 pl-4"><p className="text-xs font-semibold capitalize">{update.status.replace('-', ' ')} · {update.progress}%</p><p className="mt-1 text-sm text-slate-600">{update.workPerformed || update.blocker || 'Status changed'}</p>{update.blocker && <p className="mt-1 text-sm text-amber-700">Blocker: {update.blocker}</p>}<p className="mt-1 text-xs text-slate-400">{update.createdBy?.name || 'Team member'} · {new Date(update.createdAt).toLocaleString()}</p></li>)}</ol></section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Comments</h2><div className="mt-3 space-y-3">{task.comments?.map((item) => <article key={item._id} className="rounded-lg bg-slate-50 p-3"><p className="text-sm text-slate-700">{item.body}</p><p className="mt-1 text-xs text-slate-400">{item.author?.name} · {new Date(item.createdAt).toLocaleString()}</p></article>)}</div><form className="mt-4 flex gap-2" onSubmit={(event) => { event.preventDefault(); if (!comment.trim()) return; act(`${taskPath}/comments`, 'POST', { body: comment.trim() }); setComment(''); }}><input value={comment} onChange={(event) => setComment(event.target.value)} maxLength="3000" placeholder="Add a task comment" className="min-w-0 flex-1 rounded border px-3 py-2 text-sm"/><button disabled={busy || readOnly || !comment.trim()} className="rounded-lg bg-slate-900 px-3 py-2 text-xs text-white">Post</button></form></section>
    </div>
  </main>;
}
