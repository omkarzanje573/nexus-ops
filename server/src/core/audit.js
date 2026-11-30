import AuditLog from '../../models/AuditLog.js';

export const recordAudit = ({ organization, actor, action, entityType, entityId, summary, metadata }) =>
  AuditLog.create({ organization, actor, action, entityType, entityId, summary, metadata });
