import { Navigate, useSearchParams } from 'react-router-dom';

// Keep older invitation URLs working while sending invitees through the join
// flow, where first-time users can create the password they need to sign in.
export default function AcceptInvitation() {
  const [params] = useSearchParams();
  const token = params.get('token');
  return <Navigate to={token ? `/join?token=${encodeURIComponent(token)}` : '/join'} replace />;
}
