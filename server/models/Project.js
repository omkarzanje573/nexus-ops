import mongoose from 'mongoose';

const projectSchema = new mongoose.Schema({
  organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 180 },
  description: { type: String, trim: true, maxlength: 5000, default: '' },
  status: { type: String, enum: ['planning', 'active', 'on-hold', 'completed', 'cancelled'], default: 'planning' },
  department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department' },
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  members: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  startAt: Date,
  dueAt: Date,
  milestones: [{ title: { type: String, required: true, trim: true, maxlength: 180 }, dueAt: Date, completedAt: Date }],
}, { timestamps: true });
projectSchema.index({ organization: 1, status: 1, dueAt: 1 });
export default mongoose.model('Project', projectSchema);
