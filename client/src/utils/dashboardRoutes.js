const ownerRoles = new Set(['owner', 'ceo']);
const managerRoles = new Set([
  'admin',
  'manager',
  'operations_manager',
  'department_manager',
  'supervisor',
  'asset_manager',
  'hr_manager',
]);

export function dashboardTypeForRole(role) {
  if (ownerRoles.has(String(role || '').toLowerCase())) return 'owner';
  if (managerRoles.has(String(role || '').toLowerCase())) return 'manager';
  if (String(role || '').toLowerCase() === 'technician') return 'technician';
  return 'employee';
}

export function dashboardPathForRole(role) {
  return `/dashboard/${dashboardTypeForRole(role)}`;
}
