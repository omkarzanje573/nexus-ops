import mongoose from 'mongoose';

const teamSchema = new mongoose.Schema({
  organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
  department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  code: { type: String, trim: true, maxlength: 32, default: '' },
  manager: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  supervisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  members: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });
teamSchema.index({ organization: 1, department: 1, name: 1 }, { unique: true });
export default mongoose.model('Team', teamSchema);
