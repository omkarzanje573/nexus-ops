import mongoose from 'mongoose';

const locationSchema = new mongoose.Schema({
  organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  type: { type: String, default: 'site', enum: ['site', 'building', 'floor', 'room', 'zone', 'other'] },
  parent: { type: mongoose.Schema.Types.ObjectId, ref: 'Location' },
  address: String,
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });
locationSchema.index({ organization: 1, name: 1, parent: 1 }, { unique: true });
export default mongoose.model('Location', locationSchema);
