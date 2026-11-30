import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../services/api';
import { dashboardPathForRole } from '../utils/dashboardRoutes';

const roles = ['employee', 'technician', 'supervisor', 'manager', 'operations_manager', 'department_manager', 'hr_manager', 'asset_manager', 'admin', 'ceo'];
const teamRoles = ['employee', 'technician'];
const emptyInvite = { name: '', email: '', role: 'employee', department: '', reportingManager: '', supervisor: '', project: '', message: '' };
const titleCase = (value = '') => value.replaceAll('_', ' ').replaceAll('-', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());

function parseCsv(text) {
  const records = [];
  let row = []; let value = ''; let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '"' && text[i + 1] === '"' && quoted) { value += '"'; i += 1; }
    else if (char === '"') quoted = !quoted;
    else if (char === ',' && !quoted) { row.push(value.trim()); value = ''; }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      row.push(value.trim()); value = '';
      if (row.some(Boolean)) records.push(row);
      row = [];
    } else value += char;
  }
  row.push(value.trim()); if (row.some(Boolean)) records.push(row);
  const headers = (records.shift() || []).map((header) => header.toLowerCase().trim());
  return records.map((fields) => Object.fromEntries(headers.map((header, index) => [header, fields[index] || ''])));
}

export default function PeopleAccess({ view = 'people' }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState({ members: [], invitations: [], departments: [], projects: [], assets: [], locations: [], employees: [], onboarding: [], organization: null, role: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [invite, setInvite] = useState(emptyInvite);
  const [rows, setRows] = useState([{ ...emptyInvite }]);
  const [csvRows, setCsvRows] = useState([]);
  const [employeeForm, setEmployeeForm] = useState({ fullName: '', email: '', employeeCode: '', role: 'employee', department: '', jobTitle: '', reportingManager: '', supervisor: '', location: '', joiningDate: '', skills: '', projects: [], assets: [] });
  const [onboardingTask, setOnboardingTask] = useState({});

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const session = await api('/auth/me');
      const memberships = session?.memberships || [];
      const organizationId = localStorage.getItem('organizationId');
      const membership = memberships.find((item) => String(item.organization?._id || item.organization?.id) === organizationId) || memberships[0];
      if (!membership) { navigate('/create-org', { replace: true }); return; }
      const actualOrgId = membership.organization?._id || membership.organization?.id;
      if (actualOrgId) localStorage.setItem('organizationId', actualOrgId);
      const managerOnlyPath = location.pathname.startsWith('/manager/');
      const role = String(membership.role || '').toLowerCase();
      const allowed = managerOnlyPath ? !['employee', 'technician', 'auditor', 'viewer'].includes(role) : ['owner', 'ceo', 'admin', 'hr_manager'].includes(role);
      if (!allowed) { navigate(dashboardPathForRole(role), { replace: true }); return; }
      const results = await Promise.all([
        api('/v1/members'), api('/v1/invitations'), api('/v1/departments'), api('/v1/projects').catch(() => []),
        api('/v1/employees'), api('/v1/onboarding').catch(() => []), api('/v1/assets').catch(() => []), api('/v1/locations').catch(() => []), api('/v1/settings'),
      ]);
      setData({ members: results[0] || [], invitations: results[1] || [], departments: results[2] || [], projects: results[3] || [], employees: results[4] || [], onboarding: results[5] || [], assets: results[6] || [], locations: results[7] || [], organization: results[8], role });
    } catch (err) {
      setError(err.message);
      if (/sign in|unauthenticated/i.test(err.message)) navigate('/login', { replace: true });
    } finally { setLoading(false); }
  }, [location.pathname, navigate]);

  useEffect(() => {
    const timer = window.setTimeout(() => { load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const managerView = location.pathname.startsWith('/manager/');
  const showInvitationActions = managerView && !['owner', 'ceo'].includes(data.role);
  const base = managerView ? '/manager' : '/owner';
  const scopedRoles = managerView ? teamRoles : roles;
  const activeMembers = data.members.filter((member) => member.active && member.user);
  const stats = useMemo(() => ({
    people: data.members.length,
    active: data.members.filter((member) => member.active).length,
    suspended: data.members.filter((member) => !member.active).length,
    pending: data.invitations.filter((item) => !item.acceptedAt && !item.revokedAt && new Date(item.expiresAt) > new Date()).length,
    managers: data.members.filter((member) => ['manager', 'operations_manager', 'department_manager'].includes(member.role)).length,
    supervisors: data.members.filter((member) => member.role === 'supervisor').length,
    employees: data.members.filter((member) => member.role === 'employee').length,
    departments: data.departments.length,
  }), [data]);
  const filteredMembers = useMemo(() => data.members.filter((member) => {
    const roleFilter = params.get('role'); const statusFilter = params.get('status');
    const haystack = `${member.user?.name || ''} ${member.user?.email || ''} ${member.role} ${member.department?.name || ''}`.toLowerCase();
    const roleMatches = !roleFilter || (roleFilter === 'manager' ? ['manager', 'operations_manager', 'department_manager'].includes(member.role) : member.role === roleFilter);
    return roleMatches && (!statusFilter || (statusFilter === 'active' ? member.active : !member.active)) && haystack.includes(search.toLowerCase());
  }), [data.members, params, search]);

  const inviteOne = async (item = invite) => {
    setError(''); setNotice('');
    try {
      const payload = { ...item };
      for (const key of ['department', 'reportingManager', 'supervisor', 'project']) if (!payload[key]) delete payload[key];
      const result = await api('/v1/invitations', { method: 'POST', body: JSON.stringify(payload) });
      setNotice(result.acceptanceToken ? `Invitation created for ${item.email}. Copy this one-time link: ${window.location.origin}/join?token=${result.acceptanceToken}` : `Invitation sent to ${item.email}.`);
      setInvite(emptyInvite); await load();
    } catch (err) { setError(err.message); }
  };
  const inviteEmployeeRecord = async (employee) => {
    try {
      const result = await api('/v1/invitations', { method: 'POST', body: JSON.stringify({ name: employee.fullName, email: employee.email, role: employee.role || 'employee', ...(employee.department?._id || employee.department ? { department: employee.department?._id || employee.department } : {}), ...(employee.reportingManager ? { reportingManager: employee.reportingManager._id || employee.reportingManager } : {}), ...(employee.supervisor ? { supervisor: employee.supervisor._id || employee.supervisor } : {}), ...(employee.projects?.length ? { projects: employee.projects.map((project) => project._id || project) } : {}) }) });
      setNotice(result.acceptanceToken ? `Invitation created for ${employee.email}. Copy this one-time link: ${window.location.origin}/join?token=${result.acceptanceToken}` : `Invitation sent to ${employee.email}.`);
      await load();
    } catch (err) { setError(err.message); }
  };

  const sendBulk = async () => {
    setError(''); setNotice('');
    const prepared = csvRows.length ? csvRows : rows.filter((row) => row.email.trim());
    if (!prepared.length) { setError('Add at least one person before sending invitations.'); return; }
    const missingReferences = prepared.flatMap((item) => [
      item.department && !data.departments.some((department) => department.name.toLowerCase() === String(item.department).toLowerCase()) ? `${item.email}: unknown department "${item.department}"` : '',
      item.manager && !activeMembers.some((member) => member.user.email.toLowerCase() === String(item.manager).toLowerCase()) ? `${item.email}: manager "${item.manager}" not found` : '',
      item.supervisor && !activeMembers.some((member) => member.user.email.toLowerCase() === String(item.supervisor).toLowerCase()) ? `${item.email}: supervisor "${item.supervisor}" not found` : '',
      item.project && !data.projects.some((project) => project.name.toLowerCase() === String(item.project).toLowerCase()) ? `${item.email}: project "${item.project}" not found` : '',
    ].filter(Boolean));
    if (missingReferences.length) { setError(`Correct the CSV preview before sending: ${missingReferences.join('; ')}`); return; }
    try {
      const invitations = prepared.map((item) => {
        const department = data.departments.find((entry) => entry.name.toLowerCase() === String(item.department || '').toLowerCase());
        const manager = activeMembers.find((entry) => entry.user.email.toLowerCase() === String(item.manager || '').toLowerCase());
        const supervisor = activeMembers.find((entry) => entry.user.email.toLowerCase() === String(item.supervisor || '').toLowerCase());
        const project = data.projects.find((entry) => entry.name.toLowerCase() === String(item.project || '').toLowerCase());
        return { name: item.name || '', email: item.email || '', role: item.role || 'employee', ...(department ? { department: department._id } : {}), ...(manager ? { reportingManager: manager.user._id } : {}), ...(supervisor ? { supervisor: supervisor.user._id } : {}), ...(project ? { project: project._id } : {}) };
      });
      const result = await api('/v1/invitations/bulk', { method: 'POST', body: JSON.stringify({ invitations }) });
      const failures = (result.results || []).filter((entry) => entry.status === 'failed');
      const manualLinks = (result.results || []).filter((entry) => entry.acceptanceToken).map((entry) => `${entry.email}: ${window.location.origin}/join?token=${encodeURIComponent(entry.acceptanceToken)}`);
      setNotice(`${result.created} invitation(s) created, ${result.failed} failed.${manualLinks.length ? ` Share these invite links: ${manualLinks.join(' | ')}` : ''}${failures.length ? ` Errors: ${failures.map((entry) => `${entry.email}: ${entry.error}`).join('; ')}` : ''}`);
      setRows([{ ...emptyInvite }]); setCsvRows([]); await load();
    } catch (err) { setError(err.message); }
  };

  const handleFile = async (file) => {
    if (!file) return;
    const parsed = parseCsv(await file.text());
    const normalized = parsed.map((row) => ({ name: row.name || row.fullname || '', email: row.email || '', role: (row.role || 'employee').toLowerCase().replaceAll(' ', '_'), department: row.department || '', manager: row.manager || row.reportingmanager || '', supervisor: row.supervisor || '', project: row.project || '' }));
    setCsvRows(normalized);
    setError(normalized.some((row) => !/^\S+@\S+\.\S+$/.test(row.email)) ? 'Some CSV rows have missing or invalid email addresses. Correct them in the preview before importing.' : '');
  };
  const updateCsvCell = (index, field, value) => setCsvRows((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, [field]: value } : row));

  const createEmployee = async (event) => {
    event.preventDefault(); setError(''); setNotice('');
    try {
      const payload = { ...employeeForm, skills: employeeForm.skills.split(',').map((item) => item.trim()).filter(Boolean) };
      for (const key of ['department', 'reportingManager', 'supervisor', 'location', 'joiningDate']) if (!payload[key]) delete payload[key];
      await api('/v1/employees', { method: 'POST', body: JSON.stringify(payload) });
      setNotice('Employee record created without granting account access.'); setEmployeeForm({ fullName: '', email: '', employeeCode: '', role: 'employee', department: '', jobTitle: '', reportingManager: '', supervisor: '', location: '', joiningDate: '', skills: '', projects: [], assets: [] }); await load();
    } catch (err) { setError(err.message); }
  };

  const startOnboarding = async (employeeId) => {
    try {
      const checklist = [{ title: 'Complete employee profile' }, { title: 'Review workspace policies' }, { title: 'Meet the team' }];
      await api('/v1/onboarding', { method: 'POST', body: JSON.stringify({ employee: employeeId, checklist }) });
      setNotice('Onboarding checklist started.'); await load();
    } catch (err) { setError(err.message); }
  };
  const completeOnboardingTask = async (item, task) => {
    try { await api(`/v1/onboarding/${item._id}/tasks/${task._id}/complete`, { method: 'POST', body: JSON.stringify({}) }); await load(); }
    catch (err) { setError(err.message); }
  };

  const changeMemberAccess = async (member) => {
    try {
      await api(`/v1/members/${member._id}`, { method: 'PATCH', body: JSON.stringify({ active: !member.active }) });
      setNotice(`${member.user?.name || member.user?.email} ${member.active ? 'suspended' : 'reactivated'}.`); await load();
    } catch (err) { setError(err.message); }
  };

  const revoke = async (item) => { try { await api(`/v1/invitations/${item._id}/revoke`, { method: 'POST', body: JSON.stringify({}) }); setNotice(`Invitation for ${item.email} revoked.`); await load(); } catch (err) { setError(err.message); } };
  const resend = async (item) => { try { const result = await api(`/v1/invitations/${item._id}/resend`, { method: 'POST', body: JSON.stringify({}) }); setNotice(result.acceptanceToken ? `New invite link for ${item.email}: ${window.location.origin}/join?token=${result.acceptanceToken}` : `Invitation resent to ${item.email}.`); await load(); } catch (err) { setError(err.message); } };

  const onInvitations = view === 'invitations' || location.pathname.includes('/invitations');
  const onBulk = location.pathname.endsWith('/bulk');
  const onCreateInvite = location.pathname.endsWith('/create') && onInvitations;
  const onEmployeeCreate = location.pathname.endsWith('/people/create') || location.pathname.endsWith('/employees/create');
  const onOnboarding = view === 'onboarding' || location.pathname.includes('/onboarding');
  const onStructure = view === 'structure' || location.pathname.includes('team-structure');
  const pageTitle = onEmployeeCreate ? 'Create employee record' : onOnboarding ? 'Onboarding' : onStructure ? 'Team structure' : onInvitations ? (onBulk ? 'Bulk invitations' : onCreateInvite ? 'Invite people' : 'Invitation management') : managerView ? 'Team management' : 'People & access';

  return <main className="min-h-screen bg-slate-50 text-slate-800">
    <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 px-5 py-4 backdrop-blur md:px-10"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3"><div><Link to={dashboardPathForRole(data.role)} className="text-xs text-sky-700">← Dashboard</Link><h1 className="mt-1 text-2xl font-semibold">{pageTitle}</h1><p className="mt-1 text-sm text-slate-500">{data.organization?.name || 'Workspace'} · {managerView ? 'Your authorized team scope' : 'Organization workforce and access'}</p></div><div className="flex flex-wrap gap-2"><Link to={`${base}/${managerView ? 'team' : 'people'}`} className="rounded-lg border px-3 py-2 text-xs font-medium">People</Link><Link to={`${base}/invitations`} className="rounded-lg border px-3 py-2 text-xs font-medium">Invitations</Link><Link to={`${base}/onboarding`} className="rounded-lg border px-3 py-2 text-xs font-medium">Onboarding</Link><Link to={`${base}/team-structure`} className="rounded-lg border px-3 py-2 text-xs font-medium">Team structure</Link><Link to={`${base}/invitations/create`} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white">＋ Invite people</Link><Link to={`${base}/${managerView ? 'employees' : 'people'}/create`} className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-800">＋ Create employee</Link></div></div></header>
    <section className="mx-auto max-w-7xl p-5 md:p-10">
      {error && <div role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}{notice && <div role="status" className="mb-4 break-all rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
      {loading ? <p className="py-12 text-center text-sm text-slate-500">Loading people workspace…</p> : <>
        {!onInvitations && !onOnboarding && !onStructure && !onEmployeeCreate && <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[['People', stats.people, `${base}/${managerView ? 'team' : 'people'}`], ['Active', stats.active, `${base}/${managerView ? 'team' : 'people'}?status=active`], ['Pending invitations', stats.pending, `${base}/invitations?status=pending`], ['Managers', stats.managers, `${base}/${managerView ? 'team' : 'people'}?role=manager`], ['Supervisors', stats.supervisors, `${base}/${managerView ? 'team' : 'people'}?role=supervisor`], ['Employees', stats.employees, `${base}/${managerView ? 'team' : 'people'}?role=employee`], ['Suspended accounts', stats.suspended, `${base}/${managerView ? 'team' : 'people'}?status=suspended`], ['Departments', stats.departments, `${base}/${managerView ? 'team' : 'people'}`]].map(([label, value, href]) => <Link key={label} to={href} className="rounded-xl border border-slate-200 bg-white p-4 transition hover:border-sky-300 hover:shadow-sm"><p className="text-xs text-slate-500">{label}</p><p className="mt-2 text-2xl font-semibold">{value}</p></Link>)}</div>
          <section className="mt-7 overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="flex flex-wrap items-center justify-between gap-3 border-b p-4"><div><h2 className="font-semibold">{managerView ? 'Team directory' : 'People directory'}</h2><p className="mt-1 text-xs text-slate-500">Filter by name, role, department, and account status.</p></div><input aria-label="Search people" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search people…" className="rounded-lg border px-3 py-2 text-sm"/><select aria-label="Filter by role" value={params.get('role') || ''} onChange={(event) => { const next = new URLSearchParams(params); event.target.value ? next.set('role', event.target.value) : next.delete('role'); setParams(next); }} className="rounded-lg border px-3 py-2 text-sm"><option value="">All roles</option>{roles.map((role) => <option key={role} value={role}>{titleCase(role)}</option>)}</select><select aria-label="Filter by status" value={params.get('status') || ''} onChange={(event) => { const next = new URLSearchParams(params); event.target.value ? next.set('status', event.target.value) : next.delete('status'); setParams(next); }} className="rounded-lg border px-3 py-2 text-sm"><option value="">All account states</option><option value="active">Active</option><option value="suspended">Suspended</option></select></div><div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{['Name', 'Email', 'Role', 'Department', 'Reporting to', 'Status', 'Progress', 'Access'].map((label) => <th key={label} className="px-4 py-3">{label}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{filteredMembers.map((member) => <tr key={member._id}><td className="px-4 py-3 font-medium">{member.user?.name || 'Unnamed member'}</td><td className="px-4 py-3 text-slate-500">{member.user?.email}</td><td className="px-4 py-3">{titleCase(member.role)}</td><td className="px-4 py-3">{member.department?.name || '—'}</td><td className="px-4 py-3">{member.reportingManager?.name || member.supervisor?.name || '—'}</td><td className="px-4 py-3"><span className={`rounded-full px-2 py-1 text-xs ${member.active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{member.active ? 'Active' : 'Suspended'}</span></td><td className="px-4 py-3"><Link className="text-sky-700 hover:underline" to={`/dashboard/people/${member.user?._id}`}>View work</Link></td><td className="px-4 py-3"><button disabled={member.role === 'owner'} onClick={() => changeMemberAccess(member)} className={member.active ? 'text-rose-700 disabled:text-slate-300' : 'text-emerald-700 disabled:text-slate-300'}>{member.active ? 'Suspend' : 'Reactivate'}</button></td></tr>)}</tbody></table>{!filteredMembers.length && <p className="p-8 text-center text-sm text-slate-500">No people match these filters.</p>}</div></section>
          <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Employee records</h2><p className="mt-1 text-xs text-slate-500">Records can be prepared before a login account is created.</p></div><Link to={`${base}/${managerView ? 'employees' : 'people'}/create`} className="rounded-lg border px-3 py-2 text-xs font-medium">Create employee record</Link></div><div className="mt-4 grid gap-3 md:grid-cols-2">{data.employees.slice(0, 8).map((employee) => <article key={employee._id} className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 p-3"><div><Link to={`${base}/${managerView ? 'team' : 'people'}/${employee._id}`} className="text-sm font-semibold text-sky-700 hover:underline">{employee.fullName}</Link><p className="mt-1 text-xs text-slate-500">{employee.email} · {titleCase(employee.role)} · {employee.department?.name || 'No department'}</p></div><div className="flex gap-2"><button onClick={() => inviteEmployeeRecord(employee)} className="rounded border bg-white px-2.5 py-1.5 text-xs">Invite account</button><button onClick={() => startOnboarding(employee._id)} className="rounded border bg-white px-2.5 py-1.5 text-xs">Start onboarding</button></div></article>)}</div></section>
        </>}

        {onEmployeeCreate && <form onSubmit={createEmployee} className="max-w-3xl rounded-xl border border-slate-200 bg-white p-6"><p className="mb-5 text-sm text-slate-500">Create an employee profile before granting account access. Send an invitation separately when they are ready to sign in.</p><div className="grid gap-4 sm:grid-cols-2">{[['fullName','Full name'],['email','Work email'],['employeeCode','Employee ID'],['jobTitle','Job title'],['phone','Phone'],['joiningDate','Joining date']].map(([key,label]) => <label key={key} className="text-xs font-medium text-slate-600">{label}<input required={['fullName','email'].includes(key)} type={key === 'joiningDate' ? 'date' : key === 'email' ? 'email' : 'text'} value={employeeForm[key]} onChange={(event) => setEmployeeForm({ ...employeeForm, [key]: event.target.value })} className="mt-1.5 w-full rounded-lg border px-3 py-2.5 text-sm"/></label>)}<label className="text-xs font-medium text-slate-600">Role<select value={employeeForm.role} onChange={(event) => setEmployeeForm({ ...employeeForm, role: event.target.value })} className="mt-1.5 w-full rounded-lg border px-3 py-2.5 text-sm">{scopedRoles.filter((role) => role !== 'ceo').map((role) => <option key={role} value={role}>{titleCase(role)}</option>)}</select></label><label className="text-xs font-medium text-slate-600">Department<select value={employeeForm.department} onChange={(event) => setEmployeeForm({ ...employeeForm, department: event.target.value })} className="mt-1.5 w-full rounded-lg border px-3 py-2.5 text-sm"><option value="">Select department</option>{data.departments.map((department) => <option key={department._id} value={department._id}>{department.name}</option>)}</select></label><label className="text-xs font-medium text-slate-600">Reporting manager<select value={employeeForm.reportingManager} onChange={(event) => setEmployeeForm({ ...employeeForm, reportingManager: event.target.value })} className="mt-1.5 w-full rounded-lg border px-3 py-2.5 text-sm"><option value="">Select manager</option>{activeMembers.map((member) => <option key={member.user._id} value={member.user._id}>{member.user.name} · {titleCase(member.role)}</option>)}</select></label><label className="text-xs font-medium text-slate-600">Supervisor<select value={employeeForm.supervisor} onChange={(event) => setEmployeeForm({ ...employeeForm, supervisor: event.target.value })} className="mt-1.5 w-full rounded-lg border px-3 py-2.5 text-sm"><option value="">Select supervisor</option>{activeMembers.map((member) => <option key={member.user._id} value={member.user._id}>{member.user.name}</option>)}</select></label><label className="text-xs font-medium text-slate-600">Location<select value={employeeForm.location} onChange={(event) => setEmployeeForm({ ...employeeForm, location: event.target.value })} className="mt-1.5 w-full rounded-lg border px-3 py-2.5 text-sm"><option value="">Select location</option>{data.locations.map((location) => <option key={location._id} value={location._id}>{location.name}</option>)}</select></label><label className="text-xs font-medium text-slate-600 sm:col-span-2">Skills (comma separated)<input value={employeeForm.skills} onChange={(event) => setEmployeeForm({ ...employeeForm, skills: event.target.value })} className="mt-1.5 w-full rounded-lg border px-3 py-2.5 text-sm" placeholder="Networking, HVAC, Safety"/></label><label className="text-xs font-medium text-slate-600">Project assignments<select multiple value={employeeForm.projects} onChange={(event) => setEmployeeForm({ ...employeeForm, projects: [...event.target.selectedOptions].map((option) => option.value) })} className="mt-1.5 h-28 w-full rounded-lg border px-3 py-2.5 text-sm">{data.projects.map((project) => <option key={project._id} value={project._id}>{project.name}</option>)}</select></label><label className="text-xs font-medium text-slate-600">Assigned assets<select multiple value={employeeForm.assets} onChange={(event) => setEmployeeForm({ ...employeeForm, assets: [...event.target.selectedOptions].map((option) => option.value) })} className="mt-1.5 h-28 w-full rounded-lg border px-3 py-2.5 text-sm">{data.assets.map((asset) => <option key={asset._id} value={asset._id}>{asset.code} · {asset.name}</option>)}</select></label></div><button className="mt-6 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white">Create employee record</button></form>}

        {onInvitations && (onCreateInvite || onBulk) && <section className="max-w-4xl rounded-xl border border-slate-200 bg-white p-6"><div className="mb-5 flex flex-wrap gap-2"><button onClick={() => navigate(`${base}/invitations/create`)} className={`rounded-lg px-3 py-2 text-xs font-semibold ${!onBulk ? 'bg-slate-900 text-white' : 'bg-slate-100'}`}>Single invite</button><button onClick={() => navigate(`${base}/invitations/bulk`)} className={`rounded-lg px-3 py-2 text-xs font-semibold ${onBulk ? 'bg-slate-900 text-white' : 'bg-slate-100'}`}>Bulk invite</button></div>{onBulk ? <><p className="mb-3 text-sm text-slate-500">Upload a CSV with columns <code>name,email,role,department,manager,supervisor,project</code>, or add invite rows below. Review and correct the parsed rows before sending.</p><label className="mb-4 block text-sm"><span className="sr-only">Upload invitation CSV</span><input type="file" accept=".csv,text/csv" onChange={(event) => handleFile(event.target.files?.[0])} className="block w-full rounded-lg border p-2 text-sm"/></label>{csvRows.length > 0 ? <div className="mb-4 overflow-x-auto rounded-lg border"><table className="w-full text-left text-xs"><thead><tr>{['Name','Email','Role','Department','Manager','Supervisor','Project'].map((label) => <th key={label} className="p-2">{label}</th>)}</tr></thead><tbody>{csvRows.map((row,index) => <tr key={`${row.email}-${index}`} className="border-t">{['name','email','role','department','manager','supervisor','project'].map((field) => <td key={field} className="p-1"><input aria-label={`${field} row ${index+1}`} value={row[field] || ''} onChange={(event) => updateCsvCell(index, field, event.target.value)} className="w-full min-w-24 rounded border px-2 py-1.5"/></td>)}</tr>)}</tbody></table></div> : <div className="space-y-2">{rows.map((row,index) => <div key={index} className="grid gap-2 sm:grid-cols-3"><input aria-label={`Name ${index+1}`} placeholder="Full name" value={row.name} onChange={(event) => setRows(rows.map((item,i) => i === index ? { ...item, name: event.target.value } : item))} className="rounded-lg border px-3 py-2 text-sm"/><input aria-label={`Email ${index+1}`} type="email" placeholder="Email" value={row.email} onChange={(event) => setRows(rows.map((item,i) => i === index ? { ...item, email: event.target.value } : item))} className="rounded-lg border px-3 py-2 text-sm"/><select aria-label={`Role ${index+1}`} value={row.role} onChange={(event) => setRows(rows.map((item,i) => i === index ? { ...item, role: event.target.value } : item))} className="rounded-lg border px-3 py-2 text-sm">{scopedRoles.map((role) => <option key={role} value={role}>{titleCase(role)}</option>)}</select></div>)}</div>}<div className="mt-4 flex flex-wrap gap-2"><button onClick={() => setRows([...rows, { ...emptyInvite }])} className="rounded-lg border px-3 py-2 text-xs">＋ Add person</button>{csvRows.length > 0 && <button onClick={() => setCsvRows([])} className="rounded-lg border px-3 py-2 text-xs">Clear CSV preview</button>}<button onClick={sendBulk} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white">Validate and send invitations</button></div></> : <form onSubmit={(event) => { event.preventDefault(); inviteOne(); }} className="grid gap-4 sm:grid-cols-2">{[['name','Full name','text'],['email','Work email','email']].map(([key,label,type]) => <label key={key} className="text-xs font-medium">{label}<input required={key === 'email'} type={type} value={invite[key]} onChange={(event) => setInvite({ ...invite, [key]: event.target.value })} className="mt-1.5 w-full rounded-lg border px-3 py-2.5 text-sm"/></label>)}<label className="text-xs font-medium">Role<select value={invite.role} onChange={(event) => setInvite({ ...invite, role: event.target.value })} className="mt-1.5 w-full rounded-lg border px-3 py-2.5 text-sm">{scopedRoles.map((role) => <option key={role} value={role}>{titleCase(role)}</option>)}</select></label><label className="text-xs font-medium">Department<select value={invite.department} onChange={(event) => setInvite({ ...invite, department: event.target.value })} className="mt-1.5 w-full rounded-lg border px-3 py-2.5 text-sm"><option value="">Select department</option>{data.departments.map((department) => <option key={department._id} value={department._id}>{department.name}</option>)}</select></label><label className="text-xs font-medium">Reporting manager<select value={invite.reportingManager} onChange={(event) => setInvite({ ...invite, reportingManager: event.target.value })} className="mt-1.5 w-full rounded-lg border px-3 py-2.5 text-sm"><option value="">None</option>{activeMembers.map((member) => <option key={member.user._id} value={member.user._id}>{member.user.name}</option>)}</select></label><label className="text-xs font-medium">Supervisor<select value={invite.supervisor} onChange={(event) => setInvite({ ...invite, supervisor: event.target.value })} className="mt-1.5 w-full rounded-lg border px-3 py-2.5 text-sm"><option value="">None</option>{activeMembers.filter((member) => ['supervisor','manager','department_manager'].includes(member.role)).map((member) => <option key={member.user._id} value={member.user._id}>{member.user.name}</option>)}</select></label><label className="text-xs font-medium">Project<select value={invite.project} onChange={(event) => setInvite({ ...invite, project: event.target.value })} className="mt-1.5 w-full rounded-lg border px-3 py-2.5 text-sm"><option value="">None</option>{data.projects.map((project) => <option key={project._id} value={project._id}>{project.name}</option>)}</select></label><label className="text-xs font-medium sm:col-span-2">Welcome message<textarea value={invite.message} onChange={(event) => setInvite({ ...invite, message: event.target.value })} rows="3" maxLength="1000" className="mt-1.5 w-full rounded-lg border px-3 py-2.5 text-sm"/></label><button className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white sm:col-span-2">Send invitation</button></form>}</section>}

        {onInvitations && !onCreateInvite && !onBulk && <section className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="flex items-center justify-between border-b p-4"><div><h2 className="font-semibold">Invitations</h2><p className="mt-1 text-xs text-slate-500">Invitees use the invited email address to join. Invitations expire after seven days.</p></div><input aria-label="Filter invitations by status" placeholder="Filter status" value={params.get('status') || ''} onChange={(event) => { const next = new URLSearchParams(params); event.target.value ? next.set('status', event.target.value.toLowerCase()) : next.delete('status'); setParams(next); }} className="w-36 rounded-lg border px-3 py-2 text-sm"/></div><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{['Name','Email','Role','Department','Status','Expires',...(showInvitationActions ? ['Actions'] : [])].map((label) => <th key={label} className="px-4 py-3">{label}</th>)}</tr></thead><tbody className="divide-y">{data.invitations.filter((item) => !params.get('status') || (params.get('status') === 'pending' ? !item.acceptedAt && !item.revokedAt && new Date(item.expiresAt) > new Date() : params.get('status') === 'accepted' ? Boolean(item.acceptedAt) : params.get('status') === 'expired' ? new Date(item.expiresAt) <= new Date() : Boolean(item.revokedAt))).map((item) => <tr key={item._id}><td className="px-4 py-3">{item.name || '—'}</td><td className="px-4 py-3">{item.email}</td><td className="px-4 py-3">{titleCase(item.role)}</td><td className="px-4 py-3">{item.department?.name || '—'}</td><td className="px-4 py-3">{item.acceptedAt ? 'Accepted' : item.revokedAt ? 'Revoked' : new Date(item.expiresAt) <= new Date() ? 'Expired' : 'Pending'}</td><td className="px-4 py-3">{new Date(item.expiresAt).toLocaleDateString()}</td>{showInvitationActions && <td className="px-4 py-3"><div className="flex gap-2"><button onClick={() => resend(item)} disabled={Boolean(item.acceptedAt || item.revokedAt)} className="text-sky-700 disabled:text-slate-300">Resend</button><button onClick={() => revoke(item)} disabled={Boolean(item.acceptedAt || item.revokedAt)} className="text-rose-600 disabled:text-slate-300">Revoke</button></div></td>}</tr>)}</tbody></table></div></section>}

        {onOnboarding && <section className="space-y-3">{data.onboarding.map((item,index) => <article key={item._id || item.employee?._id || index} className="rounded-xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">{item.employee?.fullName || 'Employee'}</h2><p className="mt-1 text-xs text-slate-500">{item.employee?.email} · {item.employee?.department?.name || 'No department'}</p></div><span className="rounded-full bg-sky-50 px-3 py-1 text-xs text-sky-700">{titleCase(item.status || 'not-started')}</span></div>{!item._id && <button onClick={() => startOnboarding(item.employee._id)} className="mt-4 rounded-lg bg-slate-900 px-3 py-2 text-xs text-white">Start onboarding</button>}{item._id && <><div className="mt-4 space-y-2">{item.checklist?.map((task) => <label key={task._id} className="flex items-center gap-2 rounded-lg bg-slate-50 p-3 text-sm"><input type="checkbox" checked={task.status === 'completed'} disabled={task.status === 'completed'} onChange={() => completeOnboardingTask(item, task)}/><span className={task.status === 'completed' ? 'text-slate-400 line-through' : ''}>{task.title}</span></label>)}</div><form className="mt-4 flex gap-2" onSubmit={async (event) => { event.preventDefault(); const title = onboardingTask[item._id] || ''; if (!title.trim()) return; try { await api(`/v1/onboarding/${item._id}/tasks`, { method:'POST', body:JSON.stringify({ title }) }); setOnboardingTask({ ...onboardingTask, [item._id]: '' }); await load(); } catch(err) { setError(err.message); } }}><input aria-label="New onboarding checklist task" value={onboardingTask[item._id] || ''} onChange={(event) => setOnboardingTask({ ...onboardingTask, [item._id]: event.target.value })} placeholder="Add onboarding task" className="flex-1 rounded-lg border px-3 py-2 text-sm"/><button className="rounded-lg border px-3 text-xs">Add task</button></form></>}</article>)}{!data.onboarding.length && <div className="rounded-xl border bg-white p-8 text-center text-sm text-slate-500">No employee onboarding records yet.</div>}</section>}

        {onStructure && <section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Reporting structure</h2><p className="mt-1 text-sm text-slate-500">Team visibility is limited by your workspace role and department scope.</p><div className="mt-5 grid gap-3 md:grid-cols-2">{data.departments.map((department) => <article key={department._id} className="rounded-lg border p-4"><h3 className="font-semibold">{department.name}</h3><div className="mt-3 space-y-2">{data.members.filter((member) => String(member.department?._id || member.department) === String(department._id)).map((member) => <div key={member._id} className="rounded bg-slate-50 p-3"><p className="text-sm font-medium">{member.user?.name || 'Member'} <span className="text-xs font-normal text-slate-500">· {titleCase(member.role)}</span></p><p className="mt-1 text-xs text-slate-500">Reports to {member.reportingManager?.name || '—'} · Supervisor {member.supervisor?.name || '—'}</p></div>)}</div></article>)}</div></section>}
      </>}
    </section>
  </main>;
}
