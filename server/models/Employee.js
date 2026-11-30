import mongoose from 'mongoose';

const employeeSchema = new mongoose.Schema({
  organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  employeeCode: { type: String, trim: true, uppercase: true, maxlength: 40, default: '' },
  fullName: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, lowercase: true, trim: true },
  phone: { type: String, trim: true, maxlength: 40, default: '' },
  role: { type: String, enum: ['ceo', 'admin', 'hr_manager', 'operations_manager', 'manager', 'department_manager', 'supervisor', 'asset_manager', 'technician', 'employee', 'auditor', 'viewer'], default: 'employee' },
  department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department' },
  jobTitle: { type: String, trim: true, maxlength: 120, default: '' },
  reportingManager: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  supervisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  location: { type: mongoose.Schema.Types.ObjectId, ref: 'Location' },
  projects: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Project' }],
  assets: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Asset' }],
  joiningDate: Date,
  employmentStatus: { type: String, enum: ['pre-hire', 'active', 'inactive', 'terminated'], default: 'pre-hire' },
  skills: { type: [String], default: [] },
  qualifications: { type: [String], default: [] },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

employeeSchema.index({ organization: 1, employeeCode: 1 }, { unique: true, partialFilterExpression: { employeeCode: { $gt: '' } } });
employeeSchema.index({ organization: 1, email: 1 }, { unique: true });
export default mongoose.model('Employee', employeeSchema);
