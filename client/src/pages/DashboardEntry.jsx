import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { dashboardPathForRole } from '../utils/dashboardRoutes';

export default function DashboardEntry() {
  const navigate = useNavigate();
  const [message, setMessage] = useState('Opening your workspace…');

  useEffect(() => {
    let active = true;
    api('/auth/me').then((session) => {
      if (!active) return;
      const memberships = session?.memberships || [];
      const savedOrganizationId = localStorage.getItem('organizationId');
      const membership = memberships.find((item) =>
        String(item.organization?._id || item.organization?.id) === savedOrganizationId
      ) || memberships[0];

      if (!membership) {
        navigate('/create-org', { replace: true });
        return;
      }

      const organizationId = membership.organization?._id || membership.organization?.id;
      if (organizationId) localStorage.setItem('organizationId', organizationId);
      navigate(dashboardPathForRole(membership.role), { replace: true });
    }).catch((error) => {
      if (!active) return;
      setMessage(error.message || 'Your session could not be loaded.');
      localStorage.removeItem('nexus_authenticated');
      navigate('/login', { replace: true });
    });

    return () => { active = false; };
  }, [navigate]);

  return <main className="grid min-h-screen place-items-center bg-slate-50 p-6 text-sm text-slate-500">{message}</main>;
}
