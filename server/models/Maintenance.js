import mongoose from 'mongoose';

const maintenanceSchema = new mongoose.Schema({
  organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
  number: { type: Number, required: true },
  title: { type: String, required: true, trim: true, maxlength: 180 },
  description: { type: String, trim: true, maxlength: 5000 },
  asset: { type: mongoose.Schema.Types.ObjectId, ref: 'Asset', required: true },
  previousAssetStatus: { type: String, enum: ['active', 'degraded', 'maintenance', 'reserved', 'retired'] },
  type: { type: String, enum: ['preventive', 'corrective', 'inspection', 'calibration'], default: 'preventive' },
  status: { type: String, enum: ['scheduled', 'in-progress', 'completed', 'cancelled'], default: 'scheduled' },
  priority: { type: String, enum: ['P1', 'P2', 'P3', 'P4'], default: 'P3' },
  dueAt: { type: Date, required: true },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  completedAt: Date,
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });
maintenanceSchema.index({ organization: 1, number: 1 }, { unique: true });
maintenanceSchema.index({ organization: 1, status: 1, dueAt: 1 });
export default mongoose.model('Maintenance', maintenanceSchema);
