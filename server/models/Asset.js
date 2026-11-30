import mongoose from 'mongoose';

const assetSchema = new mongoose.Schema({
  organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
  code: { type: String, required: true, trim: true },
  name: { type: String, required: true, trim: true },
  category: { type: String, default: 'General' },
  serialNumber: String,
  location: String,
  locationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Location' },
  department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department' },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  customFields: { type: mongoose.Schema.Types.Mixed, default: {} },
  history: [{ actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, action: String, at: { type: Date, default: Date.now }, changes: mongoose.Schema.Types.Mixed }],
  status: { type: String, enum: ['active', 'degraded', 'maintenance', 'reserved', 'retired'], default: 'active' },
  condition: { type: String, enum: ['excellent', 'good', 'fair', 'poor'], default: 'good' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });
assetSchema.index({ organization: 1, code: 1 }, { unique: true });

export default mongoose.model('Asset', assetSchema);
