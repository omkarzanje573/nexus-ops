import mongoose from 'mongoose';

const taskSchema = new mongoose.Schema({
  organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 180 },
  description: { type: String, trim: true, maxlength: 5000, default: '' },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  collaborators: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department' },
  location: { type: mongoose.Schema.Types.ObjectId, ref: 'Location' },
  asset: { type: mongoose.Schema.Types.ObjectId, ref: 'Asset' },
  project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project' },
  type: { type: String, enum: ['operational', 'maintenance', 'project', 'inspection', 'request'], default: 'operational' },
  priority: { type: String, enum: ['P1', 'P2', 'P3', 'P4'], default: 'P3' },
  status: { type: String, enum: ['pending', 'in-progress', 'blocked', 'review', 'completed'], default: 'pending' },
  reportedProgress: { type: Number, min: 0, max: 100, default: 0 },
  verifiedProgress: { type: Number, min: 0, max: 100, default: 0 },
  progressUpdates: [{
    progress: { type: Number, min: 0, max: 100, required: true },
    status: { type: String, enum: ['pending', 'in-progress', 'blocked', 'review', 'completed'], required: true },
    workPerformed: { type: String, maxlength: 3000, default: '' },
    blocker: { type: String, maxlength: 1000, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    createdAt: { type: Date, default: Date.now },
  }],
  checklist: [{
    label: { type: String, required: true, trim: true, maxlength: 300 },
    completed: { type: Boolean, default: false },
    completedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    completedAt: Date,
  }],
  comments: [{
    body: { type: String, required: true, trim: true, maxlength: 3000 },
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    createdAt: { type: Date, default: Date.now },
  }],
  evidence: [{
    name: { type: String, required: true, trim: true, maxlength: 180 },
    url: { type: String, trim: true, maxlength: 2000 },
    note: { type: String, trim: true, maxlength: 1000, default: '' },
    addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    createdAt: { type: Date, default: Date.now },
  }],
  attachments: [{
    attachment: { type: mongoose.Schema.Types.ObjectId, ref: 'TaskAttachment', required: true },
    name: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    createdAt: { type: Date, default: Date.now },
  }],
  reviewNote: { type: String, trim: true, maxlength: 2000, default: '' },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: Date,
  dueAt: Date,
  completedAt: Date,
  completionNote: { type: String, trim: true, maxlength: 2000, default: '' },
}, { timestamps: true });

taskSchema.index({ organization: 1, assignedTo: 1, status: 1, dueAt: 1 });
export default mongoose.model('Task', taskSchema);
