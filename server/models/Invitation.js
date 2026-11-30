import mongoose from 'mongoose';

const invitationSchema = new mongoose.Schema({
  organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
  name: { type: String, trim: true, maxlength: 120, default: '' },
  email: { type: String, required: true, lowercase: true, trim: true },
  role: { type: String, enum: ['ceo', 'admin', 'hr_manager', 'operations_manager', 'manager', 'department_manager', 'supervisor', 'asset_manager', 'technician', 'employee', 'auditor', 'viewer'], required: true },
  department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department' },
  reportingManager: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  supervisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  projects: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Project' }],
  message: { type: String, trim: true, maxlength: 1000, default: '' },
  tokenHash: { type: String, required: true, select: false },
  emailVerificationCodeHash: { type: String, select: false },
  emailVerificationExpiresAt: Date,
  expiresAt: { type: Date, required: true },
  acceptedAt: Date,
  revokedAt: Date,
  invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });
invitationSchema.index({ organization: 1, email: 1, acceptedAt: 1, revokedAt: 1 });
invitationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30 });
export default mongoose.model('Invitation', invitationSchema);
