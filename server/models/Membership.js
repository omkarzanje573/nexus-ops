import mongoose from 'mongoose';

const membershipSchema = new mongoose.Schema({
  organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  role: { type: String, enum: ['owner', 'ceo', 'admin', 'hr_manager', 'operations_manager', 'manager', 'department_manager', 'supervisor', 'asset_manager', 'technician', 'employee', 'auditor', 'viewer'], default: 'employee' },
  active: { type: Boolean, default: true },
  department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department' },
  reportingManager: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  supervisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  teams: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Team' }],
  skills: { type: [String], default: [] },
}, { timestamps: true });
membershipSchema.index({ organization: 1, user: 1 }, { unique: true });

export default mongoose.model('Membership', membershipSchema);
