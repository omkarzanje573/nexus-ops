import mongoose from 'mongoose';

const checklistItemSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 200 },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  dueAt: Date,
  status: { type: String, enum: ['pending', 'completed'], default: 'pending' },
  completedAt: Date,
}, { _id: true });

const onboardingSchema = new mongoose.Schema({
  organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
  status: { type: String, enum: ['not-started', 'in-progress', 'completed'], default: 'not-started' },
  checklist: { type: [checklistItemSchema], default: [] },
  mentor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  startedAt: Date,
  completedAt: Date,
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

onboardingSchema.index({ organization: 1, employee: 1 }, { unique: true });
export default mongoose.model('Onboarding', onboardingSchema);
