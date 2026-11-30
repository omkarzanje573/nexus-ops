import mongoose from 'mongoose';

const incidentSchema = new mongoose.Schema({
  organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
  number: { type: Number, required: true },
  title: { type: String, required: true, trim: true, maxlength: 180 },
  description: { type: String, trim: true, maxlength: 5000 },
  category: { type: String, default: 'General' },
  priority: { type: String, enum: ['P1', 'P2', 'P3', 'P4'], default: 'P3' },
  status: { type: String, enum: ['new', 'open', 'assigned', 'in-progress', 'waiting', 'resolved', 'closed'], default: 'new' },
  location: String,
  locationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Location' },
  department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department' },
  asset: { type: mongoose.Schema.Types.ObjectId, ref: 'Asset' },
  reporter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  slaPolicy: { type: mongoose.Schema.Types.ObjectId, ref: 'SlaPolicy' },
  responseDueAt: Date,
  resolutionDueAt: Date,
  firstRespondedAt: Date,
  resolvedAt: Date,
  closedAt: Date,
  resolution: { type: String, maxlength: 3000 },
  activity: [{ actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, action: String, at: { type: Date, default: Date.now } }],
  comments: [{ actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, body: { type: String, required: true, maxlength: 3000 }, at: { type: Date, default: Date.now } }],
}, { timestamps: true });
incidentSchema.index({ organization: 1, number: 1 }, { unique: true });
incidentSchema.index({ organization: 1, status: 1, priority: 1 });

export default mongoose.model('Incident', incidentSchema);
