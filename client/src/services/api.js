export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export async function api(path, options = {}) {
  const { skipOrganization = false, ...fetchOptions } = options;
  const organizationId = localStorage.getItem('organizationId');
  const response = await fetch(`${API_URL}${path}`, {
    ...fetchOptions,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(!skipOrganization && organizationId ? { 'X-Organization-Id': organizationId } : {}),
      ...fetchOptions.headers,
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error?.message || body.message || 'The request could not be completed');
  return body.data;
}

export const saveSession = (membership) => {
  localStorage.setItem('nexus_authenticated', 'true');
  if (membership?.organization?._id || membership?.organization?.id) {
    localStorage.setItem('organizationId', membership.organization._id || membership.organization.id);
  } else localStorage.removeItem('organizationId');
};
