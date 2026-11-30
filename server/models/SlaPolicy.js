import mongoose from 'mongoose';

const slaPolicySchema = new mongoose.Schema({
  organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
  name: { type: String, required: true, trim: true },
  priority: { type: String, enum: ['P1', 'P2', 'P3', 'P4'], required: true },
  responseMinutes: { type: Number, required: true, min: 1 },
  resolutionMinutes: { type: Number, required: true, min: 1 },
  active: { type: Boolean, default: true },
}, { timestamps: true });
slaPolicySchema.index({ organization: 1, priority: 1 }, { unique: true });
export default mongoose.model('SlaPolicy', slaPolicySchema);
